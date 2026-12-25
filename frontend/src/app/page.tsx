"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  Film,
  FolderOpen,
  HardDrive,
  ListVideo,
  Music,
  Play,
  Search,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { useFirebase } from "@/components/FirebaseProvider";
import {
  GlassCard,
  JellyButton,
  LiquidProgressPill,
} from "@/components/LiquidPrimitives";
import { createDownloadJob, searchCatalog } from "@/lib/api";
import { useMaxTube } from "@/lib/store";
import type { SearchResponseItem } from "@/types/maxtube";

const FALLBACK_DEMOS: SearchResponseItem[] = [
  {
    id: "liquid-neon-reel",
    title: "MaxTube 4K Optical Glass Demo Reel",
    uploader: "MaxTube Studio",
    duration_seconds: 12,
    url: "maxtube://demo/liquid-neon-reel",
    category: "Demo",
    is_demo: true,
    tags: ["4K", "Demo", "Authorized"],
  },
  {
    id: "ambient-pulse-mix",
    title: "Midnight Amber — Lossless Synth Stem",
    uploader: "MaxTube Audio Lab",
    duration_seconds: 15,
    url: "maxtube://demo/ambient-pulse-mix",
    category: "Audio",
    is_demo: true,
    tags: ["Hi-Fi", "Audio", "Authorized"],
  },
  {
    id: "urban-motion-clip",
    title: "Night Drive — 60fps Motion Test Pattern",
    uploader: "MaxTube Motion",
    duration_seconds: 10,
    url: "maxtube://demo/urban-motion-clip",
    category: "Motion",
    is_demo: true,
    tags: ["60fps", "HDR", "Authorized"],
  },
];

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

export default function HomePage() {
  const router = useRouter();
  const { idToken } = useFirebase();
  const {
    jobs,
    activeJobsCount,
    storage,
    backendOnline,
    preferences,
    refreshJobs,
    refreshStorage,
    recordSearchQuery,
    pushToast,
  } = useMaxTube();

  const [pasteUrl, setPasteUrl] = useState("");
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogItems, setCatalogItems] = useState<SearchResponseItem[]>(FALLBACK_DEMOS);
  const [searching, setSearching] = useState(false);
  const [quickDownloadingUrl, setQuickDownloadingUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const results = await searchCatalog(catalogQuery);
        if (active) {
          setCatalogItems(results);
        }
      } catch {
        if (active) {
          const q = catalogQuery.trim().toLowerCase();
          setCatalogItems(
            q
              ? FALLBACK_DEMOS.filter(
                  (item) =>
                    item.title.toLowerCase().includes(q) ||
                    item.uploader.toLowerCase().includes(q) ||
                    item.category.toLowerCase().includes(q) ||
                    item.tags.some((t) => t.toLowerCase().includes(q))
                )
              : FALLBACK_DEMOS
          );
        }
      } finally {
        if (active) setSearching(false);
      }
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [catalogQuery]);

  const completedCount = useMemo(
    () => jobs.filter((j) => j.status === "completed").length,
    [jobs]
  );

  const storagePercent = useMemo(() => {
    if (!storage || storage.max_bytes <= 0) return 0;
    return Math.min(100, Math.round((storage.used_bytes / storage.max_bytes) * 100));
  }, [storage]);

  const handlePasteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = pasteUrl.trim();
    if (!target) {
      pushToast({
        title: "Enter a media URL",
        description: "Paste an http(s):// video link or try one of the authorized demo reels below.",
        variant: "info",
      });
      return;
    }

    await recordSearchQuery(target, "url");
    if (target.includes("playlist") || target.includes("list=")) {
      router.push(`/playlist?url=${encodeURIComponent(target)}`);
    } else {
      router.push(`/downloader?url=${encodeURIComponent(target)}`);
    }
  };

  const handleQuickDownload = async (item: SearchResponseItem) => {
    setQuickDownloadingUrl(item.url);
    try {
      const isAudioFocus = item.category.toLowerCase() === "audio";
      const mediaType = isAudioFocus ? "audio" : "video";
      const format = isAudioFocus
        ? preferences.defaultAudioFormat
        : preferences.defaultVideoFormat;
      const quality = isAudioFocus
        ? "audio"
        : preferences.defaultQuality === "audio"
        ? "1080p"
        : preferences.defaultQuality;

      await createDownloadJob(
        {
          url: item.url,
          media_type: mediaType,
          format,
          quality,
          title: item.title,
          uploader: item.uploader,
        },
        idToken
      );
      await Promise.all([refreshJobs(), refreshStorage()]);
      pushToast({
        title: "Added to Queue",
        description: `${item.title} (${format.toUpperCase()})`,
        variant: "success",
      });
    } catch (err) {
      pushToast({
        title: "Quick download failed",
        description: err instanceof Error ? err.message : "Could not enqueue job.",
        variant: "error",
      });
    } finally {
      setQuickDownloadingUrl(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Hidden WebGL2 [data-bg] typographic layer refracted through glass */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-14 z-0 flex justify-center overflow-hidden select-none opacity-0"
      >
        <span
          data-bg=""
          className="text-5xl sm:text-7xl font-black tracking-tighter text-orange-500/20 whitespace-nowrap"
        >
          MaxTube Media Studio
        </span>
      </div>

      {/* Hero + Prominent URL Paste Bar */}
      <GlassCard className="p-6 md:p-8 relative overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 rounded-full bg-orange-500/15 px-3 py-1 text-xs font-semibold text-orange-400">
            <Sparkles className="h-3.5 w-3.5" />
            MaxTube Media Studio · 4K &amp; Hi-Fi Audio
          </div>
          <span className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
            <span
              className={`h-2 w-2 rounded-full ${
                backendOnline ? "bg-emerald-400" : "bg-amber-500"
              }`}
            />
            {backendOnline ? "Media Engine Ready" : "Connecting Engine"}
          </span>
        </div>

        <h1
          data-bg=""
          className="mt-4 text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight text-[var(--text-primary)]"
        >
          MaxTube{" "}
          <span className="maxtube-gradient-text">Media Studio</span>
        </h1>
        <p className="mt-2 max-w-2xl text-sm sm:text-base text-[var(--text-secondary)]">
          Paste any authorized video or playlist URL to inspect real streams up to 4K,
          convert to MP4, WebM, MP3, M4A, or Opus, and stream directly in your studio player.
        </p>

        <form
          onSubmit={(e) => void handlePasteSubmit(e)}
          className="mt-6 flex flex-col sm:flex-row gap-3"
        >
          <div
            data-glass=""
            className="flex flex-1 items-center gap-3 rounded-2xl px-4 py-3 focus-within:border-orange-500/60"
          >
            <Download className="h-4 w-4 shrink-0 text-orange-400" />
            <input
              type="text"
              value={pasteUrl}
              onChange={(e) => setPasteUrl(e.target.value)}
              placeholder="Paste video or playlist URL (e.g. maxtube://demo/liquid-neon-reel)..."
              aria-label="Paste media URL"
              className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
          </div>
          <JellyButton type="submit" variant="primary" size="lg" className="shrink-0">
            <Zap className="h-4 w-4" />
            Inspect URL
            <ArrowRight className="h-4 w-4" />
          </JellyButton>
        </form>

        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[var(--text-muted)]">Quick presets:</span>
          {FALLBACK_DEMOS.map((demo) => (
            <button
              key={demo.id}
              type="button"
              data-glass=""
              onClick={() => setPasteUrl(demo.url)}
              className="rounded-full px-3 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-orange-400 cursor-pointer"
            >
              {demo.url}
            </button>
          ))}
          <Link
            href="/playlist?url=maxtube%3A%2F%2Fplaylist%2Fdemo"
            className="rounded-full px-3 py-1 text-xs font-medium text-orange-400 hover:underline"
          >
            Demo Playlist →
          </Link>
        </div>
      </GlassCard>

      {/* Live Active Jobs & Storage Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <GlassCard className="p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <Activity className="h-4 w-4 text-orange-400" />
              Active Queue
            </span>
            <Link href="/queue" className="text-xs font-medium text-orange-400 hover:underline">
              Manage →
            </Link>
          </div>
          <div className="flex items-baseline justify-between">
            <span
              data-bg=""
              className="text-4xl font-black tabular-nums text-[var(--text-primary)]"
            >
              {activeJobsCount}
            </span>
            <span className="text-xs text-[var(--text-secondary)]">
              {jobs.length} total job{jobs.length === 1 ? "" : "s"}
            </span>
          </div>
          <LiquidProgressPill
            progress={activeJobsCount > 0 ? 65 : backendOnline ? 100 : 20}
            label={
              activeJobsCount > 0
                ? `${activeJobsCount} job${activeJobsCount === 1 ? "" : "s"} processing`
                : backendOnline
                ? "Engine idle & ready"
                : "Awaiting backend"
            }
          />
        </GlassCard>

        <GlassCard className="p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <HardDrive className="h-4 w-4 text-amber-400" />
              Studio Storage
            </span>
            <Link href="/settings" className="text-xs font-medium text-orange-400 hover:underline">
              Settings →
            </Link>
          </div>
          <div className="flex items-baseline justify-between">
            <span
              data-bg=""
              className="text-3xl font-black tabular-nums text-[var(--text-primary)]"
            >
              {storage ? formatBytes(storage.used_bytes) : "0.0 MB"}
            </span>
            <span className="text-xs text-[var(--text-secondary)] tabular-nums">
              of {storage ? formatBytes(storage.max_bytes) : "450.0 MB"}
            </span>
          </div>
          <LiquidProgressPill
            progress={storagePercent}
            label={`${storage?.file_count ?? 0} file${storage?.file_count === 1 ? "" : "s"} cached`}
          />
        </GlassCard>

        <GlassCard className="p-5 flex flex-col justify-between gap-4 sm:col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <FolderOpen className="h-4 w-4 text-emerald-400" />
              Media Library
            </span>
            <Link href="/library" className="text-xs font-medium text-orange-400 hover:underline">
              Open Library →
            </Link>
          </div>
          <div className="flex items-baseline justify-between">
            <span
              data-bg=""
              className="text-4xl font-black tabular-nums text-[var(--text-primary)]"
            >
              {completedCount}
            </span>
            <span className="text-xs text-[var(--text-secondary)]">
              Ready for playback
            </span>
          </div>
          <div className="flex gap-2">
            <Link href="/player" className="flex-1">
              <JellyButton variant="glass" size="sm" className="w-full">
                <Play className="h-3.5 w-3.5 text-orange-400" />
                Open Player
              </JellyButton>
            </Link>
            <Link href="/playlist" className="flex-1">
              <JellyButton variant="glass" size="sm" className="w-full">
                <ListVideo className="h-3.5 w-3.5 text-amber-400" />
                Playlist
              </JellyButton>
            </Link>
          </div>
        </GlassCard>
      </div>

      {/* Quick Search Filter + Authorized Demo Showcase */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
              Authorized Demo Showcase
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Filter built-in FFmpeg synthesis reels to test 4K video, Hi-Fi audio, and HTTP Range playback.
            </p>
          </div>
          <div
            data-glass=""
            className="flex items-center gap-2 rounded-full px-3.5 py-2 sm:w-72"
          >
            <Search className="h-4 w-4 text-orange-400 shrink-0" />
            <input
              type="search"
              value={catalogQuery}
              onChange={(e) => setCatalogQuery(e.target.value)}
              placeholder="Filter demo catalog..."
              aria-label="Filter demo catalog"
              className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
            {searching && (
              <span className="text-[10px] text-orange-400">...</span>
            )}
          </div>
        </div>

        {catalogItems.length === 0 ? (
          <GlassCard className="p-8 text-center">
            <p className="text-sm font-medium text-[var(--text-secondary)]">
              No catalog entries match &ldquo;{catalogQuery}&rdquo;.
            </p>
            <JellyButton
              variant="glass"
              size="sm"
              className="mt-3"
              onClick={() => setCatalogQuery("")}
            >
              Reset Filter
            </JellyButton>
          </GlassCard>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {catalogItems.map((item) => {
              const isAudio = item.category.toLowerCase() === "audio";
              const isBusy = quickDownloadingUrl === item.url;
              return (
                <GlassCard
                  key={item.id}
                  className="p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-500/15 px-2.5 py-1 text-[11px] font-semibold text-orange-400">
                        {isAudio ? (
                          <Music className="h-3 w-3" />
                        ) : (
                          <Film className="h-3 w-3" />
                        )}
                        {item.category}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs tabular-nums text-[var(--text-muted)]">
                        <Clock className="h-3 w-3" />
                        {formatDuration(item.duration_seconds)}
                      </span>
                    </div>

                    <h3 className="mt-3 text-base font-bold leading-snug text-[var(--text-primary)]">
                      {item.title}
                    </h3>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      {item.uploader}
                    </p>
                    <p className="mt-2 truncate font-mono text-[11px] text-[var(--text-muted)]">
                      {item.url}
                    </p>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {item.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md border border-white/10 px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                    <Link
                      href={`/downloader?url=${encodeURIComponent(item.url)}`}
                      className="flex-1"
                    >
                      <JellyButton variant="glass" size="sm" className="w-full">
                        Inspect
                      </JellyButton>
                    </Link>
                    <JellyButton
                      variant="primary"
                      size="sm"
                      className="flex-1"
                      disabled={isBusy}
                      onClick={() => void handleQuickDownload(item)}
                    >
                      <Download className="h-3.5 w-3.5" />
                      {isBusy ? "Queuing..." : "Quick Get"}
                    </JellyButton>
                  </div>
                </GlassCard>
              );
            })}
          </div>
        )}
      </section>

      {/* Responsible Use & DRM Compliance Notice */}
      <GlassCard className="p-5 border-orange-500/25">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Authorized Media &amp; Terms Compliance
              </h3>
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            </div>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              MaxTube is designed for personal, Creative Commons, public-domain, and
              explicitly authorized media workflows. Streams protected by DRM, private
              login walls, or platform access controls are automatically rejected in
              accordance with copyright law and website terms of service.
            </p>
          </div>
        </div>
      </GlassCard>
    </div>
  );
}
