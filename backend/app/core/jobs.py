"""A single-worker queue for scrape jobs.

Jobs run one at a time, in the order they were submitted, so two jobs never
touch the same files at once and TMDB requests never pile up. Submitting a job
for a media item that already has one waiting replaces the waiting one: the
latest choice wins. A job that is already running is left alone and the new
one waits behind it.

State lives in memory: a restart drops the queue. Single-process deployment
only, as before.
"""

import itertools
import logging
import threading
from collections.abc import Callable
from dataclasses import dataclass, field

log = logging.getLogger(__name__)

# What a job reports back while it runs. Jobs update "current", "total",
# "warnings" and "error"; the queue owns "state", "done" and "cancelled".
Progress = dict


def _new_progress() -> Progress:
    return {
        "state": "queued",   # queued | running | done | cancelled
        "current": 0,
        "total": None,
        "done": False,
        "cancelled": False,
        "warnings": [],
        "error": None,
    }


@dataclass
class Job:
    id: int
    media_id: int
    kind: str          # scrape | rescrape | sync
    label: str         # shown in the queue overview
    run: Callable[[Progress], None]
    progress: Progress = field(default_factory=_new_progress)


class JobQueue:
    def __init__(self) -> None:
        self._cond = threading.Condition()
        self._waiting: list[Job] = []
        self._running: Job | None = None
        # The most recent job per media item, which is what a progress stream
        # for that item follows.
        self._latest: dict[int, Job] = {}
        self._ids = itertools.count(1)
        self._worker: threading.Thread | None = None

    def submit(self, media_id: int, kind: str, label: str, run: Callable[[Progress], None]) -> Job:
        with self._cond:
            job = Job(next(self._ids), media_id, kind, label, run)
            for i, waiting in enumerate(self._waiting):
                if waiting.media_id == media_id:
                    self._finish(waiting, "cancelled")
                    self._waiting[i] = job
                    break
            else:
                self._waiting.append(job)
            self._latest[media_id] = job
            self._ensure_worker()
            self._cond.notify()
            return job

    def cancel_waiting(self) -> int:
        """Cancel every job that has not started; the running one finishes."""
        with self._cond:
            cancelled = self._waiting
            self._waiting = []
            for job in cancelled:
                self._finish(job, "cancelled")
            return len(cancelled)

    def status(self, media_id: int) -> Progress | None:
        """A copy of the latest job's progress for a media item, with its place
        in line as "ahead" (0 when running or finished)."""
        with self._cond:
            job = self._latest.get(media_id)
            if job is None:
                return None
            return self._snapshot(job)

    def overview(self) -> dict:
        with self._cond:
            return {
                "running": self._describe(self._running) if self._running else None,
                "waiting": [self._describe(job) for job in self._waiting],
            }

    def _snapshot(self, job: Job) -> Progress:
        state = dict(job.progress)
        state["warnings"] = list(state["warnings"])
        state["ahead"] = self._ahead(job)
        return state

    def _ahead(self, job: Job) -> int:
        if job in self._waiting:
            return self._waiting.index(job) + (1 if self._running else 0)
        return 0

    def _describe(self, job: Job) -> dict:
        return {
            "media_id": job.media_id,
            "kind": job.kind,
            "label": job.label,
            "current": job.progress["current"],
            "total": job.progress["total"],
        }

    @staticmethod
    def _finish(job: Job, state: str) -> None:
        job.progress.update(state=state, done=True, cancelled=state == "cancelled")

    def _ensure_worker(self) -> None:
        if self._worker is None or not self._worker.is_alive():
            self._worker = threading.Thread(target=self._work, name="scrape-queue", daemon=True)
            self._worker.start()

    def _work(self) -> None:
        while True:
            with self._cond:
                while not self._waiting:
                    self._cond.wait()
                job = self._waiting.pop(0)
                self._running = job
                job.progress["state"] = "running"
            try:
                job.run(job.progress)
            except Exception as e:  # a job reports its own errors; this is a backstop
                log.exception("Scrape job %s failed", job.id)
                job.progress["error"] = str(e)
            finally:
                with self._cond:
                    self._finish(job, "done")
                    self._running = None


queue = JobQueue()
