from __future__ import annotations

import asyncio
import json
from contextlib import asynccontextmanager
from typing import List, Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from app.auth import verify_optional_bearer_token
from app.config import ALLOWED_ORIGINS, DEMO_SAMPLES, FIREBASE_PROJECT_ID
from app.job_manager import JobManager
from app.media_engine import (
    find_ffmpeg_executable,
    get_yt_dlp_version,
    inspect_media_url,
    inspect_playlist_url,
)
from app.models import (
    BatchCreateJobRequest,
    CreateJobRequest,
    DownloadJob,
    HealthResponse,
    InspectRequest,
    InspectResponse,
    PlaylistInspectResponse,
    SearchResponseItem,
    StorageStats,
)
from app.storage import resolve_media_path, stream_file_range

job_manager = JobManager()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await job_manager.start_workers()
    yield
    await job_manager.stop_workers()


app = FastAPI(
    title="MaxTube Media Engine API",
    version="1.0.0",
    description="FastAPI + yt-dlp + FFmpeg media inspection, conversion, queue management, and HTTP Range streaming backend.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_origin_regex=r"https://.*\.workers\.dev|https://.*\.pages\.dev|https://.*\.run\.app|https://.*\.cloud\.run|http://localhost:\d+",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/", tags=["system"])
async def root():
    return {
        "service": "MaxTube Media Engine API",
        "docs": "/docs",
        "health": "/health",
    }


@app.get("/health", response_model=HealthResponse, tags=["system"])
async def health():
    ffmpeg_path = find_ffmpeg_executable()
    stats = job_manager.storage_stats()
    return HealthResponse(
        status="ok",
        yt_dlp_version=get_yt_dlp_version(),
        ffmpeg_available=bool(ffmpeg_path),
        ffmpeg_path=ffmpeg_path,
        queue_backend=job_manager.queue_backend_name,
        storage_backend=job_manager.storage_backend_name,
        firestore_enabled=bool(FIREBASE_PROJECT_ID),
        active_jobs=stats.active_jobs,
    )


@app.get("/api/search", response_model=List[SearchResponseItem], tags=["discovery"])
async def search_media(q: str = Query(default="", max_length=200)):
    query = q.strip().lower()
    items = [
        SearchResponseItem(
            id=s["slug"],
            title=s["title"],
            uploader=s["uploader"],
            duration_seconds=float(s["duration_seconds"]),
            url=f"maxtube://demo/{s['slug']}",
            category=s["category"],
            is_demo=True,
            tags=s["tags"],
        )
        for s in DEMO_SAMPLES
    ]
    if not query:
        return items
    filtered = [
        item
        for item in items
        if query in item.title.lower()
        or query in item.uploader.lower()
        or query in item.category.lower()
        or any(query in t.lower() for t in item.tags)
    ]
    return filtered


@app.post("/api/inspect", response_model=InspectResponse, tags=["media"])
async def inspect_url(payload: InspectRequest):
    try:
        return await asyncio.to_thread(inspect_media_url, payload.url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Inspection failed: {exc}")


@app.post("/api/inspect/playlist", response_model=PlaylistInspectResponse, tags=["media"])
async def inspect_playlist(payload: InspectRequest):
    try:
        return await asyncio.to_thread(inspect_playlist_url, payload.url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Playlist inspection failed: {exc}")


@app.post("/api/jobs", response_model=DownloadJob, status_code=201, tags=["jobs"])
async def create_job(
    payload: CreateJobRequest,
    owner_uid: Optional[str] = Depends(verify_optional_bearer_token),
):
    return await job_manager.enqueue_job(payload, owner_uid=owner_uid)


@app.post("/api/jobs/batch", response_model=List[DownloadJob], status_code=201, tags=["jobs"])
async def create_batch_jobs(
    payload: BatchCreateJobRequest,
    owner_uid: Optional[str] = Depends(verify_optional_bearer_token),
):
    created: List[DownloadJob] = []
    for item in payload.items:
        created.append(await job_manager.enqueue_job(item, owner_uid=owner_uid))
    return created


@app.get("/api/jobs", response_model=List[DownloadJob], tags=["jobs"])
async def list_jobs(limit: int = Query(default=100, ge=1, le=500)):
    return job_manager.list_jobs(limit=limit)


@app.get("/api/jobs/{job_id}", response_model=DownloadJob, tags=["jobs"])
async def get_job(job_id: str):
    job = job_manager.get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@app.post("/api/jobs/{job_id}/cancel", response_model=DownloadJob, tags=["jobs"])
async def cancel_job(job_id: str):
    job = job_manager.cancel_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@app.post("/api/jobs/{job_id}/retry", response_model=DownloadJob, tags=["jobs"])
async def retry_job(job_id: str):
    job = await job_manager.retry_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@app.delete("/api/jobs/{job_id}", tags=["jobs"])
async def delete_job(job_id: str):
    deleted = job_manager.delete_job(job_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Job not found")
    return {"deleted": True, "id": job_id}


@app.get("/api/jobs/{job_id}/events", tags=["jobs"])
async def stream_job_events(job_id: str):
    job = job_manager.get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    async def event_stream():
        last_payload = ""
        for _ in range(300):
            current = job_manager.get_job(job_id)
            if not current:
                break
            payload = current.model_dump_json()
            if payload != last_payload:
                yield f"data: {payload}\n\n"
                last_payload = payload
            if current.status in {"completed", "failed", "canceled"}:
                break
            await asyncio.sleep(0.35)

    return StreamingResponse(event_stream(), media_type="text/event-stream")


@app.get("/api/files/{job_id}/stream", tags=["files"])
async def stream_media_file(job_id: str, range: Optional[str] = Header(default=None)):
    job = job_manager.get_job(job_id)
    if not job or not job.file_name:
        raise HTTPException(status_code=404, detail="Media file not available for this job")
    path = resolve_media_path(job.file_name)
    return stream_file_range(path, range, download=False)


@app.get("/api/files/{job_id}/download", tags=["files"])
async def download_media_file(job_id: str, range: Optional[str] = Header(default=None)):
    job = job_manager.get_job(job_id)
    if not job or not job.file_name:
        raise HTTPException(status_code=404, detail="Media file not available for this job")
    path = resolve_media_path(job.file_name)
    return stream_file_range(path, range, download=True)


@app.get("/api/storage", response_model=StorageStats, tags=["storage"])
async def get_storage():
    return job_manager.storage_stats()


@app.post("/api/storage/cleanup", response_model=StorageStats, tags=["storage"])
async def cleanup_storage():
    return job_manager.cleanup_storage()
