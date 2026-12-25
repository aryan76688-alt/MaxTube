"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Download,
  ExternalLink,
  Film,
  Music,
  Play,
  RefreshCw,
  RotateCcw,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  GlassCard,
  JellyButton,
  LiquidProgressPill,
  MercuryLoader,
} from "@/components/LiquidPrimitives";
import {
  cancelJob,
  deleteJob,
  getDownloadUrl,
  retryJob,
} from "@/lib/api";
import { useMaxTube } from "@/lib/store";
import type { DownloadJob, JobStatus } from "@/types/maxtube";

type FilterTab = "all" | "active" | "completed" | "failed";

function formatMb(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "0.0 MB";
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatSpeed(bps: number): string {
  if (!bps || bps <= 0) return "0.0 MB/s";
  const mbps = bps / (1024 * 1024);
  if (mbps >= 0.1) return `${mbps.toFixed(2)} MB/s`;
  return `${Math.round(bps / 1024)} KB/s`;
}

function formatEta(seconds?: number | null): string {
  if (seconds === null || seconds === undefined || seconds < 0) return "—";
  const s = Math.ceil(seconds);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${rem}s`;
}

function statusBadgeStyle(status: JobStatus): string {
  switch (status) {
    case "completed":
      return "bg-emerald-500/15 text-emerald-400 border-emerald-500/30";
    case "failed":
    case "canceled":
      return "bg-red-500/15 text-red-400 border-red-500/30";
    case "converting":
    case "extracting":
      return "bg-orange-500/20 text-orange-400 border-orange-500/40";
    default:
      return "bg-amber-500/15 text-amber-400 border-amber-500/30";
  }
}

export default function QueuePage() {
  const {
    jobs,
    activeJobsCount,
    refreshJobs,
    refreshStorage,
    setSelectedPlayerJobId,
    pushToast,
  } = useMaxTube();

  const [filter, setFilter] = useState<FilterTab>("all");
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());

  // Poll every 1s while active jobs are running
  useEffect(() => {
    if (activeJobsCount <= 0) return;
    const id = window.setInterval(() => {
      void refreshJobs();
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeJobsCount, refreshJobs]);

  const filteredJobs = useMemo(() => {
    if (filter === "active") {
      return jobs.filter(
        (j) =>
          j.status === "queued" ||
          j.status === "extracting" ||
          j.status === "converting"
      );
    }
    if (filter === "completed") {
      return jobs.filter((j) => j.status === "completed");
    }
    if (filter === "failed") {
      return jobs.filter((j) => j.status === "failed" || j.status === "canceled");
    }
    return jobs;
  }, [jobs, filter]);

  const withBusy = async (jobId: string, fn: () => Promise<void>) => {
    setBusyIds((prev) => new Set(prev).add(jobId));
    try {
      await fn();
    } finally {
      setBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(jobId);
        return next;
      });
    }
  };

  const handleCancel = (job: DownloadJob) =>
    withBusy(job.id, async () => {
      try {
        await cancelJob(job.id);
        await refreshJobs();
        pushToast({ title: "Job canceled", description: job.title, variant: "info" });
      } catch (err) {
        pushToast({
          title: "Cancel failed",
          description: err instanceof Error ? err.message : "Error canceling job.",
          variant: "error",
        });
      }
    });

  const handleRetry = (job: DownloadJob) =>
    withBusy(job.id, async () => {
      try {
        await retryJob(job.id);
        await refreshJobs();
        pushToast({ title: "Job requeued", description: job.title, variant: "success" });
      } catch (err) {
        pushToast({
          title: "Retry failed",
          description: err instanceof Error ? err.message : "Error retrying job.",
          variant: "error",
        });
      }
    });

  const handleDelete = (job: DownloadJob) =>
    withBusy(job.id, async () => {
      try {
        await deleteJob(job.id);
        await Promise.all([refreshJobs(), refreshStorage()]);
        pushToast({ title: "Removed job", description: job.title, variant: "info" });
      } catch (err) {
        pushToast({
          title: "Delete failed",
          description: err instanceof Error ? err.message : "Error deleting job.",
          variant: "error",
        });
      }
    });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1
            data-bg=""
            className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]"
          >
            Download <span className="maxtube-gradient-text">Queue</span>
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Live extraction &amp; FFmpeg transcoding pipeline ({activeJobsCount} active).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <JellyButton
            variant="glass"
            size="sm"
            onClick={() => void Promise.all([refreshJobs(), refreshStorage()])}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </JellyButton>
          <Link href="/downloader">
            <JellyButton variant="primary" size="sm">
              <Download className="h-3.5 w-3.5" />
              New Download
            </JellyButton>
          </Link>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { key: "all", label: `All (${jobs.length})` },
            { key: "active", label: `Active (${activeJobsCount})` },
            {
              key: "completed",
              label: `Completed (${jobs.filter((j) => j.status === "completed").length})`,
            },
            {
              key: "failed",
              label: `Failed / Canceled (${
                jobs.filter((j) => j.status === "failed" || j.status === "canceled")
                  .length
              })`,
            },
          ] as Array<{ key: FilterTab; label: string }>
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

      {filteredJobs.length === 0 ? (
        <GlassCard className="p-10 text-center space-y-3">
          <Activity className="mx-auto h-8 w-8 text-orange-400" />
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            No jobs in this view
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            Inspect a media URL or load a demo reel to watch live byte progress.
          </p>
          <div className="pt-1">
            <Link href="/downloader?url=maxtube%3A%2F%2Fdemo%2Fliquid-neon-reel">
              <JellyButton variant="primary" size="sm">
                Try Demo Reel
              </JellyButton>
            </Link>
          </div>
        </GlassCard>
      ) : (
        <div className="space-y-4">
          {filteredJobs.map((job) => {
            const isBusy = busyIds.has(job.id);
            const isActive =
              job.status === "queued" ||
              job.status === "extracting" ||
              job.status === "converting";
            const isIndeterminate =
              job.status === "queued" || job.status === "extracting";
            const totalBytes = job.file_size_bytes ?? job.total_bytes ?? 0;

            return (
              <GlassCard key={job.id} className="p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400">
                      {job.media_type === "audio" ? (
                        <Music className="h-5 w-5" />
                      ) : (
                        <Film className="h-5 w-5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-bold text-[var(--text-primary)]">
                        {job.title}
                      </h2>
                      <p className="truncate text-xs text-[var(--text-secondary)]">
                        {job.uploader} · {job.format.toUpperCase()} · {job.quality}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`self-start sm:self-center rounded-full border px-3 py-1 text-xs font-semibold capitalize ${statusBadgeStyle(
                      job.status
                    )}`}
                  >
                    {job.status}
                  </span>
                </div>

                {/* Progress Indicator */}
                {isIndeterminate ? (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <MercuryLoader
                      label={
                        job.status === "queued"
                          ? "Queued in media worker..."
                          : "Extracting stream metadata..."
                      }
                    />
                    <div className="text-xs tabular-nums text-[var(--text-secondary)]">
                      Speed: {formatSpeed(job.speed_bytes_per_sec)} · ETA:{" "}
                      {formatEta(job.eta_seconds)}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <LiquidProgressPill
                      progress={job.status === "completed" ? 100 : job.progress}
                      label={
                        job.status === "completed"
                          ? "Ready in Library"
                          : job.status === "converting"
                          ? "Transcoding & writing file"
                          : job.status
                      }
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums text-[var(--text-secondary)]">
                      <span>
                        {formatMb(
                          job.status === "completed"
                            ? totalBytes
                            : job.downloaded_bytes
                        )}{" "}
                        {totalBytes > 0 ? `/ ${formatMb(totalBytes)}` : ""}
                      </span>
                      <span>
                        {formatSpeed(job.speed_bytes_per_sec)} · ETA:{" "}
                        {job.status === "completed"
                          ? "0s"
                          : formatEta(job.eta_seconds)}
                      </span>
                    </div>
                  </div>
                )}

                {job.error_message && (
                  <p className="rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-400">
                    {job.error_message}
                  </p>
                )}

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                  {isActive && (
                    <JellyButton
                      type="button"
                      variant="danger"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => void handleCancel(job)}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Cancel
                    </JellyButton>
                  )}

                  {(job.status === "failed" || job.status === "canceled") && (
                    <JellyButton
                      type="button"
                      variant="primary"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => void handleRetry(job)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Retry
                    </JellyButton>
                  )}

                  {job.status === "completed" && (
                    <>
                      <Link
                        href={`/player?job=${encodeURIComponent(job.id)}`}
                        onClick={() => setSelectedPlayerJobId(job.id)}
                      >
                        <JellyButton type="button" variant="primary" size="sm">
                          <Play className="h-3.5 w-3.5" />
                          Play
                        </JellyButton>
                      </Link>
                      <a
                        href={getDownloadUrl(job.id)}
                        download={job.file_name || undefined}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <JellyButton type="button" variant="glass" size="sm">
                          <ExternalLink className="h-3.5 w-3.5 text-orange-400" />
                          Download File
                        </JellyButton>
                      </a>
                    </>
                  )}

                  <JellyButton
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isBusy}
                    onClick={() => void handleDelete(job)}
                    className="ml-auto text-[var(--text-secondary)] hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </JellyButton>
                </div>
              </GlassCard>
            );
          })}
        </div>
      )}
    </div>
  );
}
