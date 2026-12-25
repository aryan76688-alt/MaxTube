from __future__ import annotations

from typing import Literal, Optional, List
from pydantic import BaseModel, Field, HttpUrl


MediaType = Literal["video", "audio"]
TargetFormat = Literal["mp4", "webm", "mp3", "m4a", "opus"]
JobStatus = Literal["queued", "extracting", "converting", "completed", "failed", "canceled"]


class FormatOption(BaseModel):
    format_id: str
    ext: str
    media_type: MediaType
    quality_label: str
    resolution: Optional[str] = None
    fps: Optional[int] = None
    vcodec: Optional[str] = None
    acodec: Optional[str] = None
    filesize_approx: Optional[int] = None
    note: Optional[str] = None


class InspectRequest(BaseModel):
    url: str = Field(..., min_length=4, max_length=2048)


class InspectResponse(BaseModel):
    source_url: str
    extractor: str
    media_id: str
    title: str
    uploader: str
    duration_seconds: float
    thumbnail_url: Optional[str] = None
    description: Optional[str] = None
    is_demo: bool = False
    is_playlist: bool = False
    formats: List[FormatOption]
    recommended_video_formats: List[str]
    recommended_audio_formats: List[str]


class PlaylistItem(BaseModel):
    index: int
    id: str
    title: str
    url: str
    uploader: str = "Unknown"
    duration_seconds: float = 0.0
    thumbnail_url: Optional[str] = None


class PlaylistInspectResponse(BaseModel):
    source_url: str
    title: str
    uploader: str
    item_count: int
    is_demo: bool = False
    items: List[PlaylistItem]


class CreateJobRequest(BaseModel):
    url: str = Field(..., min_length=4, max_length=2048)
    media_type: MediaType = "video"
    format: TargetFormat = "mp4"
    quality: str = Field(default="1080p", max_length=64)
    title: Optional[str] = Field(default=None, max_length=300)
    uploader: Optional[str] = Field(default=None, max_length=200)
    thumbnail_url: Optional[str] = Field(default=None, max_length=2048)
    format_id: Optional[str] = Field(default=None, max_length=64)


class BatchCreateJobRequest(BaseModel):
    items: List[CreateJobRequest] = Field(..., min_length=1, max_length=25)


class DownloadJob(BaseModel):
    id: str
    source_url: str
    title: str
    uploader: str
    media_type: MediaType
    format: TargetFormat
    quality: str
    status: JobStatus
    progress: float = 0.0
    speed_bytes_per_sec: float = 0.0
    eta_seconds: Optional[float] = None
    total_bytes: Optional[int] = None
    downloaded_bytes: int = 0
    file_name: Optional[str] = None
    file_size_bytes: Optional[int] = None
    duration_seconds: float = 0.0
    thumbnail_url: Optional[str] = None
    error_message: Optional[str] = None
    is_demo: bool = False
    owner_uid: Optional[str] = None
    created_at: str
    updated_at: str


class StorageStats(BaseModel):
    used_bytes: int
    max_bytes: int
    file_count: int
    completed_jobs: int
    active_jobs: int


class SearchResponseItem(BaseModel):
    id: str
    title: str
    uploader: str
    duration_seconds: float
    url: str
    thumbnail_url: Optional[str] = None
    category: str
    is_demo: bool = False
    tags: List[str] = []


class HealthResponse(BaseModel):
    status: str
    yt_dlp_version: str
    ffmpeg_available: bool
    ffmpeg_path: Optional[str] = None
    queue_backend: str
    storage_backend: str
    firestore_enabled: bool
    active_jobs: int
