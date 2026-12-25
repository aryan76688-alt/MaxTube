"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckSquare,
  Clock,
  Download,
  ListVideo,
  Sparkles,
  Square,
} from "lucide-react";
import { useFirebase } from "@/components/FirebaseProvider";
import {
  GlassCard,
  JellyButton,
  MercuryLoader,
} from "@/components/LiquidPrimitives";
import { createBatchJobs, inspectPlaylist } from "@/lib/api";
import { useMaxTube } from "@/lib/store";
import type {
  CreateJobPayload,
  PlaylistInspectResponse,
  TargetFormat,
} from "@/types/maxtube";

const ALL_FORMATS: TargetFormat[] = ["mp4", "webm", "mp3", "m4a", "opus"];
const VIDEO_QUALITIES = ["2160p", "1440p", "1080p", "720p", "480p", "360p"];

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function PlaylistInner() {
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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playlist, setPlaylist] = useState<PlaylistInspectResponse | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [batchFormat, setBatchFormat] = useState<TargetFormat>(
    preferences.defaultVideoFormat
  );
  const [batchQuality, setBatchQuality] = useState<string>(
    preferences.defaultQuality === "audio" || preferences.defaultQuality === "best"
      ? "1080p"
      : preferences.defaultQuality
  );
  const [submitting, setSubmitting] = useState(false);
  const [enqueuedCount, setEnqueuedCount] = useState<number>(0);

  const isAudioFormat = batchFormat === "mp3" || batchFormat === "m4a" || batchFormat === "opus";

  const handleInspect = useCallback(
    async (rawUrl: string) => {
      const cleaned = rawUrl.trim();
      if (!cleaned) {
        setError("Enter a playlist URL or load the demo collection.");
        return;
      }
      setLoading(true);
      setError(null);
      setEnqueuedCount(0);

      try {
        const res = await inspectPlaylist(cleaned);
        setPlaylist(res);
        setSelectedIds(new Set(res.items.map((item) => item.id)));
        void recordSearchQuery(cleaned, "url");
      } catch (err) {
        setPlaylist(null);
        setSelectedIds(new Set());
        setError(
          err instanceof Error ? err.message : "Failed to inspect playlist."
        );
      } finally {
        setLoading(false);
      }
    },
    [recordSearchQuery]
  );

  useEffect(() => {
    if (initialUrl.trim()) {
      setUrlInput(initialUrl);
      void handleInspect(initialUrl);
    }
  }, [initialUrl, handleInspect]);

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const selectedItems = useMemo(() => {
    if (!playlist) return [];
    return playlist.items.filter((item) => selectedIds.has(item.id));
  }, [playlist, selectedIds]);

  const handleEnqueueSelected = async () => {
    if (selectedItems.length === 0) {
      pushToast({
        title: "No tracks selected",
        description: "Select at least one playlist item to enqueue.",
        variant: "info",
      });
      return;
    }

    const capped = selectedItems.slice(0, 25);
    const payloads: CreateJobPayload[] = capped.map((item) => ({
      url: item.url,
      media_type: isAudioFormat ? "audio" : "video",
      format: batchFormat,
      quality: isAudioFormat ? "audio" : batchQuality,
      title: item.title,
      uploader: item.uploader,
      thumbnail_url: item.thumbnail_url ?? undefined,
    }));

    setSubmitting(true);
    try {
      const created = await createBatchJobs(payloads, idToken);
      setEnqueuedCount(created.length);
      await Promise.all([refreshJobs(), refreshStorage()]);
      pushToast({
        title: "Batch Enqueued",
        description: `${created.length} item${created.length === 1 ? "" : "s"} added to download queue.`,
        variant: "success",
      });
    } catch (err) {
      pushToast({
        title: "Batch enqueue failed",
        description: err instanceof Error ? err.message : "Could not enqueue batch.",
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
            Playlist <span className="maxtube-gradient-text">Batcher</span>
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Inspect collections, cherry-pick items, and queue batch video or audio conversions.
          </p>
        </div>
        <Link href="/queue">
          <JellyButton variant="glass" size="sm">
            View Queue
            <ArrowRight className="h-3.5 w-3.5" />
          </JellyButton>
        </Link>
      </div>

      {/* Playlist URL Form */}
      <GlassCard className="p-5 space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleInspect(urlInput);
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <div
            data-glass=""
            className="flex flex-1 items-center gap-3 rounded-2xl px-4 py-3"
          >
            <ListVideo className="h-4 w-4 shrink-0 text-orange-400" />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste playlist URL or load maxtube://playlist/demo..."
              aria-label="Playlist URL"
              className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
          </div>
          <JellyButton
            type="submit"
            variant="primary"
            size="md"
            disabled={loading}
            className="shrink-0"
          >
            {loading ? "Inspecting..." : "Inspect Playlist"}
          </JellyButton>
          <JellyButton
            type="button"
            variant="glass"
            size="md"
            disabled={loading}
            onClick={() => {
              const demoUrl = "maxtube://playlist/demo";
              setUrlInput(demoUrl);
              void handleInspect(demoUrl);
            }}
          >
            <Sparkles className="h-4 w-4 text-amber-400" />
            Load Demo Collection
          </JellyButton>
        </form>
      </GlassCard>

      {loading && (
        <GlassCard className="p-10 flex justify-center">
          <MercuryLoader label="Expanding playlist items..." />
        </GlassCard>
      )}

      {error && !loading && (
        <GlassCard className="p-5 border-red-500/40 bg-red-500/5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-red-400 mt-0.5" />
            <div>
              <h2 className="text-sm font-bold text-red-400">Playlist Inspection Error</h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">{error}</p>
            </div>
          </div>
        </GlassCard>
      )}

      {playlist && !loading && (
        <div className="space-y-5">
          {/* Batch Controls Bar */}
          <GlassCard className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-[var(--text-primary)]">
                    {playlist.title}
                  </h2>
                  {playlist.is_demo && (
                    <span className="rounded-full bg-orange-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-orange-400">
                      Demo Collection
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  {playlist.uploader} · {playlist.item_count} item
                  {playlist.item_count === 1 ? "" : "s"} ·{" "}
                  <span className="tabular-nums font-semibold text-orange-400">
                    {selectedItems.length} selected
                  </span>
                </p>
              </div>

              <div className="flex items-center gap-2">
                <JellyButton
                  type="button"
                  variant="glass"
                  size="sm"
                  onClick={() =>
                    setSelectedIds(new Set(playlist.items.map((item) => item.id)))
                  }
                >
                  Select All
                </JellyButton>
                <JellyButton
                  type="button"
                  variant="glass"
                  size="sm"
                  onClick={() => setSelectedIds(new Set())}
                >
                  Clear
                </JellyButton>
              </div>
            </div>

            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4">
                <div>
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Batch Format
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_FORMATS.map((fmt) => (
                      <JellyButton
                        key={fmt}
                        type="button"
                        variant={batchFormat === fmt ? "primary" : "glass"}
                        size="sm"
                        onClick={() => setBatchFormat(fmt)}
                      >
                        {fmt.toUpperCase()}
                      </JellyButton>
                    ))}
                  </div>
                </div>

                {!isAudioFormat && (
                  <div>
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Video Quality
                    </p>
                    <select
                      value={batchQuality}
                      onChange={(e) => setBatchQuality(e.target.value)}
                      aria-label="Batch video quality"
                      data-glass=""
                      className="rounded-xl px-3 py-2 text-xs font-semibold text-[var(--text-primary)] bg-transparent focus:outline-none"
                    >
                      {VIDEO_QUALITIES.map((q) => (
                        <option key={q} value={q} className="bg-zinc-900 text-white">
                          {q}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3">
                <JellyButton
                  type="button"
                  variant="primary"
                  size="md"
                  disabled={submitting || selectedItems.length === 0}
                  onClick={() => void handleEnqueueSelected()}
                >
                  <Download className="h-4 w-4" />
                  {submitting
                    ? "Enqueuing..."
                    : `Enqueue Selected (${Math.min(25, selectedItems.length)})`}
                </JellyButton>

                {enqueuedCount > 0 && (
                  <Link href="/queue">
                    <JellyButton variant="glass" size="md">
                      Open Queue
                      <ArrowRight className="h-4 w-4" />
                    </JellyButton>
                  </Link>
                )}
              </div>
            </div>
          </GlassCard>

          {/* Playlist Items List */}
          <div className="space-y-2.5">
            {playlist.items.map((item) => {
              const checked = selectedIds.has(item.id);
              return (
                <GlassCard
                  key={item.id}
                  interactive
                  onClick={() => toggleItem(item.id)}
                  className={`p-4 flex items-center justify-between gap-4 ${
                    checked ? "border-orange-500/45 bg-orange-500/10" : ""
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleItem(item.id)}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Select ${item.title}`}
                      className="sr-only"
                    />
                    <span className="shrink-0 text-orange-400">
                      {checked ? (
                        <CheckSquare className="h-5 w-5" />
                      ) : (
                        <Square className="h-5 w-5 text-[var(--text-muted)]" />
                      )}
                    </span>
                    <span className="w-6 shrink-0 text-center text-xs font-bold tabular-nums text-[var(--text-muted)]">
                      {item.index}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {item.title}
                      </p>
                      <p className="truncate text-xs text-[var(--text-secondary)]">
                        {item.uploader} · {item.url}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs tabular-nums text-[var(--text-muted)]">
                    <Clock className="h-3.5 w-3.5" />
                    {formatDuration(item.duration_seconds)}
                  </span>
                </GlassCard>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default function PlaylistPage() {
  return (
    <Suspense
      fallback={
        <GlassCard className="p-10 flex justify-center">
          <MercuryLoader label="Loading Playlist Batcher..." />
        </GlassCard>
      }
    >
      <PlaylistInner />
    </Suspense>
  );
}
