"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  Film,
  Music,
  Sparkles,
  User,
  Wand2,
} from "lucide-react";
import { useFirebase } from "@/components/FirebaseProvider";
import {
  GlassCard,
  JellyButton,
  MercuryLoader,
} from "@/components/LiquidPrimitives";
import { createDownloadJob, inspectMedia } from "@/lib/api";
import { useMaxTube } from "@/lib/store";
import type {
  FormatOption,
  InspectResponse,
  MediaType,
  TargetFormat,
} from "@/types/maxtube";

const VIDEO_FORMATS: Array<"mp4" | "webm"> = ["mp4", "webm"];
const AUDIO_FORMATS: Array<"mp3" | "m4a" | "opus"> = ["mp3", "m4a", "opus"];
const VIDEO_QUALITIES = ["2160p", "1440p", "1080p", "720p", "480p", "360p"] as const;

const DEMO_PRESETS = [
  { label: "4K Demo Reel", url: "maxtube://demo/liquid-neon-reel" },
  { label: "Midnight Amber Audio", url: "maxtube://demo/ambient-pulse-mix" },
  { label: "60fps Motion Clip", url: "maxtube://demo/urban-motion-clip" },
];

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  }
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "Est. auto";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function DownloaderInner() {
  const searchParams = useSearchParams();
  const initialUrl = searchParams.get("url") || "";
  const { idToken } = useFirebase();
  const {
    preferences,
    refreshJobs,
    refreshStorage,
    recordSearchQuery,
    pushToast,
  } = useMaxTube();

  const [urlInput, setUrlInput] = useState(initialUrl);
  const [inspecting, setInspecting] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [media, setMedia] = useState<InspectResponse | null>(null);

  const [mediaType, setMediaType] = useState<MediaType>("video");
  const [targetFormat, setTargetFormat] = useState<TargetFormat>(
    preferences.defaultVideoFormat
  );
  const [selectedQuality, setSelectedQuality] = useState<string>(
    preferences.defaultQuality === "audio" || preferences.defaultQuality === "best"
      ? "1080p"
      : preferences.defaultQuality
  );
  const [submitting, setSubmitting] = useState(false);
  const [queuedJobId, setQueuedJobId] = useState<string | null>(null);

  const runInspect = useCallback(
    async (rawUrl: string) => {
      const cleaned = rawUrl.trim();
      if (!cleaned) {
        setInspectError("Please paste a valid media URL to inspect.");
        return;
      }

      setInspecting(true);
      setInspectError(null);
      setQueuedJobId(null);

      try {
        const res = await inspectMedia(cleaned);
        setMedia(res);
        void recordSearchQuery(cleaned, "url");

        // Choose sensible initial quality from inspected formats
        const videoFormats = res.formats.filter((f) => f.media_type === "video");
        const matchedPref = videoFormats.find((f) =>
          f.quality_label.includes(selectedQuality)
        );
        if (!matchedPref && videoFormats.length > 0) {
          const firstLabel = videoFormats[0]?.quality_label ?? "";
          const qMatch = VIDEO_QUALITIES.find((q) => firstLabel.includes(q));
          if (qMatch) setSelectedQuality(qMatch);
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Failed to inspect media URL.";
        setInspectError(msg);
        setMedia(null);
      } finally {
        setInspecting(false);
      }
    },
    [recordSearchQuery, selectedQuality]
  );

  useEffect(() => {
    if (initialUrl.trim()) {
      setUrlInput(initialUrl);
      void runInspect(initialUrl);
    }
  }, [initialUrl, runInspect]);

  const handleModeChange = (nextMode: MediaType) => {
    setMediaType(nextMode);
    if (nextMode === "video") {
      setTargetFormat(preferences.defaultVideoFormat);
      if (selectedQuality === "audio") {
        setSelectedQuality(
          preferences.defaultQuality === "audio" || preferences.defaultQuality === "best"
            ? "1080p"
            : preferences.defaultQuality
        );
      }
    } else {
      setTargetFormat(preferences.defaultAudioFormat);
    }
  };

  const matchedFormats = useMemo(() => {
    if (!media) return [];
    return media.formats.filter((f) => f.media_type === mediaType);
  }, [media, mediaType]);

  const selectedFormatOption = useMemo<FormatOption | undefined>(() => {
    if (matchedFormats.length === 0) return undefined;
    if (mediaType === "audio") {
      return (
        matchedFormats.find((f) => f.ext.toLowerCase() === targetFormat) ||
        matchedFormats[0]
      );
    }
    return (
      matchedFormats.find(
        (f) =>
          f.quality_label.includes(selectedQuality) &&
          f.ext.toLowerCase() === targetFormat
      ) ||
      matchedFormats.find((f) => f.quality_label.includes(selectedQuality)) ||
      matchedFormats[0]
    );
  }, [matchedFormats, mediaType, selectedQuality, targetFormat]);

  const estimatedSizeText = useMemo(() => {
    if (selectedFormatOption?.filesize_approx) {
      return formatBytes(selectedFormatOption.filesize_approx);
    }
    if (!media) return "—";
    const dur = Math.max(5, media.duration_seconds);
    if (mediaType === "audio") {
      const bitrate = targetFormat === "opus" ? 20_000 : targetFormat === "m4a" ? 32_000 : 40_000;
      return formatBytes(dur * bitrate);
    }
    const factor: Record<string, number> = {
      "2160p": 650_000,
      "1440p": 420_000,
      "1080p": 260_000,
      "720p": 140_000,
      "480p": 85_000,
      "360p": 55_000,
    };
    return formatBytes(dur * (factor[selectedQuality] ?? 220_000));
  }, [media, mediaType, selectedFormatOption, selectedQuality, targetFormat]);

  const handleStartDownload = async () => {
    if (!media) return;
    setSubmitting(true);
    try {
      const job = await createDownloadJob(
        {
          url: media.source_url,
          media_type: mediaType,
          format: targetFormat,
          quality: mediaType === "audio" ? "audio" : selectedQuality,
          title: media.title,
          uploader: media.uploader,
          thumbnail_url: media.thumbnail_url ?? undefined,
          format_id: selectedFormatOption?.format_id,
        },
        idToken
      );
      setQueuedJobId(job.id);
      await Promise.all([refreshJobs(), refreshStorage()]);
      pushToast({
        title: "Download Started",
        description: `${media.title} (${targetFormat.toUpperCase()}) added to queue.`,
        variant: "success",
      });
    } catch (err) {
      pushToast({
        title: "Could not start download",
        description: err instanceof Error ? err.message : "Backend rejected request.",
        variant: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1
            data-bg=""
            className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]"
          >
            Stream <span className="maxtube-gradient-text">Downloader</span>
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Inspect real media streams up to 4K UHD or extract clean audio in MP3, M4A, or Opus.
          </p>
        </div>
        <Link href="/queue">
          <JellyButton variant="glass" size="sm">
            Go to Queue
            <ArrowRight className="h-3.5 w-3.5" />
          </JellyButton>
        </Link>
      </div>

      {/* URL Input Card */}
      <GlassCard className="p-5 space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runInspect(urlInput);
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <div
            data-glass=""
            className="flex flex-1 items-center gap-3 rounded-2xl px-4 py-3"
          >
            <Wand2 className="h-4 w-4 shrink-0 text-orange-400" />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste http(s):// media URL or maxtube://demo/..."
              aria-label="Media URL"
              className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
          </div>
          <JellyButton
            type="submit"
            variant="primary"
            size="md"
            disabled={inspecting}
            className="shrink-0"
          >
            {inspecting ? "Inspecting..." : "Inspect URL"}
          </JellyButton>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-[var(--text-muted)]">Demo presets:</span>
          {DEMO_PRESETS.map((preset) => (
            <JellyButton
              key={preset.url}
              type="button"
              variant="glass"
              size="sm"
              onClick={() => {
                setUrlInput(preset.url);
                void runInspect(preset.url);
              }}
            >
              <Sparkles className="h-3 w-3 text-orange-400" />
              {preset.label}
            </JellyButton>
          ))}
        </div>
      </GlassCard>

      {/* Loading State */}
      {inspecting && (
        <GlassCard className="p-10 flex flex-col items-center justify-center text-center">
          <MercuryLoader label="Probing streams & codecs via yt-dlp..." />
        </GlassCard>
      )}

      {/* Error State */}
      {inspectError && !inspecting && (
        <GlassCard className="p-5 border-red-500/40 bg-red-500/5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-red-400 mt-0.5" />
            <div>
              <h2 className="text-sm font-bold text-red-400">Inspection Error</h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {inspectError}
              </p>
            </div>
          </div>
        </GlassCard>
      )}

      {/* Inspected Media + Format/Quality Controls */}
      {media && !inspecting && (
        <div className="grid gap-6 lg:grid-cols-5">
          {/* Media Metadata Card */}
          <GlassCard className="p-5 lg:col-span-2 space-y-4">
            <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/60">
              {media.thumbnail_url ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={media.thumbnail_url}
                  alt={media.title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-orange-500/25 via-amber-500/10 to-zinc-900 p-4 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl maxtube-gradient-bg text-white shadow-lg shadow-orange-500/30">
                    {mediaType === "audio" ? (
                      <Music className="h-6 w-6" />
                    ) : (
                      <Film className="h-6 w-6" />
                    )}
                  </div>
                  <span className="mt-2 text-xs font-semibold uppercase tracking-wider text-orange-300">
                    {media.extractor}
                  </span>
                </div>
              )}
              <span className="absolute bottom-2.5 right-2.5 rounded-lg bg-black/75 px-2 py-0.5 text-xs font-semibold tabular-nums text-white">
                {formatDuration(media.duration_seconds)}
              </span>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {media.is_demo && (
                  <span className="rounded-full bg-orange-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-orange-400">
                    Authorized Demo
                  </span>
                )}
                <span className="rounded-full border border-white/15 px-2.5 py-0.5 text-[11px] text-[var(--text-secondary)]">
                  {media.formats.length} stream{media.formats.length === 1 ? "" : "s"}
                </span>
              </div>

              <h2 className="text-lg font-bold leading-snug text-[var(--text-primary)]">
                {media.title}
              </h2>

              <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1.5">
                  <User className="h-3.5 w-3.5 text-orange-400" />
                  {media.uploader}
                </span>
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Clock className="h-3.5 w-3.5 text-amber-400" />
                  {formatDuration(media.duration_seconds)}
                </span>
              </div>

              {media.description && (
                <p className="pt-1 text-xs leading-relaxed text-[var(--text-muted)] line-clamp-4">
                  {media.description}
                </p>
              )}
            </div>
          </GlassCard>

          {/* Format & Quality Selector Card */}
          <GlassCard className="p-5 lg:col-span-3 flex flex-col justify-between gap-5">
            <div className="space-y-5">
              {/* Video / Audio Mode Tabs */}
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Output Mode
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <JellyButton
                    type="button"
                    variant={mediaType === "video" ? "primary" : "glass"}
                    size="md"
                    onClick={() => handleModeChange("video")}
                  >
                    <Film className="h-4 w-4" />
                    Video
                  </JellyButton>
                  <JellyButton
                    type="button"
                    variant={mediaType === "audio" ? "primary" : "glass"}
                    size="md"
                    onClick={() => handleModeChange("audio")}
                  >
                    <Music className="h-4 w-4" />
                    Audio
                  </JellyButton>
                </div>
              </div>

              {/* Container Format */}
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Container Format
                </p>
                <div className="flex flex-wrap gap-2">
                  {(mediaType === "video" ? VIDEO_FORMATS : AUDIO_FORMATS).map(
                    (fmt) => (
                      <JellyButton
                        key={fmt}
                        type="button"
                        variant={targetFormat === fmt ? "primary" : "glass"}
                        size="sm"
                        onClick={() => setTargetFormat(fmt)}
                      >
                        {fmt.toUpperCase()}
                      </JellyButton>
                    )
                  )}
                </div>
              </div>

              {/* Resolution / Stream Quality */}
              {mediaType === "video" ? (
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Resolution (up to 4K)
                    </span>
                    <span className="text-xs text-[var(--text-secondary)]">
                      {matchedFormats.length} detected video profile
                      {matchedFormats.length === 1 ? "" : "s"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {VIDEO_QUALITIES.map((q) => {
                      const detected = matchedFormats.find((f) =>
                        f.quality_label.includes(q)
                      );
                      const active = selectedQuality === q;
                      return (
                        <button
                          key={q}
                          type="button"
                          data-glass=""
                          onClick={() => setSelectedQuality(q)}
                          className={`flex flex-col items-start rounded-2xl px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                            active
                              ? "border-orange-500 bg-orange-500/20 text-[var(--text-primary)]"
                              : "text-[var(--text-secondary)] hover:border-orange-500/40"
                          }`}
                        >
                          <div className="flex w-full items-center justify-between">
                            <span className="text-sm font-bold tabular-nums">
                              {q}
                            </span>
                            {q === "2160p" && (
                              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-400">
                                4K
                              </span>
                            )}
                          </div>
                          <span className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                            {detected?.filesize_approx
                              ? formatBytes(detected.filesize_approx)
                              : detected
                              ? detected.resolution || "Available"
                              : "Adaptive FFmpeg"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Detected Audio Streams
                  </p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {matchedFormats.map((fmt) => {
                      const active =
                        fmt.ext.toLowerCase() === targetFormat;
                      return (
                        <button
                          key={fmt.format_id}
                          type="button"
                          data-glass=""
                          onClick={() => {
                            if (
                              fmt.ext === "mp3" ||
                              fmt.ext === "m4a" ||
                              fmt.ext === "opus"
                            ) {
                              setTargetFormat(fmt.ext);
                            }
                          }}
                          className={`rounded-2xl p-3 text-left cursor-pointer ${
                            active
                              ? "border-orange-500 bg-orange-500/20"
                              : "hover:border-orange-500/40"
                          }`}
                        >
                          <div className="text-xs font-bold uppercase text-[var(--text-primary)]">
                            {fmt.quality_label}
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--text-muted)] tabular-nums">
                            {formatBytes(fmt.filesize_approx)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Summary + Enqueue Action */}
            <div className="space-y-3 border-t border-white/10 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[var(--text-secondary)]">
                  Target:{" "}
                  <strong className="text-[var(--text-primary)]">
                    {targetFormat.toUpperCase()} ·{" "}
                    {mediaType === "audio" ? "Hi-Fi Audio" : selectedQuality}
                  </strong>
                </span>
                <span className="tabular-nums text-[var(--text-secondary)]">
                  Est. Size:{" "}
                  <strong className="text-orange-400">{estimatedSizeText}</strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <JellyButton
                  type="button"
                  variant="primary"
                  size="lg"
                  disabled={submitting}
                  onClick={() => void handleStartDownload()}
                  className="flex-1 min-w-[200px]"
                >
                  <Download className="h-4 w-4" />
                  {submitting ? "Enqueuing..." : "Start Download"}
                </JellyButton>

                {queuedJobId && (
                  <Link href="/queue">
                    <JellyButton variant="glass" size="lg">
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      Open Queue
                      <ArrowRight className="h-4 w-4" />
                    </JellyButton>
                  </Link>
                )}
              </div>
            </div>
          </GlassCard>
        </div>
      )}
    </div>
  );
}

export default function DownloaderPage() {
  return (
    <Suspense
      fallback={
        <GlassCard className="p-10 flex justify-center">
          <MercuryLoader label="Loading Downloader..." />
        </GlassCard>
      }
    >
      <DownloaderInner />
    </Suspense>
  );
}
