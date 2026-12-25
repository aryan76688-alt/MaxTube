export type MediaType = "video" | "audio";

export type TargetFormat = "mp4" | "webm" | "mp3" | "m4a" | "opus";

export type JobStatus =
  | "queued"
  | "extracting"
  | "converting"
  | "completed"
  | "failed"
  | "canceled";

export interface FormatOption {
  format_id: string;
  ext: string;
  media_type: MediaType;
  quality_label: string;
  resolution?: string | null;
  fps?: number | null;
  vcodec?: string | null;
  acodec?: string | null;
  filesize_approx?: number | null;
  note?: string | null;
}

export interface InspectResponse {
  source_url: string;
  extractor: string;
  media_id: string;
  title: string;
  uploader: string;
  duration_seconds: number;
  thumbnail_url?: string | null;
  description?: string | null;
  is_demo: boolean;
  is_playlist: boolean;
  formats: FormatOption[];
  recommended_video_formats: string[];
  recommended_audio_formats: string[];
}

export interface PlaylistItem {
  index: number;
  id: string;
  title: string;
  url: string;
  uploader: string;
  duration_seconds: number;
  thumbnail_url?: string | null;
}

export interface PlaylistInspectResponse {
  source_url: string;
  title: string;
  uploader: string;
  item_count: number;
  is_demo: boolean;
  items: PlaylistItem[];
}

export interface CreateJobPayload {
  url: string;
  media_type: MediaType;
  format: TargetFormat;
  quality: string;
  title?: string;
  uploader?: string;
  thumbnail_url?: string;
  format_id?: string;
}

export interface DownloadJob {
  id: string;
  source_url: string;
  title: string;
  uploader: string;
  media_type: MediaType;
  format: TargetFormat;
  quality: string;
  status: JobStatus;
  progress: number;
  speed_bytes_per_sec: number;
  eta_seconds?: number | null;
  total_bytes?: number | null;
  downloaded_bytes: number;
  file_name?: string | null;
  file_size_bytes?: number | null;
  duration_seconds: number;
  thumbnail_url?: string | null;
  error_message?: string | null;
  is_demo: boolean;
  owner_uid?: string | null;
  created_at: string;
  updated_at: string;
}

export interface StorageStats {
  used_bytes: number;
  max_bytes: number;
  file_count: number;
  completed_jobs: number;
  active_jobs: number;
}

export interface SearchResponseItem {
  id: string;
  title: string;
  uploader: string;
  duration_seconds: number;
  url: string;
  thumbnail_url?: string | null;
  category: string;
  is_demo: boolean;
  tags: string[];
}

export interface HealthResponse {
  status: string;
  yt_dlp_version: string;
  ffmpeg_available: boolean;
  ffmpeg_path?: string | null;
  queue_backend: string;
  storage_backend: string;
  firestore_enabled: boolean;
  active_jobs: number;
}

export type DefaultQualityOption =
  | "2160p"
  | "1440p"
  | "1080p"
  | "720p"
  | "480p"
  | "360p"
  | "best"
  | "audio";

export interface UserPreferences {
  ownerId: string;
  theme: "dark" | "light";
  defaultVideoFormat: "mp4" | "webm";
  defaultAudioFormat: "mp3" | "m4a" | "opus";
  defaultQuality: DefaultQualityOption;
  autoConvertAudio: boolean;
  updatedAt: string;
}

export interface SearchHistoryRecord {
  id?: string;
  ownerId: string;
  query: string;
  kind: "search" | "url";
  createdAt: string;
}

export interface CloudDownloadRecord {
  id?: string;
  ownerId: string;
  jobId: string;
  sourceUrl: string;
  title: string;
  uploader?: string;
  mediaType: MediaType;
  format: TargetFormat;
  quality?: string;
  status: JobStatus;
  durationSeconds?: number;
  fileSizeBytes?: number;
  thumbnailUrl?: string;
  createdAt: string;
}
