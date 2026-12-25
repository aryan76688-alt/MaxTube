from __future__ import annotations

import os
import tempfile
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Isolate media & db dir before importing app
_tmp = tempfile.mkdtemp(prefix="maxtube_test_")
os.environ["MAXTUBE_MEDIA_DIR"] = _tmp
os.environ["MAXTUBE_DB_PATH"] = str(Path(_tmp) / "test.db")

from main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_health_endpoint(client: TestClient):
    res = client.get("/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert data["ffmpeg_available"] is True
    assert data["yt_dlp_version"] != "unknown"


def test_search_demo_samples(client: TestClient):
    res = client.get("/api/search?q=4k")
    assert res.status_code == 200
    items = res.json()
    assert len(items) >= 1
    assert items[0]["url"].startswith("maxtube://demo/")


def test_inspect_demo_url(client: TestClient):
    res = client.post("/api/inspect", json={"url": "maxtube://demo/liquid-neon-reel"})
    assert res.status_code == 200
    data = res.json()
    assert data["is_demo"] is True
    assert len(data["formats"]) >= 5
    assert "mp4" in data["recommended_video_formats"]
    assert "mp3" in data["recommended_audio_formats"]


def test_inspect_rejects_localhost_ssrf(client: TestClient):
    res = client.post("/api/inspect", json={"url": "http://127.0.0.1:8080/secret"})
    assert res.status_code == 400
    assert "blocked" in res.json()["detail"].lower()


def test_inspect_playlist_demo(client: TestClient):
    res = client.post("/api/inspect/playlist", json={"url": "maxtube://playlist/demo"})
    assert res.status_code == 200
    data = res.json()
    assert data["item_count"] == 3
    assert len(data["items"]) == 3


def test_real_ffmpeg_demo_download_and_range_stream(client: TestClient):
    res = client.post(
        "/api/jobs",
        json={
            "url": "maxtube://demo/ambient-pulse-mix",
            "media_type": "audio",
            "format": "mp3",
            "quality": "192k",
            "title": "Midnight Amber Test",
        },
    )
    assert res.status_code == 201
    job = res.json()
    job_id = job["id"]

    deadline = time.time() + 25.0
    final_job = job
    while time.time() < deadline:
        r = client.get(f"/api/jobs/{job_id}")
        assert r.status_code == 200
        final_job = r.json()
        if final_job["status"] in {"completed", "failed", "canceled"}:
            break
        time.sleep(0.3)

    assert final_job["status"] == "completed", final_job
    assert final_job["progress"] == 100.0
    assert final_job["file_size_bytes"] > 1000

    # Stream full + byte range
    stream_res = client.get(f"/api/files/{job_id}/stream", headers={"Range": "bytes=0-511"})
    assert stream_res.status_code == 206
    assert len(stream_res.content) == 512
    assert stream_res.headers["accept-ranges"] == "bytes"

    dl_res = client.get(f"/api/files/{job_id}/download")
    assert dl_res.status_code == 200
    assert "attachment" in dl_res.headers["content-disposition"]

    # Retry & delete
    del_res = client.delete(f"/api/jobs/{job_id}")
    assert del_res.status_code == 200
