import threading

from app.core.jobs import JobQueue

TIMEOUT = 5


def _blocking_job(started: threading.Event, release: threading.Event, log: list, name: str):
    def run(progress):
        log.append(f"{name} start")
        started.set()
        assert release.wait(TIMEOUT)
        log.append(f"{name} end")
    return run


def _recording_job(log: list, name: str, finished: threading.Event | None = None):
    def run(progress):
        log.append(name)
        if finished:
            finished.set()
    return run


def _wait_done(q: JobQueue, media_id: int):
    done = threading.Event()

    def poll():
        while not q.status(media_id)["done"]:
            threading.Event().wait(0.01)
        done.set()

    threading.Thread(target=poll, daemon=True).start()
    assert done.wait(TIMEOUT)


def test_jobs_run_one_at_a_time_in_order():
    q = JobQueue()
    log: list[str] = []
    started, release = threading.Event(), threading.Event()
    q.submit(1, "scrape", "A", _blocking_job(started, release, log, "A"))
    assert started.wait(TIMEOUT)
    q.submit(2, "scrape", "B", _recording_job(log, "B"))
    q.submit(3, "scrape", "C", _recording_job(log, "C"))

    # B and C wait behind the running job
    assert log == ["A start"]
    assert q.status(2)["state"] == "queued"
    assert q.status(2)["ahead"] == 1
    assert q.status(3)["ahead"] == 2

    release.set()
    _wait_done(q, 3)
    assert log == ["A start", "A end", "B", "C"]
    assert q.status(1)["state"] == "done"


def test_same_media_waits_behind_its_running_job():
    q = JobQueue()
    log: list[str] = []
    started, release = threading.Event(), threading.Event()
    q.submit(1, "scrape", "A", _blocking_job(started, release, log, "first"))
    assert started.wait(TIMEOUT)
    q.submit(1, "rescrape", "A", _recording_job(log, "second"))

    assert q.status(1)["state"] == "queued"
    release.set()
    _wait_done(q, 1)
    assert log == ["first start", "first end", "second"]


def test_newer_job_replaces_a_waiting_one_for_the_same_media():
    q = JobQueue()
    log: list[str] = []
    started, release = threading.Event(), threading.Event()
    q.submit(1, "scrape", "A", _blocking_job(started, release, log, "A"))
    assert started.wait(TIMEOUT)
    replaced = q.submit(2, "scrape", "B", _recording_job(log, "B old"))
    q.submit(3, "scrape", "C", _recording_job(log, "C"))
    q.submit(2, "rescrape", "B", _recording_job(log, "B new"))

    # The replacement keeps the old job's place in line
    assert replaced.progress["cancelled"] is True
    assert [job["label"] for job in q.overview()["waiting"]] == ["B", "C"]
    assert q.overview()["waiting"][0]["kind"] == "rescrape"

    release.set()
    _wait_done(q, 3)
    assert log == ["A start", "A end", "B new", "C"]


def test_cancel_waiting_leaves_the_running_job():
    q = JobQueue()
    log: list[str] = []
    started, release = threading.Event(), threading.Event()
    q.submit(1, "scrape", "A", _blocking_job(started, release, log, "A"))
    assert started.wait(TIMEOUT)
    q.submit(2, "scrape", "B", _recording_job(log, "B"))
    q.submit(3, "sync", "C", _recording_job(log, "C"))

    assert q.cancel_waiting() == 2
    assert q.status(2)["state"] == "cancelled"
    assert q.status(2)["done"] is True
    assert q.overview()["waiting"] == []
    assert q.overview()["running"]["label"] == "A"

    release.set()
    _wait_done(q, 1)
    assert log == ["A start", "A end"]
    assert q.overview()["running"] is None

    # The queue keeps working after a cancel
    finished = threading.Event()
    q.submit(4, "scrape", "D", _recording_job(log, "D", finished))
    assert finished.wait(TIMEOUT)


def test_a_failing_job_does_not_stop_the_queue():
    q = JobQueue()
    log: list[str] = []

    def boom(progress):
        raise RuntimeError("boom")

    q.submit(1, "scrape", "A", boom)
    finished = threading.Event()
    q.submit(2, "scrape", "B", _recording_job(log, "B", finished))
    assert finished.wait(TIMEOUT)
    _wait_done(q, 1)
    assert q.status(1)["error"] == "boom"
    assert q.status(1)["state"] == "done"


def test_status_is_none_for_media_without_jobs():
    assert JobQueue().status(42) is None
