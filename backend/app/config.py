import os
from pathlib import Path
from typing import List

BASE_DIR = Path(__file__).resolve().parent.parent
MEDIA_ROOT = Path(os.environ.get("MAXTUBE_MEDIA_DIR", "/tmp/maxtube_media"))
DB_PATH = Path(os.environ.get("MAXTUBE_DB_PATH", str(MEDIA_ROOT / "maxtube.db")))
MAX_STORAGE_BYTES = int(os.environ.get("MAXTUBE_MAX_STORAGE_BYTES", str(450 * 1024 * 1024)))
MAX_CONCURRENT_JOBS = int(os.environ.get("MAXTUBE_MAX_CONCURRENT_JOBS", "2"))
REDIS_URL = os.environ.get("REDIS_URL", "").strip()
DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
FIREBASE_PROJECT_ID = os.environ.get("FIREBASE_PROJECT_ID", "plexiform-voyage-54flp")

ALLOWED_ORIGINS: List[str] = [
    origin.strip()
    for origin in os.environ.get(
        "MAXTUBE_ALLOWED_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000,https://maxtube.aryan76688.workers.dev",
    ).split(",")
    if origin.strip()
]

VIDEO_FORMATS = {"mp4", "webm"}
AUDIO_FORMATS = {"mp3", "m4a", "opus"}
ALL_FORMATS = VIDEO_FORMATS | AUDIO_FORMATS

DEMO_SAMPLES = [
    {
        "slug": "liquid-neon-reel",
        "title": "MaxTube 4K Optical Glass Demo Reel",
        "uploader": "MaxTube Studio",
        "duration_seconds": 12.0,
        "description": "Authorized local synthesis demo video with stereo audio tone and motion bars for verifying MP4, WEBM, MP3, M4A, and OPUS pipelines.",
        "category": "Demo",
        "tags": ["4K", "Demo", "Authorized"],
    },
    {
        "slug": "ambient-pulse-mix",
        "title": "Midnight Amber — Lossless Synth Stem",
        "uploader": "MaxTube Audio Lab",
        "duration_seconds": 15.0,
        "description": "Authorized local multi-harmonic audio & visual waveform sample for testing audio extraction and built-in spectrum playback.",
        "category": "Audio",
        "tags": ["Hi-Fi", "Audio", "Authorized"],
    },
    {
        "slug": "urban-motion-clip",
        "title": "Night Drive — 60fps Motion Test Pattern",
        "uploader": "MaxTube Motion",
        "duration_seconds": 10.0,
        "description": "Authorized high-contrast test stream for verifying quality downscaling (1080p/720p/480p/360p) and HTTP Range seeking.",
        "category": "Motion",
        "tags": ["60fps", "HDR", "Authorized"],
    },
]
