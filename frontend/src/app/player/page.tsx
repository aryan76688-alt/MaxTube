"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Download,
  Film,
  Music,
  Pause,
  PictureInPicture2,
  Play,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  GlassCard,
  JellyButton,
  MagnifyingSlider,
  MercuryLoader,
} from "@/components/LiquidPrimitives";
import { getDownloadUrl, getStreamUrl } from "@/lib/api";
import { useMaxTube } from "@/lib/store";
import type { DownloadJob } from "@/types/maxtube";

const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function PlayerInner() {
  const searchParams = useSearchParams();
  const queryJobId = searchParams.get("job");

  const { jobs, selectedPlayerJobId, setSelectedPlayerJobId, pushToast } =
    useMaxTube();

  const completedJobs = useMemo(
    () => jobs.filter((j) => j.status === "completed"),
    [jobs]
  );

  const activeJob = useMemo<DownloadJob | undefined>(() => {
    const targetId = queryJobId || selectedPlayerJobId;
    if (targetId) {
      const found = completedJobs.find((j) => j.id === targetId);
      if (found) return found;
    }
    return completedJobs[0];
  }, [completedJobs, queryJobId, selectedPlayerJobId]);

  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const connectedElRef = useRef<HTMLMediaElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(85);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [mediaError, setMediaError] = useState<string | null>(null);

  useEffect(() => {
    if (queryJobId) {
      setSelectedPlayerJobId(queryJobId);
    }
  }, [queryJobId, setSelectedPlayerJobId]);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(activeJob?.duration_seconds || 0);
    setMediaError(null);
  }, [activeJob?.id, activeJob?.duration_seconds]);

  const setupWebAudio = useCallback(() => {
    const el = mediaRef.current;
    if (!el || typeof window === "undefined") return;

    try {
      if (!audioCtxRef.current) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return;
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") {
        void ctx.resume();
      }
      if (connectedElRef.current !== el) {
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.82;
        const source = ctx.createMediaElementSource(el);
        source.connect(analyser);
        analyser.connect(ctx.destination);
        analyserRef.current = analyser;
        connectedElRef.current = el;
      }
    } catch {
      // Fallback spectrum visualizer still renders smoothly if Web Audio attach fails
    }
  }, []);

  // Web Audio API frequency spectrum visualizer tinted with Snaptube brand orange (#FF6B00 -> #FFB000)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx2d = canvas.getContext("2d");
    if (!ctx2d) return;

    let rafId = 0;
    const bars = 42;
    const dataArray = new Uint8Array(64);

    const draw = (now: number) => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(200, Math.floor(rect.width * dpr));
      const h = Math.max(72, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      ctx2d.clearRect(0, 0, w, h);

      let hasSignal = false;
      const analyser = analyserRef.current;
      if (analyser && isPlaying) {
        analyser.getByteFrequencyData(dataArray);
        for (let i = 0; i < dataArray.length; i++) {
          if ((dataArray[i] ?? 0) > 2) {
            hasSignal = true;
            break;
          }
        }
      }

      const grad = ctx2d.createLinearGradient(0, h, 0, 0);
      grad.addColorStop(0, "#FF6B00");
      grad.addColorStop(0.55, "#FF8A00");
      grad.addColorStop(1, "#FFB000");
      ctx2d.fillStyle = grad;

      const gap = Math.max(2, Math.floor(w * 0.008));
      const barWidth = Math.max(3, (w - gap * (bars - 1)) / bars);
      const t = now * 0.003;

      for (let i = 0; i < bars; i++) {
        let amplitude = 0.08 + 0.04 * Math.sin(t + i * 0.35);
        if (hasSignal) {
          const bin = Math.min(
            dataArray.length - 1,
            Math.floor((i / bars) * (dataArray.length * 0.75))
          );
          amplitude = Math.max(0.08, (dataArray[bin] ?? 0) / 255);
        } else if (isPlaying) {
          amplitude =
            0.22 +
            0.48 *
              Math.abs(
                Math.sin(t * 1.4 + i * 0.42) * Math.cos(t * 0.7 - i * 0.18)
              );
        }

        const barH = Math.max(4 * dpr, amplitude * (h - 8 * dpr));
        const x = i * (barWidth + gap);
        const y = h - barH;
        const radius = Math.min(barWidth * 0.5, 4 * dpr);

        ctx2d.beginPath();
        ctx2d.roundRect(x, y, barWidth, barH, radius);
        ctx2d.fill();
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying]);

  useEffect(() => {
    const el = mediaRef.current;
    if (!el) return;
    el.volume = muted ? 0 : volume / 100;
    el.muted = muted;
  }, [volume, muted, activeJob?.id]);

  useEffect(() => {
    const el = mediaRef.current;
    if (!el) return;
    el.playbackRate = speed;
  }, [speed, activeJob?.id]);

  const togglePlay = async () => {
    const el = mediaRef.current;
    if (!el) return;
    if (el.paused) {
      setupWebAudio();
      try {
        await el.play();
        setIsPlaying(true);
      } catch (err) {
        setMediaError(
          err instanceof Error ? err.message : "Playback blocked by browser."
        );
      }
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const handleSeek = (nextSec: number) => {
    const el = mediaRef.current;
    if (!el) return;
    el.currentTime = nextSec;
    setCurrentTime(nextSec);
  };

  const handlePip = async () => {
    const el = mediaRef.current;
    if (!(el instanceof HTMLVideoElement)) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled) {
        await el.requestPictureInPicture();
      }
    } catch (err) {
      pushToast({
        title: "Picture-in-Picture unavailable",
        description: err instanceof Error ? err.message : "Not supported for this stream.",
        variant: "info",
      });
    }
  };

  const streamUrl = activeJob ? getStreamUrl(activeJob.id) : "";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1
            data-bg=""
            className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]"
          >
            Studio <span className="maxtube-gradient-text">Player</span>
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            HTTP Range streaming with real-time Web Audio spectrum visualization.
          </p>
        </div>
        <Link href="/library">
          <JellyButton variant="glass" size="sm">
            Browse Library
          </JellyButton>
        </Link>
      </div>

      {!activeJob ? (
        <GlassCard className="p-10 text-center space-y-3">
          <Play className="mx-auto h-10 w-10 text-orange-400" />
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            No completed media ready to play
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Download a video or audio track first to stream it inside MaxTube Studio Player.
          </p>
          <div className="pt-1">
            <Link href="/downloader?url=maxtube%3A%2F%2Fdemo%2Fambient-pulse-mix">
              <JellyButton variant="primary" size="sm">
                Inspect Demo Audio
              </JellyButton>
            </Link>
          </div>
        </GlassCard>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Main Stage + Transport Controls */}
          <div className="lg:col-span-2 space-y-4">
            <GlassCard className="p-4 sm:p-5 space-y-4">
              {activeJob.media_type === "video" ? (
                <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black border border-white/10">
                  <video
                    key={activeJob.id}
                    ref={(el) => {
                      mediaRef.current = el;
                    }}
                    src={streamUrl}
                    crossOrigin="anonymous"
                    playsInline
                    preload="metadata"
                    onClick={() => void togglePlay()}
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onEnded={() => setIsPlaying(false)}
                    onLoadedMetadata={(e) => {
                      const d = e.currentTarget.duration;
                      if (Number.isFinite(d) && d > 0) setDuration(d);
                    }}
                    onTimeUpdate={(e) =>
                      setCurrentTime(e.currentTarget.currentTime)
                    }
                    onError={() =>
                      setMediaError("Failed to stream video file from backend.")
                    }
                    className="h-full w-full object-contain cursor-pointer"
                  />
                </div>
              ) : (
                <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-orange-500/20 via-amber-500/10 to-zinc-950 p-6 space-y-4">
                  <div className="flex items-center gap-4">
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl maxtube-gradient-bg text-white shadow-lg shadow-orange-500/30">
                      <Music className="h-8 w-8" />
                    </div>
                    <div className="min-w-0">
                      <span className="rounded-full bg-orange-500/20 px-2.5 py-0.5 text-[11px] font-bold uppercase text-orange-400">
                        {activeJob.format} Hi-Fi Audio
                      </span>
                      <h2 className="mt-1 truncate text-lg font-bold text-[var(--text-primary)]">
                        {activeJob.title}
                      </h2>
                      <p className="truncate text-xs text-[var(--text-secondary)]">
                        {activeJob.uploader}
                      </p>
                    </div>
                  </div>
                  <audio
                    key={activeJob.id}
                    ref={(el) => {
                      mediaRef.current = el;
                    }}
                    src={streamUrl}
                    crossOrigin="anonymous"
                    preload="metadata"
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onEnded={() => setIsPlaying(false)}
                    onLoadedMetadata={(e) => {
                      const d = e.currentTarget.duration;
                      if (Number.isFinite(d) && d > 0) setDuration(d);
                    }}
                    onTimeUpdate={(e) =>
                      setCurrentTime(e.currentTarget.currentTime)
                    }
                    onError={() =>
                      setMediaError("Failed to stream audio file from backend.")
                    }
                  />
                </div>
              )}

              {/* Web Audio Spectrum Canvas */}
              <div
                data-glass=""
                className="rounded-2xl p-3 overflow-hidden"
              >
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-[var(--text-muted)]">
                  <span>Live Audio Spectrum</span>
                  <span className="uppercase text-orange-400">
                    {activeJob.format} · {activeJob.quality}
                  </span>
                </div>
                <canvas
                  ref={canvasRef}
                  className="h-20 w-full block rounded-xl"
                />
              </div>

              {mediaError && (
                <p className="rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-400">
                  {mediaError}
                </p>
              )}

              {/* Scrub Bar */}
              <MagnifyingSlider
                value={currentTime}
                min={0}
                max={Math.max(1, duration)}
                step={0.1}
                onChange={handleSeek}
                label={activeJob.title}
                formatValue={(val) =>
                  `${formatTime(val)} / ${formatTime(duration)}`
                }
              />

              {/* Transport Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2">
                  <JellyButton
                    type="button"
                    variant="primary"
                    size="md"
                    onClick={() => void togglePlay()}
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="h-4 w-4" />
                        Pause
                      </>
                    ) : (
                      <>
                        <Play className="h-4 w-4" />
                        Play
                      </>
                    )}
                  </JellyButton>

                  <JellyButton
                    type="button"
                    variant="glass"
                    size="sm"
                    onClick={() => setMuted((m) => !m)}
                    aria-label={muted ? "Unmute" : "Mute"}
                  >
                    {muted ? (
                      <VolumeX className="h-4 w-4 text-red-400" />
                    ) : (
                      <Volume2 className="h-4 w-4 text-orange-400" />
                    )}
                  </JellyButton>

                  <div className="w-28 hidden sm:block">
                    <MagnifyingSlider
                      value={muted ? 0 : volume}
                      min={0}
                      max={100}
                      step={1}
                      onChange={(v) => {
                        setMuted(v === 0);
                        setVolume(v);
                      }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {PLAYBACK_SPEEDS.map((rate) => (
                    <JellyButton
                      key={rate}
                      type="button"
                      variant={speed === rate ? "primary" : "glass"}
                      size="sm"
                      onClick={() => setSpeed(rate)}
                    >
                      {rate}x
                    </JellyButton>
                  ))}

                  {activeJob.media_type === "video" && (
                    <JellyButton
                      type="button"
                      variant="glass"
                      size="sm"
                      onClick={() => void handlePip()}
                      title="Picture-in-Picture"
                      aria-label="Picture in Picture"
                    >
                      <PictureInPicture2 className="h-4 w-4 text-orange-400" />
                    </JellyButton>
                  )}

                  <a
                    href={getDownloadUrl(activeJob.id)}
                    download={activeJob.file_name || undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <JellyButton type="button" variant="glass" size="sm">
                      <Download className="h-3.5 w-3.5 text-amber-400" />
                    </JellyButton>
                  </a>
                </div>
              </div>
            </GlassCard>
          </div>

          {/* Library Track Selector Sidebar */}
          <GlassCard className="p-4 space-y-3 h-fit">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Studio Playlist
              </h2>
              <span className="text-xs tabular-nums text-[var(--text-muted)]">
                {completedJobs.length} item{completedJobs.length === 1 ? "" : "s"}
              </span>
            </div>

            <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
              {completedJobs.map((item) => {
                const selected = item.id === activeJob.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-glass=""
                    onClick={() => setSelectedPlayerJobId(item.id)}
                    className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left transition-all cursor-pointer ${
                      selected
                        ? "border-orange-500 bg-orange-500/20"
                        : "hover:border-orange-500/40"
                    }`}
                  >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400">
                      {item.media_type === "audio" ? (
                        <Music className="h-4 w-4" />
                      ) : (
                        <Film className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        {item.title}
                      </p>
                      <p className="truncate text-[11px] text-[var(--text-secondary)]">
                        {item.format.toUpperCase()} · {formatTime(item.duration_seconds)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </GlassCard>
        </div>
      )}
    </div>
  );
}

export default function PlayerPage() {
  return (
    <Suspense
      fallback={
        <GlassCard className="p-10 flex justify-center">
          <MercuryLoader label="Loading Studio Player..." />
        </GlassCard>
      }
    >
      <PlayerInner />
    </Suspense>
  );
}
