"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Cpu,
  ExternalLink,
  HardDrive,
  LogIn,
  LogOut,
  Moon,
  RefreshCw,
  Server,
  Sun,
  Trash2,
} from "lucide-react";
import { useFirebase } from "@/components/FirebaseProvider";
import {
  GlassCard,
  JellyButton,
  LiquidProgressPill,
  StretchingSwitch,
} from "@/components/LiquidPrimitives";
import {
  cleanupStorage,
  DEFAULT_API_BASE_URL,
  fetchHealth,
  getApiBaseUrl,
  setApiBaseUrl,
} from "@/lib/api";
import { useMaxTube } from "@/lib/store";
import type { DefaultQualityOption } from "@/types/maxtube";

const QUALITY_OPTIONS: DefaultQualityOption[] = [
  "2160p",
  "1440p",
  "1080p",
  "720p",
  "480p",
  "360p",
];

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0.0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

export default function SettingsPage() {
  const {
    user,
    loading: authLoading,
    authError,
    needsBrowserFallback,
    standaloneUrl,
    signInWithGoogle,
    signOutUser,
  } = useFirebase();

  const {
    theme,
    setTheme,
    preferences,
    updatePreferences,
    storage,
    health,
    backendOnline,
    refreshHealth,
    refreshJobs,
    refreshStorage,
    pushToast,
  } = useMaxTube();

  const [apiUrlInput, setApiUrlInput] = useState(DEFAULT_API_BASE_URL);
  const [testingApi, setTestingApi] = useState(false);
  const [cleaning, setCleaning] = useState(false);

  useEffect(() => {
    setApiUrlInput(getApiBaseUrl());
  }, []);

  const storagePercent = useMemo(() => {
    if (!storage || storage.max_bytes <= 0) return 0;
    return Math.min(100, Math.round((storage.used_bytes / storage.max_bytes) * 100));
  }, [storage]);

  const handleSaveAndTestApi = async (e: React.FormEvent) => {
    e.preventDefault();
    const saved = setApiBaseUrl(apiUrlInput);
    setApiUrlInput(saved);
    setTestingApi(true);
    try {
      const h = await fetchHealth();
      await Promise.all([refreshHealth(), refreshJobs(), refreshStorage()]);
      pushToast({
        title: "Backend Connected",
        description: `yt-dlp ${h.yt_dlp_version} · FFmpeg ${
          h.ffmpeg_available ? "ready" : "missing"
        }`,
        variant: "success",
      });
    } catch (err) {
      await refreshHealth();
      pushToast({
        title: "Connection failed",
        description:
          err instanceof Error ? err.message : `Could not reach ${saved}`,
        variant: "error",
      });
    } finally {
      setTestingApi(false);
    }
  };

  const handleResetApi = async () => {
    const saved = setApiBaseUrl(DEFAULT_API_BASE_URL);
    setApiUrlInput(saved);
    await Promise.all([refreshHealth(), refreshJobs(), refreshStorage()]);
    pushToast({
      title: "API URL Reset",
      description: saved,
      variant: "info",
    });
  };

  const handleCleanupStorage = async () => {
    setCleaning(true);
    try {
      await cleanupStorage();
      await Promise.all([refreshStorage(), refreshJobs()]);
      pushToast({
        title: "Storage Cleaned",
        description: "Temporary and completed media files were cleared.",
        variant: "success",
      });
    } catch (err) {
      pushToast({
        title: "Cleanup failed",
        description: err instanceof Error ? err.message : "Could not clean storage.",
        variant: "error",
      });
    } finally {
      setCleaning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1
          data-bg=""
          className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]"
        >
          Studio <span className="maxtube-gradient-text">Settings</span>
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Customize theme, default formats, backend engine endpoint, storage, and cloud sync.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Theme Card (first StretchingSwitch on page for theme toggle) */}
        <GlassCard className="p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400">
              {theme === "light" ? (
                <Sun className="h-5 w-5" />
              ) : (
                <Moon className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Appearance Mode
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {theme === "light"
                  ? "Warm Cream Daylight (#F4EFE6)"
                  : "Obsidian Dark Studio (#131316)"}
              </p>
            </div>
          </div>

          <StretchingSwitch
            checked={theme === "light"}
            onChange={(checked) => setTheme(checked ? "light" : "dark")}
            label="Toggle light mode"
          />
        </GlassCard>

        {/* Google Account Card */}
        <GlassCard className="p-5 flex flex-wrap items-center justify-between gap-4">
          {user ? (
            <>
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full maxtube-gradient-bg text-sm font-bold text-white">
                  {(user.displayName || user.email || "M")[0]?.toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                    {user.displayName || "MaxTube Account"}
                  </p>
                  <p className="truncate text-xs text-[var(--text-secondary)]">
                    {user.email}
                  </p>
                </div>
              </div>
              <JellyButton
                type="button"
                variant="danger"
                size="sm"
                onClick={() => void signOutUser()}
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </JellyButton>
            </>
          ) : (
            <>
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  Google Cloud Sync
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  {authError || "Sync preferences, searches, and download history."}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <JellyButton
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={authLoading}
                  onClick={() => void signInWithGoogle()}
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Sign In
                </JellyButton>
                {needsBrowserFallback && standaloneUrl && (
                  <a
                    href={standaloneUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <JellyButton type="button" variant="glass" size="sm">
                      <ExternalLink className="h-3.5 w-3.5" />
                    </JellyButton>
                  </a>
                )}
              </div>
            </>
          )}
        </GlassCard>

        {/* Default Format & Quality Preferences */}
        <GlassCard className="p-5 space-y-4">
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            Default Extraction Preferences
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Default Video Format
              </p>
              <div className="flex gap-2">
                {(["mp4", "webm"] as const).map((fmt) => (
                  <JellyButton
                    key={fmt}
                    type="button"
                    variant={
                      preferences.defaultVideoFormat === fmt ? "primary" : "glass"
                    }
                    size="sm"
                    onClick={() =>
                      void updatePreferences({ defaultVideoFormat: fmt })
                    }
                  >
                    {fmt.toUpperCase()}
                  </JellyButton>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Default Audio Format
              </p>
              <div className="flex flex-wrap gap-2">
                {(["mp3", "m4a", "opus"] as const).map((fmt) => (
                  <JellyButton
                    key={fmt}
                    type="button"
                    variant={
                      preferences.defaultAudioFormat === fmt ? "primary" : "glass"
                    }
                    size="sm"
                    onClick={() =>
                      void updatePreferences({ defaultAudioFormat: fmt })
                    }
                  >
                    {fmt.toUpperCase()}
                  </JellyButton>
                ))}
              </div>
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Default Video Quality
            </p>
            <div className="flex flex-wrap gap-2">
              {QUALITY_OPTIONS.map((q) => (
                <JellyButton
                  key={q}
                  type="button"
                  variant={preferences.defaultQuality === q ? "primary" : "glass"}
                  size="sm"
                  onClick={() => void updatePreferences({ defaultQuality: q })}
                >
                  {q}
                </JellyButton>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-white/10">
            <div>
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Auto-Convert Audio Streams
              </p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Prefer FFmpeg audio transcoding to your default audio codec
              </p>
            </div>
            <StretchingSwitch
              checked={preferences.autoConvertAudio}
              onChange={(checked) =>
                void updatePreferences({ autoConvertAudio: checked })
              }
              label="Auto convert audio"
            />
          </div>
        </GlassCard>

        {/* Storage Management */}
        <GlassCard className="p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HardDrive className="h-4 w-4 text-orange-400" />
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Media Storage Quota
                </h2>
              </div>
              <span className="text-xs tabular-nums text-[var(--text-secondary)]">
                {storage ? formatBytes(storage.used_bytes) : "0.0 MB"} /{" "}
                {storage ? formatBytes(storage.max_bytes) : "450.0 MB"}
              </span>
            </div>

            <LiquidProgressPill
              progress={storagePercent}
              label={`${storage?.file_count ?? 0} file${
                storage?.file_count === 1 ? "" : "s"
              } stored`}
            />

            <div className="grid grid-cols-3 gap-2 text-center">
              <div data-glass="" className="rounded-xl p-2.5">
                <p className="text-[10px] uppercase text-[var(--text-muted)]">
                  Files
                </p>
                <p className="text-base font-bold tabular-nums">
                  {storage?.file_count ?? 0}
                </p>
              </div>
              <div data-glass="" className="rounded-xl p-2.5">
                <p className="text-[10px] uppercase text-[var(--text-muted)]">
                  Completed
                </p>
                <p className="text-base font-bold tabular-nums">
                  {storage?.completed_jobs ?? 0}
                </p>
              </div>
              <div data-glass="" className="rounded-xl p-2.5">
                <p className="text-[10px] uppercase text-[var(--text-muted)]">
                  Active
                </p>
                <p className="text-base font-bold tabular-nums">
                  {storage?.active_jobs ?? 0}
                </p>
              </div>
            </div>
          </div>

          <JellyButton
            type="button"
            variant="danger"
            size="md"
            disabled={cleaning}
            onClick={() => void handleCleanupStorage()}
          >
            <Trash2 className="h-4 w-4" />
            {cleaning ? "Cleaning..." : "Cleanup Media Files"}
          </JellyButton>
        </GlassCard>

        {/* Backend API Override */}
        <GlassCard className="p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Server className="h-4 w-4 text-orange-400" />
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Backend Engine Endpoint
            </h2>
          </div>

          <form
            onSubmit={(e) => void handleSaveAndTestApi(e)}
            className="space-y-3"
          >
            <div
              data-glass=""
              className="flex items-center rounded-2xl px-3.5 py-2.5"
            >
              <input
                type="url"
                value={apiUrlInput}
                onChange={(e) => setApiUrlInput(e.target.value)}
                placeholder="http://localhost:8080"
                aria-label="Backend API URL"
                className="w-full bg-transparent font-mono text-xs text-[var(--text-primary)] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <JellyButton
                type="submit"
                variant="primary"
                size="sm"
                disabled={testingApi}
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${testingApi ? "animate-spin" : ""}`}
                />
                {testingApi ? "Testing..." : "Save & Test Connection"}
              </JellyButton>
              <JellyButton
                type="button"
                variant="glass"
                size="sm"
                onClick={() => void handleResetApi()}
              >
                Reset Default
              </JellyButton>
            </div>
          </form>
        </GlassCard>

        {/* System Diagnostics */}
        <GlassCard className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-amber-400" />
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Engine Diagnostics
              </h2>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                backendOnline ? "text-emerald-400" : "text-amber-400"
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {backendOnline ? "Online" : "Offline"}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div data-glass="" className="rounded-xl p-3">
              <p className="text-[10px] uppercase text-[var(--text-muted)]">
                yt-dlp Version
              </p>
              <p className="mt-1 font-mono font-semibold text-[var(--text-primary)]">
                {health?.yt_dlp_version || "—"}
              </p>
            </div>
            <div data-glass="" className="rounded-xl p-3">
              <p className="text-[10px] uppercase text-[var(--text-muted)]">
                FFmpeg Status
              </p>
              <p className="mt-1 font-semibold text-[var(--text-primary)]">
                {health
                  ? health.ffmpeg_available
                    ? "Available"
                    : "Unavailable"
                  : "—"}
              </p>
            </div>
            <div data-glass="" className="rounded-xl p-3">
              <p className="text-[10px] uppercase text-[var(--text-muted)]">
                Queue Backend
              </p>
              <p className="mt-1 font-mono font-semibold text-[var(--text-primary)]">
                {health?.queue_backend || "—"}
              </p>
            </div>
            <div data-glass="" className="rounded-xl p-3">
              <p className="text-[10px] uppercase text-[var(--text-muted)]">
                Storage Backend
              </p>
              <p className="mt-1 font-mono font-semibold text-[var(--text-primary)]">
                {health?.storage_backend || "—"}
              </p>
            </div>
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
