"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Clock,
  Cloud,
  Download,
  ExternalLink,
  Film,
  LogIn,
  Music,
  Search,
  Trash2,
  Wand2,
} from "lucide-react";
import { useFirebase } from "@/components/FirebaseProvider";
import { GlassCard, JellyButton } from "@/components/LiquidPrimitives";
import { createDownloadJob } from "@/lib/api";
import { useMaxTube } from "@/lib/store";
import type { MediaType, TargetFormat } from "@/types/maxtube";

interface UnifiedHistoryItem {
  key: string;
  title: string;
  uploader: string;
  sourceUrl: string;
  mediaType: MediaType;
  format: TargetFormat;
  quality: string;
  status: string;
  createdAt: string;
  source: "local" | "cloud" | "synced";
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString();
}

export default function HistoryPage() {
  const {
    user,
    idToken,
    loading: authLoading,
    needsBrowserFallback,
    standaloneUrl,
    signInWithGoogle,
    cloudDownloads,
    cloudSearches,
  } = useFirebase();

  const {
    jobs,
    searchHistory,
    clearLocalHistory,
    refreshJobs,
    refreshStorage,
    pushToast,
  } = useMaxTube();

  const [reloadingKey, setReloadingKey] = useState<string | null>(null);

  const mergedDownloads = useMemo<UnifiedHistoryItem[]>(() => {
    const byId = new Map<string, UnifiedHistoryItem>();

    for (const c of cloudDownloads) {
      byId.set(c.jobId, {
        key: c.jobId,
        title: c.title,
        uploader: c.uploader || "Unknown",
        sourceUrl: c.sourceUrl,
        mediaType: c.mediaType,
        format: c.format,
        quality: c.quality || "best",
        status: c.status,
        createdAt: c.createdAt,
        source: "cloud",
      });
    }

    for (const j of jobs) {
      const existing = byId.get(j.id);
      byId.set(j.id, {
        key: j.id,
        title: j.title,
        uploader: j.uploader,
        sourceUrl: j.source_url,
        mediaType: j.media_type,
        format: j.format,
        quality: j.quality,
        status: j.status,
        createdAt: j.created_at,
        source: existing ? "synced" : "local",
      });
    }

    return Array.from(byId.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  }, [jobs, cloudDownloads]);

  const handleRedownload = async (item: UnifiedHistoryItem) => {
    setReloadingKey(item.key);
    try {
      await createDownloadJob(
        {
          url: item.sourceUrl,
          media_type: item.mediaType,
          format: item.format,
          quality: item.quality,
          title: item.title,
          uploader: item.uploader,
        },
        idToken
      );
      await Promise.all([refreshJobs(), refreshStorage()]);
      pushToast({
        title: "Re-download Queued",
        description: `${item.title} (${item.format.toUpperCase()})`,
        variant: "success",
      });
    } catch (err) {
      pushToast({
        title: "Re-download failed",
        description: err instanceof Error ? err.message : "Could not requeue media.",
        variant: "error",
      });
    } finally {
      setReloadingKey(null);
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
            Activity <span className="maxtube-gradient-text">History</span>
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Recent searches, URL inspections, and cross-device download records.
          </p>
        </div>

        {user && (
          <span
            data-glass=""
            className="inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium text-emerald-400"
          >
            <Cloud className="h-3.5 w-3.5" />
            Synced ({cloudSearches.length} searches · {cloudDownloads.length} downloads)
          </span>
        )}
      </div>

      {/* Non-blocking Google Sign-In Prompt */}
      {!user && (
        <GlassCard className="p-5 border-orange-500/35">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Sync Your History Across Devices
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Sign in with Google to back up searches and download history to Firestore. Local history stays available even when signed out.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <JellyButton
                type="button"
                variant="primary"
                size="sm"
                disabled={authLoading}
                onClick={() => void signInWithGoogle()}
              >
                <LogIn className="h-4 w-4" />
                Sign in with Google
              </JellyButton>
              {needsBrowserFallback && standaloneUrl && (
                <a
                  href={standaloneUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <JellyButton type="button" variant="glass" size="sm">
                    Open Standalone
                    <ExternalLink className="h-3.5 w-3.5" />
                  </JellyButton>
                </a>
              )}
            </div>
          </div>
        </GlassCard>
      )}

      {/* Recent Searches & Inspected URLs */}
      <GlassCard className="p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-orange-400" />
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Recent Searches &amp; URL Inspections
            </h2>
          </div>
          {searchHistory.length > 0 && (
            <JellyButton
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearLocalHistory}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Local
            </JellyButton>
          )}
        </div>

        {searchHistory.length === 0 ? (
          <p className="py-4 text-center text-xs text-[var(--text-secondary)]">
            No search queries or URL inspections recorded yet.
          </p>
        ) : (
          <div className="space-y-2">
            {searchHistory.map((item, idx) => {
              const targetRoute =
                item.query.includes("playlist") || item.query.includes("list=")
                  ? `/playlist?url=${encodeURIComponent(item.query)}`
                  : `/downloader?url=${encodeURIComponent(item.query)}`;
              return (
                <div
                  key={`${item.id ?? item.query}_${idx}`}
                  data-glass=""
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-orange-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-orange-400">
                        {item.kind}
                      </span>
                      <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                        {item.query}
                      </p>
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                      <Clock className="h-3 w-3" />
                      {formatTimestamp(item.createdAt)}
                    </p>
                  </div>

                  <Link href={targetRoute} className="shrink-0">
                    <JellyButton type="button" variant="glass" size="sm">
                      <Wand2 className="h-3.5 w-3.5 text-orange-400" />
                      Re-inspect
                    </JellyButton>
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </GlassCard>

      {/* Download History */}
      <GlassCard className="p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-amber-400" />
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Download History
            </h2>
          </div>
          <span className="text-xs tabular-nums text-[var(--text-muted)]">
            {mergedDownloads.length} item{mergedDownloads.length === 1 ? "" : "s"}
          </span>
        </div>

        {mergedDownloads.length === 0 ? (
          <p className="py-4 text-center text-xs text-[var(--text-secondary)]">
            No downloads recorded yet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {mergedDownloads.map((item) => (
              <div
                key={item.key}
                data-glass=""
                className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-2xl p-4"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400">
                    {item.mediaType === "audio" ? (
                      <Music className="h-4 w-4" />
                    ) : (
                      <Film className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                      {item.title}
                    </p>
                    <p className="truncate text-xs text-[var(--text-secondary)]">
                      {item.uploader} · {item.format.toUpperCase()} · {item.quality} ·{" "}
                      <span className="capitalize">{item.status}</span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                      {formatTimestamp(item.createdAt)} ·{" "}
                      {item.source === "synced"
                        ? "Local + Cloud"
                        : item.source === "cloud"
                        ? "Cloud"
                        : "Local"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Link
                    href={`/downloader?url=${encodeURIComponent(item.sourceUrl)}`}
                  >
                    <JellyButton type="button" variant="glass" size="sm">
                      <Wand2 className="h-3.5 w-3.5 text-orange-400" />
                      Re-inspect
                    </JellyButton>
                  </Link>
                  <JellyButton
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={reloadingKey === item.key}
                    onClick={() => void handleRedownload(item)}
                  >
                    <Download className="h-3.5 w-3.5" />
                    {reloadingKey === item.key ? "Queuing..." : "Re-download"}
                  </JellyButton>
                </div>
              </div>
            ))}
          </div>
        )}
      </GlassCard>
    </div>
  );
}
