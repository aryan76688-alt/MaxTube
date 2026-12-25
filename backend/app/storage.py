from __future__ import annotations

import os
from pathlib import Path
from typing import Iterator, Optional, Tuple

from fastapi import HTTPException
from fastapi.responses import StreamingResponse

from app.config import DB_PATH, MAX_STORAGE_BYTES, MEDIA_ROOT


def ensure_storage_dirs() -> None:
    MEDIA_ROOT.mkdir(parents=True, exist_ok=True)
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)


def get_used_storage_bytes() -> Tuple[int, int]:
    ensure_storage_dirs()
    total = 0
    count = 0
    for p in MEDIA_ROOT.iterdir():
        if p.is_file() and p.name not in {DB_PATH.name, "jobs.json"} and not p.name.endswith(".part"):
            total += p.stat().st_size
            count += 1
    return total, count


def enforce_storage_quota() -> None:
    used, _ = get_used_storage_bytes()
    if used >= MAX_STORAGE_BYTES:
        # Evict oldest media files automatically so service stays healthy
        files = [
            p
            for p in MEDIA_ROOT.iterdir()
            if p.is_file() and p.name not in {DB_PATH.name, "jobs.json"} and not p.name.endswith(".part")
        ]
        files.sort(key=lambda f: f.stat().st_mtime)
        for old_file in files:
            if used < int(MAX_STORAGE_BYTES * 0.8):
                break
            try:
                size = old_file.stat().st_size
                old_file.unlink(missing_ok=True)
                used -= size
            except OSError:
                pass


def resolve_media_path(file_name: str) -> Path:
    ensure_storage_dirs()
    safe_name = os.path.basename(file_name)
    if not safe_name or safe_name != file_name:
        raise HTTPException(status_code=400, detail="Invalid filename")
    path = (MEDIA_ROOT / safe_name).resolve()
    if path.parent != MEDIA_ROOT.resolve() or not path.exists() or not path.is_file():
        raise HTTPException(status_code=404, detail="Media file not found")
    return path


def guess_mime_type(path: Path) -> str:
    ext = path.suffix.lower()
    return {
        ".mp4": "video/mp4",
        ".webm": "video/webm",
        ".mp3": "audio/mpeg",
        ".m4a": "audio/mp4",
        ".opus": "audio/opus",
        ".ogg": "audio/ogg",
    }.get(ext, "application/octet-stream")


def stream_file_range(path: Path, range_header: Optional[str], download: bool = False) -> StreamingResponse:
    file_size = path.stat().st_size
    mime_type = guess_mime_type(path)
    disposition = f'attachment; filename="{path.name}"' if download else f'inline; filename="{path.name}"'

    start = 0
    end = file_size - 1
    status_code = 200

    if range_header and range_header.startswith("bytes="):
        spec = range_header[6:].strip()
        parts = spec.split("-", 1)
        try:
            if parts[0]:
                start = int(parts[0])
                end = int(parts[1]) if parts[1] else file_size - 1
            else:
                suffix = int(parts[1])
                start = max(0, file_size - suffix)
                end = file_size - 1
        except ValueError:
            raise HTTPException(status_code=416, detail="Invalid Range header")

        if start < 0 or end >= file_size or start > end:
            raise HTTPException(
                status_code=416,
                detail="Requested range not satisfiable",
                headers={"Content-Range": f"bytes */{file_size}"},
            )
        status_code = 206

    content_length = (end - start) + 1

    def iter_chunks() -> Iterator[bytes]:
        chunk_size = 256 * 1024
        with path.open("rb") as fh:
            fh.seek(start)
            remaining = content_length
            while remaining > 0:
                chunk = fh.read(min(chunk_size, remaining))
                if not chunk:
                    break
                remaining -= len(chunk)
                yield chunk

    headers = {
        "Accept-Ranges": "bytes",
        "Content-Length": str(content_length),
        "Content-Disposition": disposition,
        "Cache-Control": "no-store",
    }
    if status_code == 206:
        headers["Content-Range"] = f"bytes {start}-{end}/{file_size}"

    return StreamingResponse(iter_chunks(), status_code=status_code, media_type=mime_type, headers=headers)
