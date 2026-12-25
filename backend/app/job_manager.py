from __future__ import annotations

import asyncio
import json
import logging
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.config import MAX_CONCURRENT_JOBS, MEDIA_ROOT, REDIS_URL
from app.media_engine import execute_media_download
from app.models import CreateJobRequest, DownloadJob, StorageStats
from app.storage import enforce_storage_quota, ensure_storage_dirs, get_used_storage_bytes

logger = logging.getLogger("maxtube.jobs")


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class JobManager:
    def __init__(self) -> None:
        ensure_storage_dirs()
        self._lock = threading.Lock()
        self._canceled_ids: set[str] = set()
        self._queue: Optional[asyncio.Queue[str]] = None
        self._workers: List[asyncio.Task[Any]] = []
        self._store_path: Path = MEDIA_ROOT / "jobs.json"
        self._jobs: Dict[str, Dict[str, Any]] = {}
        self._redis = None
        if REDIS_URL:
            try:
                import redis  # type: ignore
                self._redis = redis.Redis.from_url(REDIS_URL, decode_responses=True)
                self._redis.ping()
                logger.info("Connected to Redis queue backend")
            except Exception as exc:
                logger.warning("Redis unavailable (%s); falling back to in-process asyncio queue", exc)
                self._redis = None
        self._load_store()

    @property
    def queue_backend_name(self) -> str:
        return "redis+asyncio" if self._redis is not None else "asyncio-worker"

    @property
    def storage_backend_name(self) -> str:
        return "json+disk"

    def _load_store(self) -> None:
        with self._lock:
            if self._store_path.exists():
                try:
                    data = json.loads(self._store_path.read_text(encoding="utf-8"))
                    if isinstance(data, dict):
                        self._jobs = data
                except Exception:
                    self._jobs = {}
            now = _now_iso()
            changed = False
            for job in self._jobs.values():
                if job.get("status") in {"queued", "extracting", "converting"}:
                    job["status"] = "failed"
                    job["error_message"] = "Worker restarted before completion"
                    job["updated_at"] = now
                    changed = True
            if changed:
                self._persist_locked()

    def _persist_locked(self) -> None:
        ensure_storage_dirs()
        tmp = self._store_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self._jobs, indent=2), encoding="utf-8")
        tmp.replace(self._store_path)

    def _dict_to_job(self, d: Dict[str, Any]) -> DownloadJob:
        return DownloadJob(
            id=d["id"],
            source_url=d["source_url"],
            title=d["title"],
            uploader=d["uploader"],
            media_type=d["media_type"],
            format=d["format"],
            quality=d["quality"],
            status=d["status"],
            progress=float(d.get("progress", 0.0)),
            speed_bytes_per_sec=float(d.get("speed_bytes_per_sec", 0.0)),
            eta_seconds=d.get("eta_seconds"),
            total_bytes=d.get("total_bytes"),
            downloaded_bytes=int(d.get("downloaded_bytes", 0)),
            file_name=d.get("file_name"),
            file_size_bytes=d.get("file_size_bytes"),
            duration_seconds=float(d.get("duration_seconds", 0.0)),
            thumbnail_url=d.get("thumbnail_url"),
            error_message=d.get("error_message"),
            is_demo=bool(d.get("is_demo", False)),
            owner_uid=d.get("owner_uid"),
            created_at=d["created_at"],
            updated_at=d["updated_at"],
        )

    async def start_workers(self) -> None:
        if self._queue is None:
            self._queue = asyncio.Queue()
        if not self._workers:
            for idx in range(MAX_CONCURRENT_JOBS):
                task = asyncio.create_task(self._worker_loop(idx))
                self._workers.append(task)

    async def stop_workers(self) -> None:
        for task in self._workers:
            task.cancel()
        self._workers.clear()

    async def _worker_loop(self, worker_idx: int) -> None:
        assert self._queue is not None
        while True:
            job_id = await self._queue.get()
            try:
                await asyncio.to_thread(self._process_job_sync, job_id)
            except Exception as exc:
                logger.exception("Worker %s unhandled error on job %s: %s", worker_idx, job_id, exc)
            finally:
                self._queue.task_done()

    def _update_job(self, job_id: str, **fields: Any) -> None:
        fields["updated_at"] = _now_iso()
        with self._lock:
            if job_id in self._jobs:
                self._jobs[job_id].update(fields)
                self._persist_locked()
        if self._redis is not None:
            try:
                self._redis.publish(f"maxtube:job:{job_id}", json.dumps({"id": job_id, **fields}))
            except Exception:
                pass

    def _process_job_sync(self, job_id: str) -> None:
        with self._lock:
            row_data = dict(self._jobs.get(job_id) or {})

        if not row_data:
            return
        if job_id in self._canceled_ids or row_data["status"] == "canceled":
            self._update_job(job_id, status="canceled", error_message="Canceled before start")
            return

        enforce_storage_quota()

        def on_stage(stage: str) -> None:
            if job_id not in self._canceled_ids:
                self._update_job(job_id, status=stage)

        last_push = 0.0

        def on_progress(
            pct: float,
            speed: float,
            eta: Optional[float],
            downloaded: int,
            total: Optional[int],
        ) -> None:
            nonlocal last_push
            now = datetime.now(timezone.utc).timestamp()
            if pct < 100.0 and (now - last_push) < 0.25:
                return
            last_push = now
            self._update_job(
                job_id,
                progress=round(pct, 2),
                speed_bytes_per_sec=round(speed, 1),
                eta_seconds=round(eta, 1) if eta is not None else None,
                downloaded_bytes=downloaded,
                total_bytes=total,
            )

        def is_canceled() -> bool:
            return job_id in self._canceled_ids

        try:
            out_path, duration, resolved_title, resolved_uploader = execute_media_download(
                job_id=job_id,
                raw_url=row_data["source_url"],
                media_type=row_data["media_type"],
                target_format=row_data["format"],
                quality=row_data["quality"],
                format_id=row_data.get("format_id"),
                on_stage=on_stage,
                on_progress=on_progress,
                is_canceled=is_canceled,
            )
            file_size = out_path.stat().st_size
            updates: Dict[str, Any] = {
                "status": "completed",
                "progress": 100.0,
                "speed_bytes_per_sec": 0.0,
                "eta_seconds": 0.0,
                "file_name": out_path.name,
                "file_size_bytes": file_size,
                "downloaded_bytes": file_size,
                "total_bytes": file_size,
                "duration_seconds": duration,
                "error_message": None,
            }
            if resolved_title and (row_data["title"] == "Preparing media..." or not row_data["title"]):
                updates["title"] = resolved_title
            if resolved_uploader and row_data["uploader"] == "Public Source":
                updates["uploader"] = resolved_uploader
            self._update_job(job_id, **updates)
        except Exception as exc:
            if job_id in self._canceled_ids or "canceled" in str(exc).lower():
                self._update_job(job_id, status="canceled", speed_bytes_per_sec=0.0, error_message="Canceled by user")
            else:
                self._update_job(
                    job_id,
                    status="failed",
                    speed_bytes_per_sec=0.0,
                    error_message=str(exc)[:400],
                )

    async def enqueue_job(self, req: CreateJobRequest, owner_uid: Optional[str] = None) -> DownloadJob:
        await self.start_workers()
        job_id = uuid.uuid4().hex[:16]
        now = _now_iso()
        is_demo = req.url.strip().startswith("maxtube://demo/")
        title = (req.title or "").strip() or ("Authorized Demo Clip" if is_demo else "Preparing media...")
        uploader = (req.uploader or "").strip() or ("MaxTube Studio" if is_demo else "Public Source")

        record: Dict[str, Any] = {
            "id": job_id,
            "source_url": req.url.strip(),
            "title": title[:300],
            "uploader": uploader[:200],
            "media_type": req.media_type,
            "format": req.format,
            "quality": req.quality,
            "format_id": req.format_id,
            "status": "queued",
            "progress": 0.0,
            "speed_bytes_per_sec": 0.0,
            "eta_seconds": None,
            "total_bytes": None,
            "downloaded_bytes": 0,
            "file_name": None,
            "file_size_bytes": None,
            "duration_seconds": 0.0,
            "thumbnail_url": req.thumbnail_url,
            "error_message": None,
            "is_demo": is_demo,
            "owner_uid": owner_uid,
            "created_at": now,
            "updated_at": now,
        }
        with self._lock:
            self._jobs[job_id] = record
            self._persist_locked()

        assert self._queue is not None
        await self._queue.put(job_id)
        if self._redis is not None:
            try:
                self._redis.lpush("maxtube:queued", job_id)
            except Exception:
                pass
        return self._dict_to_job(record)

    def list_jobs(self, limit: int = 100) -> List[DownloadJob]:
        with self._lock:
            rows = sorted(
                self._jobs.values(),
                key=lambda x: x.get("created_at", ""),
                reverse=True,
            )[:limit]
            return [self._dict_to_job(r) for r in rows]

    def get_job(self, job_id: str) -> Optional[DownloadJob]:
        with self._lock:
            row = self._jobs.get(job_id)
            return self._dict_to_job(row) if row else None

    def cancel_job(self, job_id: str) -> Optional[DownloadJob]:
        self._canceled_ids.add(job_id)
        job = self.get_job(job_id)
        if not job:
            return None
        if job.status in {"queued", "extracting", "converting"}:
            self._update_job(job_id, status="canceled", speed_bytes_per_sec=0.0, error_message="Canceled by user")
        return self.get_job(job_id)

    async def retry_job(self, job_id: str) -> Optional[DownloadJob]:
        job = self.get_job(job_id)
        if not job:
            return None
        self._canceled_ids.discard(job_id)
        self._update_job(
            job_id,
            status="queued",
            progress=0.0,
            speed_bytes_per_sec=0.0,
            eta_seconds=None,
            downloaded_bytes=0,
            error_message=None,
        )
        await self.start_workers()
        assert self._queue is not None
        await self._queue.put(job_id)
        return self.get_job(job_id)

    def delete_job(self, job_id: str) -> bool:
        job = self.get_job(job_id)
        if not job:
            return False
        self._canceled_ids.add(job_id)
        if job.file_name:
            try:
                (MEDIA_ROOT / job.file_name).unlink(missing_ok=True)
            except OSError:
                pass
        with self._lock:
            self._jobs.pop(job_id, None)
            self._persist_locked()
        return True

    def storage_stats(self) -> StorageStats:
        used, count = get_used_storage_bytes()
        jobs = self.list_jobs(limit=500)
        completed = sum(1 for j in jobs if j.status == "completed")
        active = sum(1 for j in jobs if j.status in {"queued", "extracting", "converting"})
        from app.config import MAX_STORAGE_BYTES
        return StorageStats(
            used_bytes=used,
            max_bytes=MAX_STORAGE_BYTES,
            file_count=count,
            completed_jobs=completed,
            active_jobs=active,
        )

    def cleanup_storage(self) -> StorageStats:
        for p in MEDIA_ROOT.iterdir():
            if p.is_file() and p.name != "jobs.json":
                try:
                    p.unlink(missing_ok=True)
                except OSError:
                    pass
        with self._lock:
            self._jobs = {
                k: v for k, v in self._jobs.items() if v.get("status") in {"queued", "extracting", "converting"}
            }
            self._persist_locked()
        return self.storage_stats()
