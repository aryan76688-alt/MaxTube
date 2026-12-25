"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Cloud,
  CloudOff,
  Download,
  Film,
  FolderOpen,
  Music,
  Play,
  Search,
  Trash2,
} from "lucide-react";
import { useFirebase } from "@/components/FirebaseProvider";
import { GlassCard, JellyButton } from "@/components/LiquidPrimitives";
import { deleteJob, getDownloadUrl } from "@/lib/api";
import { useMaxTube } from "@/lib/store";
import type { DownloadJob } from "@/types/maxtube";

type LibraryFilter = "all" | "video" | "audio";

function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "—";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function LibraryPage() {
  const { user, cloudDownloads } = useFirebase();
  const {
    jobs,
    refreshJobs,
    refreshStorage,
    setSelectedPlayerJobId,
    pushToast,
  } = useMaxTube();

  const [filter, setFilter] = useState<LibraryFilter>("all");
  const [search, setSearch] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const completedJobs = useMemo(
    () => jobs.filter((j) => j.status === "completed"),
    [jobs]
  );

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return completedJobs.filter((job) => {
      if (filter !== "all" && job.media_type !== filter) return false;
      if (!q) return true;
      return (
        job.title.toLowerCase().includes(q) ||
        job.uploader.toLowerCase().includes(q) ||
        job.format.toLowerCase().includes(q)
      );
    });
  }, [completedJobs, filter, search]);

  const handleDelete = async (job: DownloadJob) => {
    setDeletingId(job.id);
    try {
      await deleteJob(job.id);
      await Promise.all([refreshJobs(), refreshStorage()]);
      pushToast({
        title: "Deleted from Library",
        description: job.title,
        variant: "info",
      });
    } catch (err) {
      pushToast({
        title: "Delete failed",
        description: err instanceof Error ? err.message : "Could not delete media file.",
        variant: "error",
      });
    } finally {
      setDeletingId(null);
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
            Media <span className="maxtube-gradient-text">Library</span>
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Stream extracted videos &amp; audio in Studio Player or save directly to your device.
          </p>
        </div>

        <div
          data-glass=""
          className="inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium"
        >
          {user ? (
            <>
              <Cloud className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-[var(--text-primary)]">
                Cloud Sync Active ({cloudDownloads.length} record
                {cloudDownloads.length === 1 ? "" : "s"})
              </span>
            </>
          ) : (
            <>
              <CloudOff className="h-3.5 w-3.5 text-amber-400" />
              <span className="text-[var(--text-secondary)]">
                Local Library Mode
              </span>
            </>
          )}
        </div>
      </div>

      {/* Filter Tabs + Search Box */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: "all", label: `All (${completedJobs.length})` },
              {
                key: "video",
                label: `Video (${
                  completedJobs.filter((j) => j.media_type === "video").length
                })`,
              },
              {
                key: "audio",
                label: `Audio (${
                  completedJobs.filter((j) => j.media_type === "audio").length
                })`,
              },
            ] as Array<{ key: LibraryFilter; label: string }>
          ).map((tab) => (
            <JellyButton
              key={tab.key}
              type="button"
              variant={filter === tab.key ? "primary" : "glass"}
              size="sm"
              onClick={() => setFilter(tab.key)}
            >
              {tab.label}
            </JellyButton>
          ))}
        </div>

        <div
          data-glass=""
          className="flex items-center gap-2 rounded-full px-3.5 py-2 sm:w-72"
        >
          <Search className="h-4 w-4 text-orange-400 shrink-0" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search library..."
            aria-label="Search library"
            className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
        </div>
      </div>

      {/* Library Grid */}
      {filteredJobs.length === 0 ? (
        <GlassCard className="p-10 text-center space-y-3">
          <FolderOpen className="mx-auto h-9 w-9 text-orange-400" />
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            {completedJobs.length === 0
              ? "Your library is currently empty"
              : "No media matches your filter"}
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            Completed downloads from the Downloader or Playlist Batcher appear here ready for playback.
          </p>
          <div className="pt-1 flex justify-center gap-2">
            <Link href="/downloader?url=maxtube%3A%2F%2Fdemo%2Fliquid-neon-reel">
              <JellyButton variant="primary" size="sm">
                Download Demo Reel
              </JellyButton>
            </Link>
            <Link href="/queue">
              <JellyButton variant="glass" size="sm">
                Check Queue
              </JellyButton>
            </Link>
          </div>
        </GlassCard>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredJobs.map((job) => (
            <GlassCard
              key={job.id}
              className="p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full maxtube-gradient-bg px-2.5 py-0.5 text-[11px] font-bold uppercase text-white">
                    {job.media_type === "audio" ? (
                      <Music className="h-3 w-3" />
                    ) : (
                      <Film className="h-3 w-3" />
                    )}
                    {job.format.toUpperCase()}
                  </span>
                  <span className="text-xs font-medium tabular-nums text-[var(--text-secondary)]">
                    {job.quality} · {formatDuration(job.duration_seconds)}
                  </span>
                </div>

                <h2 className="mt-3 line-clamp-2 text-base font-bold text-[var(--text-primary)]">
                  {job.title}
                </h2>
                <p className="mt-1 truncate text-xs text-[var(--text-secondary)]">
                  {job.uploader}
                </p>

                <div className="mt-3 flex items-center justify-between text-xs tabular-nums text-[var(--text-muted)]">
                  <span>Size: {formatBytes(job.file_size_bytes ?? job.total_bytes)}</span>
                  <span className="truncate max-w-[140px]">
                    {job.file_name || `${job.id}.${job.format}`}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-white/10">
                <Link
                  href={`/player?job=${encodeURIComponent(job.id)}`}
                  onClick={() => setSelectedPlayerJobId(job.id)}
                  className="flex-1"
                >
                  <JellyButton variant="primary" size="sm" className="w-full">
                    <Play className="h-3.5 w-3.5" />
                    Play in Studio
                  </JellyButton>
                </Link>

                <a
                  href={getDownloadUrl(job.id)}
                  download={job.file_name || undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Download ${job.title}`}
                >
                  <JellyButton type="button" variant="glass" size="sm">
                    <Download className="h-3.5 w-3.5 text-orange-400" />
                  </JellyButton>
                </a>

                <JellyButton
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={deletingId === job.id}
                  onClick={() => void handleDelete(job)}
                  aria-label={`Delete ${job.title}`}
                  className="text-[var(--text-secondary)] hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </JellyButton>
              </div>
            </GlassCard>
          ))}
        </div>
      )}
    </div>
  );
}
