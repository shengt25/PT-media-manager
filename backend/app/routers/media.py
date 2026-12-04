import json
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlmodel import Session
from app.db.database import engine, get_session
from app.db import crud
from app.core.nfo import read_nfo
from app.core.episodes import infer_episode_numbers
from app.core.scanner import VIDEO_EXT

router = APIRouter(prefix="/media", tags=["media"])


def _get_generated_files(media_id: int) -> str:
    with Session(engine) as session:
        media = crud.media_get(session, media_id)
        if not media:
            raise HTTPException(404, "Media not found")
        if not media.generated_files:
            raise HTTPException(404, "Artwork not found")
        return media.generated_files


@router.get("/entry/{entry_id}")
def list_media(entry_id: int, session: Session = Depends(get_session)):
    entry = crud.entry_get(session, entry_id)
    if not entry:
        raise HTTPException(404, "Entry not found")
    media_list = crud.media_get_by_entry(session, entry_id)
    result = []
    for m in media_list:
        item = m.model_dump()
        if m.scrape_status in {"confirmed", "partial"}:
            item["metadata"] = read_nfo(m.generated_files, entry.media_type)
        if m.scrape_detail:
            detail = json.loads(m.scrape_detail)
            item["incomplete"] = any(e["status"] != "matched" for e in detail)
        else:
            item["incomplete"] = False
        result.append(item)
    return result


@router.get("/{media_id}/poster")
def get_poster(media_id: int):
    generated_files = _get_generated_files(media_id)
    paths = json.loads(generated_files)
    poster_path = next((p for p in paths if p.endswith("poster.jpg")), None)
    if poster_path is None or not Path(poster_path).exists():
        raise HTTPException(404, "Poster not found")
    return FileResponse(poster_path, media_type="image/jpeg")


@router.get("/{media_id}/thumb")
def get_thumb(media_id: int):
    generated_files = _get_generated_files(media_id)
    paths = json.loads(generated_files)
    thumb_path = next((p for p in paths if Path(p).name.endswith(".ptmm-thumb.jpg")), None)
    if thumb_path and Path(thumb_path).exists():
        return FileResponse(thumb_path, media_type="image/jpeg")
    raise HTTPException(404, "Thumbnail not found")


@router.get("/{media_id}/episodes")
def list_episodes(media_id: int, session: Session = Depends(get_session)):
    media = crud.media_get(session, media_id)
    if not media:
        raise HTTPException(404, "Media not found")
    entry = crud.entry_get(session, media.entry_id)
    if entry.media_type != "tv":
        raise HTTPException(400, "Not a TV entry")
    detail = json.loads(media.scrape_detail) if media.scrape_detail else []
    return _episode_rows(Path(entry.link_path) / media.source_name, detail)


def _episode_rows(link_dir: Path, detail: list[dict]) -> list[dict]:
    """One row per video file on disk, filled in from the scrape result.

    Files the scrape never recorded (linked in later) come back as 'pending',
    with season/episode inferred from the file name. Every row carries the
    file's size in bytes, so a client can size a partial (e.g. one season)
    transfer.
    """
    if not link_dir.is_dir():
        return detail
    files = sorted(
        f for f in link_dir.rglob("*")
        if f.is_file() and f.suffix.lower() in VIDEO_EXT
    )
    by_file = {item["file"]: item for item in detail}
    unrecorded = [f for f in files if str(f.relative_to(link_dir)) not in by_file]
    # Infer over all files so the sequence fallback sees the same set a scrape would
    inferred = infer_episode_numbers(files, link_dir) if unrecorded else {}
    rows = []
    for f in files:
        rel = str(f.relative_to(link_dir))
        size = f.stat().st_size
        if rel in by_file:
            rows.append({**by_file[rel], "size": size})
            continue
        season, episode = inferred.get(f, (None, None))
        rows.append({
            "file": rel, "season": season, "episode": episode,
            "status": "pending", "title": None, "aired": None, "size": size,
        })
    return rows
