import asyncio
import json
import httpx
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlmodel import Session
from pydantic import BaseModel
from app.db.database import engine, get_session
from app.db import crud
from app.core.scraper import ArtworkDownloadError, describe_http_error, search_tmdb, fetch_tmdb_detail, fetch_tmdb_poster_path, download_artwork, download_poster_thumbnail, generate_episode_nfos
from app.core.nfo import write_movie_nfo, write_tvshow_nfo
from app.core.scanner import find_main_video_stem
from app.core.jobs import Progress, queue

router = APIRouter(prefix="/scrape", tags=["scrape"])


def _delete_generated_files(media):
    if not media.generated_files:
        return
    paths = json.loads(media.generated_files)
    for path_str in paths:
        p = Path(path_str)
        if p.exists():
            p.unlink()


def _status_after_scrape(scrape_detail: list[dict]) -> str:
    # Episodes whose TMDB request failed still need scraping: stay partial so
    # "Scrape updates" can retry them.
    if any(item["status"] == "fetch_failed" for item in scrape_detail):
        return "partial"
    return "confirmed"


def _run_scrape_job(
    progress: Progress, media_id: int, tmdb_id: int, language: str, image_language: str | None,
    rescrape: bool = False,
):
    try:
        with Session(engine) as session:
            media = crud.media_get(session, media_id)
            entry = crud.entry_get(session, media.entry_id)
            if rescrape:
                # Only now, with the job at the front of the queue: deleting at
                # request time would pull files from under a job still running.
                _delete_generated_files(media)
            proxy = crud.get_app_settings(session).tmdb_proxy
            tmdb_data = fetch_tmdb_detail(tmdb_id, entry.media_type, language, image_language, proxy)

            if entry.media_type == "movie":
                link_dir = Path(entry.link_path) / media.source_name
                video_stem = find_main_video_stem(link_dir) or media.source_name
                prefix = f"{video_stem}-"
                generated = download_artwork(
                    entry.link_path, media.source_name,
                    tmdb_data.get("poster_path"),
                    tmdb_data.get("backdrop_path"),
                    filename_prefix=prefix,
                    proxy=proxy,
                )
                thumb_path = download_poster_thumbnail(
                    entry.link_path,
                    media.source_name,
                    tmdb_data.get("poster_path"),
                    proxy=proxy,
                )
                nfo_path = write_movie_nfo(entry.link_path, media.source_name, video_stem, tmdb_data)
                generated.append(nfo_path)
                scrape_detail = [{
                    "file": video_stem, "season": None, "episode": None,
                    "status": "matched", "title": tmdb_data.get("title"), "aired": None,
                }]
                progress["current"] = 1
            else:
                generated = download_artwork(
                    entry.link_path, media.source_name,
                    tmdb_data.get("poster_path"),
                    tmdb_data.get("backdrop_path"),
                    proxy=proxy,
                )
                thumb_path = download_poster_thumbnail(
                    entry.link_path,
                    media.source_name,
                    tmdb_data.get("poster_path"),
                    proxy=proxy,
                )
                nfo_path = write_tvshow_nfo(entry.link_path, media.source_name, tmdb_data)
                generated.append(nfo_path)
                episode_result = generate_episode_nfos(
                    entry.link_path, media.source_name, tmdb_id, language, proxy,
                    on_progress=lambda i, t: progress.update(current=i, total=t),
                    overwrite=rescrape,
                )
                generated.extend(episode_result.generated)
                scrape_detail = episode_result.scrape_detail
                progress["warnings"] = episode_result.warnings

            media.tmdb_id = tmdb_id
            media.scrape_status = _status_after_scrape(scrape_detail)
            media.scrape_language = language
            media.image_language = image_language or language
            if thumb_path:
                generated.append(thumb_path)
            elif tmdb_data.get("poster_path"):
                raise ArtworkDownloadError("Poster thumbnail download failed")
            media.generated_files = json.dumps(list(dict.fromkeys(generated)))
            media.scrape_detail = json.dumps(scrape_detail)
            crud.media_update(session, media)
    except httpx.HTTPError as e:
        progress["error"] = describe_http_error(e)
    except Exception as e:
        progress["error"] = str(e)


def _run_sync_episodes_job(progress: Progress, media_id: int):
    try:
        with Session(engine) as session:
            media = crud.media_get(session, media_id)
            entry = crud.entry_get(session, media.entry_id)
            proxy = crud.get_app_settings(session).tmdb_proxy
            episode_result = generate_episode_nfos(
                entry.link_path, media.source_name, media.tmdb_id, media.scrape_language, proxy,
                on_progress=lambda i, t: progress.update(current=i, total=t),
            )
            existing = json.loads(media.generated_files) if media.generated_files else []
            media.generated_files = json.dumps(list(dict.fromkeys(existing + episode_result.generated)))

            existing_detail = json.loads(media.scrape_detail) if media.scrape_detail else []
            detail_by_file = {item["file"]: item for item in existing_detail}
            for item in episode_result.scrape_detail:
                detail_by_file[item["file"]] = item
            merged_detail = list(detail_by_file.values())
            media.scrape_detail = json.dumps(merged_detail)

            media.scrape_status = _status_after_scrape(merged_detail)
            crud.media_update(session, media)
            progress["warnings"] = episode_result.warnings
    except httpx.HTTPError as e:
        progress["error"] = describe_http_error(e)
    except Exception as e:
        progress["error"] = str(e)


@router.get("/poster")
def get_poster(tmdb_id: int, media_type: str, language: str = "en-US", session: Session = Depends(get_session)):
    proxy = crud.get_app_settings(session).tmdb_proxy
    path = fetch_tmdb_poster_path(tmdb_id, media_type, language, proxy)
    return {"poster_path": path}


_NO_JOB = {
    "state": "done", "current": 0, "total": None, "ahead": 0, "done": True,
    "cancelled": False, "warnings": [], "error": "No scrape in progress",
}


@router.get("/queue")
def get_queue():
    return queue.overview()


@router.delete("/queue")
def cancel_queue():
    return {"cancelled": queue.cancel_waiting()}


@router.get("/{media_id}/status")
def scrape_status(media_id: int):
    """The latest job for this media item, or null if it never had one."""
    return queue.status(media_id)


@router.get("/{media_id}/progress")
async def scrape_progress(media_id: int):
    # Follows the media item's latest job, so a stream opened for a job that
    # was replaced while waiting carries on with its replacement.
    async def stream():
        while True:
            state = queue.status(media_id) or _NO_JOB
            yield f"data: {json.dumps(state)}\n\n"
            if state["done"]:
                return
            await asyncio.sleep(0.3)
    return StreamingResponse(stream(), media_type="text/event-stream")


class SearchRequest(BaseModel):
    query: str
    year: int | None = None
    language: str = "zh-CN"


@router.post("/{media_id}/search")
def search(media_id: int, data: SearchRequest, session: Session = Depends(get_session)):
    media = crud.media_get(session, media_id)
    if not media:
        raise HTTPException(404, "Media not found")
    entry = crud.entry_get(session, media.entry_id)
    proxy = crud.get_app_settings(session).tmdb_proxy
    return search_tmdb(data.query, entry.media_type, data.year, data.language, proxy)


class ConfirmRequest(BaseModel):
    tmdb_id: int
    language: str = "zh-CN"
    image_language: str | None = None


def _submit_scrape(media_id: int, data: ConfirmRequest, session: Session, rescrape: bool):
    media = crud.media_get(session, media_id)
    if not media:
        raise HTTPException(404, "Media not found")
    entry = crud.entry_get(session, media.entry_id)

    def run(progress: Progress):
        progress["total"] = None if entry.media_type == "tv" else 1
        _run_scrape_job(progress, media_id, data.tmdb_id, data.language, data.image_language, rescrape)

    job = queue.submit(media_id, "rescrape" if rescrape else "scrape", media.source_name, run)
    return queue.status(job.media_id)


@router.post("/{media_id}/confirm")
def confirm(media_id: int, data: ConfirmRequest, session: Session = Depends(get_session)):
    return _submit_scrape(media_id, data, session, rescrape=False)


@router.post("/{media_id}/rescrape")
def rescrape(media_id: int, data: ConfirmRequest, session: Session = Depends(get_session)):
    return _submit_scrape(media_id, data, session, rescrape=True)


@router.post("/{media_id}/sync-episodes")
def sync_episodes(media_id: int, session: Session = Depends(get_session)):
    media = crud.media_get(session, media_id)
    if not media:
        raise HTTPException(404, "Media not found")
    if media.scrape_status != "partial":
        raise HTTPException(400, "Media is not partial")
    entry = crud.entry_get(session, media.entry_id)
    if entry.media_type != "tv":
        raise HTTPException(400, "Not a TV entry")
    if not media.tmdb_id:
        raise HTTPException(400, "Media has no TMDB id")
    if not media.scrape_language:
        raise HTTPException(400, "Media has no saved scrape language. Run Full re-scrape first.")
    job = queue.submit(media_id, "sync", media.source_name, lambda progress: _run_sync_episodes_job(progress, media_id))
    return queue.status(job.media_id)
