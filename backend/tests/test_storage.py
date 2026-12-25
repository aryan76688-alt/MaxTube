from __future__ import annotations

import os
import tempfile
from pathlib import Path

os.environ.setdefault("MAXTUBE_MEDIA_DIR", tempfile.mkdtemp(prefix="maxtube_storage_"))

from app.storage import guess_mime_type, resolve_media_path  # noqa: E402
from fastapi import HTTPException  # noqa: E402
import pytest  # noqa: E402


def test_guess_mime_types():
    assert guess_mime_type(Path("clip.mp4")) == "video/mp4"
    assert guess_mime_type(Path("clip.webm")) == "video/webm"
    assert guess_mime_type(Path("audio.mp3")) == "audio/mpeg"
    assert guess_mime_type(Path("audio.m4a")) == "audio/mp4"
    assert guess_mime_type(Path("audio.opus")) == "audio/opus"


def test_resolve_media_path_blocks_traversal():
    with pytest.raises(HTTPException) as exc:
        resolve_media_path("../etc/passwd")
    assert exc.value.status_code == 400
