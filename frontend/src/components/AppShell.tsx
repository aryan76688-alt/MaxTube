"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  ArrowUpRight,
  Clock,
  Download,
  ExternalLink,
  FolderOpen,
  Home,
  ListVideo,
  LogIn,
  LogOut,
  Moon,
  MoreHorizontal,
  Play,
  Search,
  Settings,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import { useFirebase } from "@/components/FirebaseProvider";
import { subscribeFrameLoop } from "@/components/LiquidGlassCanvas";
import { JellyButton } from "@/components/LiquidPrimitives";
import { searchCatalog } from "@/lib/api";
import { createSpring, isSpringSettled, stepSpring } from "@/lib/spring";
import { useMaxTube } from "@/lib/store";
import type { SearchResponseItem } from "@/types/maxtube";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

function isRouteActive(pathname: string, href: string): boolean {
  const cleanPath = pathname === "/" ? "/" : pathname.replace(/\/+$/, "");
  const cleanHref = href === "/" ? "/" : href.replace(/\/+$/, "");
  return cleanPath === cleanHref;
}

function formatDuration(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  const router = useRouter();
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
    toggleTheme,
    activeJobsCount,
    backendOnline,
    commandPaletteOpen,
    setCommandPaletteOpen,
    recordSearchQuery,
    searchHistory,
  } = useMaxTube();

  const [cmdQuery, setCmdQuery] = useState("");
  const [cmdResults, setCmdResults] = useState<SearchResponseItem[]>([]);
  const [cmdLoading, setCmdLoading] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  const navItems: NavItem[] = useMemo(
    () => [
      { label: "Home", href: "/", icon: Home },
      { label: "Downloader", href: "/downloader", icon: Download },
      { label: "Playlist", href: "/playlist", icon: ListVideo },
      {
        label: "Queue",
        href: "/queue",
        icon: Activity,
        badge: activeJobsCount > 0 ? activeJobsCount : undefined,
      },
      { label: "Library", href: "/library", icon: FolderOpen },
      { label: "Player", href: "/player", icon: Play },
      { label: "History", href: "/history", icon: Clock },
      { label: "Settings", href: "/settings", icon: Settings },
    ],
    [activeJobsCount]
  );

  // Mac-style spring-magnifying mobile dock
  const mobileDockPrimary = useMemo(() => navItems.slice(0, 5), [navItems]);
  const mobileDockOverflow = useMemo(() => navItems.slice(5), [navItems]);
  const dockItemRefs = useRef<Array<HTMLAnchorElement | HTMLButtonElement | null>>([]);
  const dockSprings = useRef(Array.from({ length: 6 }, () => createSpring(1)));
  const dockTargets = useRef<number[]>(Array.from({ length: 6 }, () => 1));

  useEffect(() => {
    const unsubscribe = subscribeFrameLoop((dt) => {
      for (let i = 0; i < 6; i++) {
        const el = dockItemRefs.current[i];
        const spring = dockSprings.current[i];
        const target = dockTargets.current[i] ?? 1;
        if (!el || !spring) continue;
        if (isSpringSettled(spring, target, 0.001)) continue;
        stepSpring(spring, target, dt, 220, 22);
        const lift = (spring.x - 1) * -14;
        el.style.transform = `translate3d(0, ${lift.toFixed(
          2
        )}px, 0) scale(${spring.x.toFixed(3)})`;
      }
    });
    return unsubscribe;
  }, []);

  const handleDockPointerMove = (clientX: number) => {
    for (let i = 0; i < 6; i++) {
      const el = dockItemRefs.current[i];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const center = rect.left + rect.width * 0.5;
      const dist = Math.abs(clientX - center);
      const boost = Math.max(0, 1 - dist / 110);
      dockTargets.current[i] = 1 + boost * 0.34;
    }
  };

  const resetDockMagnification = () => {
    for (let i = 0; i < 6; i++) {
      dockTargets.current[i] = 1;
    }
  };

  // Search catalog suggestions inside Cmd+K modal
  useEffect(() => {
    if (!commandPaletteOpen) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setCmdLoading(true);
      try {
        const items = await searchCatalog(cmdQuery);
        if (active) setCmdResults(items.slice(0, 6));
      } catch {
        if (active) setCmdResults([]);
      } finally {
        if (active) setCmdLoading(false);
      }
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [cmdQuery, commandPaletteOpen]);

  const isUrlInput = useMemo(() => {
    const t = cmdQuery.trim().toLowerCase();
    return t.startsWith("http://") || t.startsWith("https://") || t.startsWith("maxtube://");
  }, [cmdQuery]);

  const handleCmdInspect = async (targetUrl?: string) => {
    const value = (targetUrl ?? cmdQuery).trim();
    if (!value) return;
    await recordSearchQuery(value, isUrlInput || Boolean(targetUrl) ? "url" : "search");
    setCommandPaletteOpen(false);
    setCmdQuery("");
    if (value.includes("playlist") || value.includes("list=")) {
      router.push(`/playlist?url=${encodeURIComponent(value)}`);
    } else {
      router.push(`/downloader?url=${encodeURIComponent(value)}`);
    }
  };

  return (
    <div className="relative min-h-screen flex flex-col md:flex-row">
      {/* Background typographic marks captured into WebGL2 [data-bg] atlas */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none opacity-0"
      >
        <span
          data-bg=""
          className="fixed left-8 top-24 text-7xl font-black tracking-tighter text-orange-500/15"
        >
          MAXTUBE
        </span>
        <span
          data-bg=""
          className="fixed right-12 bottom-28 text-5xl font-extrabold tracking-tight text-amber-500/10"
        >
          4K · MP4 · MP3
        </span>
      </div>

      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:shrink-0 md:flex-col md:sticky md:top-0 md:h-screen p-4 z-20">
        <div
          data-glass=""
          className="flex h-full flex-col justify-between rounded-3xl p-4"
        >
          <div>
            <Link
              href="/"
              className="flex items-center gap-3 px-2 py-2 rounded-2xl hover:bg-white/5 transition-colors"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl maxtube-gradient-bg shadow-lg shadow-orange-500/30">
                <Play className="h-5 w-5 fill-white text-white ml-0.5" />
              </div>
              <div>
                <div className="text-lg font-extrabold tracking-tight text-[var(--text-primary)]">
                  Max<span className="maxtube-gradient-text">Tube</span>
                </div>
                <div className="text-[11px] font-medium text-[var(--text-secondary)]">
                  Liquid Media Studio
                </div>
              </div>
            </Link>

            <nav aria-label="Primary navigation" className="mt-6 flex flex-col gap-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = isRouteActive(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    data-glass={active ? "" : undefined}
                    className={`group flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                      active
                        ? "border-orange-500/45 bg-orange-500/15 text-[var(--text-primary)] font-semibold"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/5"
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon
                        className={`h-4 w-4 ${
                          active
                            ? "text-orange-400"
                            : "text-[var(--text-secondary)] group-hover:text-orange-400"
                        }`}
                      />
                      {item.label}
                    </span>
                    {item.badge !== undefined && (
                      <span className="tabular-nums rounded-full maxtube-gradient-bg px-2 py-0.5 text-[11px] font-bold text-white shadow-sm">
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="space-y-3 pt-4 border-t border-white/10">
            <div className="flex items-center justify-between px-2 text-xs">
              <span className="flex items-center gap-2 text-[var(--text-secondary)]">
                <span
                  className={`h-2 w-2 rounded-full ${
                    backendOnline
                      ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]"
                      : "bg-amber-500"
                  }`}
                />
                {backendOnline ? "Media Engine Online" : "Engine Connecting"}
              </span>
              <span className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                {theme}
              </span>
            </div>

            {user ? (
              <div
                data-glass=""
                className="flex items-center justify-between gap-2 rounded-2xl p-2.5"
              >
                <div className="min-w-0 flex items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full maxtube-gradient-bg text-xs font-bold text-white">
                    {(user.displayName || user.email || "M")[0]?.toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {user.displayName || "MaxTube User"}
                    </p>
                    <p className="truncate text-[10px] text-[var(--text-secondary)]">
                      {user.email}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  title="Sign out"
                  aria-label="Sign out"
                  className="rounded-xl p-1.5 text-[var(--text-secondary)] hover:text-red-400 cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <JellyButton
                variant="glass"
                size="sm"
                className="w-full"
                disabled={authLoading}
                onClick={() => void signInWithGoogle()}
              >
                <LogIn className="h-4 w-4 text-orange-400" />
                Sign in with Google
              </JellyButton>
            )}
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 px-4 pt-3 pb-2 md:px-8 md:pt-4">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            {/* Mobile Logo */}
            <Link href="/" className="flex md:hidden items-center gap-2 shrink-0">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl maxtube-gradient-bg shadow-md shadow-orange-500/25">
                <Play className="h-4 w-4 fill-white text-white ml-0.5" />
              </div>
              <span className="text-base font-extrabold tracking-tight">
                Max<span className="maxtube-gradient-text">Tube</span>
              </span>
            </Link>

            {/* Cmd+K Search Pill */}
            <button
              type="button"
              data-glass=""
              onClick={() => setCommandPaletteOpen(true)}
              className="flex flex-1 max-w-xl items-center justify-between gap-3 rounded-full px-4 py-2.5 text-left text-sm text-[var(--text-secondary)] hover:border-orange-500/45 cursor-pointer"
            >
              <span className="flex items-center gap-2.5 truncate">
                <Search className="h-4 w-4 shrink-0 text-orange-400" />
                <span className="truncate">
                  Search catalog or paste video / playlist URL...
                </span>
              </span>
              <kbd className="hidden sm:inline-flex items-center gap-0.5 rounded-lg border border-white/15 px-2 py-0.5 text-[11px] font-mono text-[var(--text-muted)]">
                ⌘K
              </kbd>
            </button>

            {/* Right Controls */}
            <div className="flex items-center gap-2 shrink-0">
              {activeJobsCount > 0 && (
                <Link
                  href="/queue"
                  data-glass=""
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold text-orange-400 border-orange-500/40"
                >
                  <Activity className="h-3.5 w-3.5 animate-pulse" />
                  <span className="tabular-nums">{activeJobsCount}</span>
                </Link>
              )}

              <button
                type="button"
                data-glass=""
                onClick={toggleTheme}
                aria-label={
                  theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
                }
                title={theme === "dark" ? "Light mode (#light)" : "Dark mode"}
                className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-primary)] hover:border-orange-500/45 cursor-pointer"
              >
                {theme === "dark" ? (
                  <Sun className="h-4 w-4 text-amber-400" />
                ) : (
                  <Moon className="h-4 w-4 text-orange-600" />
                )}
              </button>

              {!user ? (
                <button
                  type="button"
                  data-glass=""
                  disabled={authLoading}
                  onClick={() => void signInWithGoogle()}
                  className="hidden sm:inline-flex md:hidden items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold cursor-pointer"
                >
                  <LogIn className="h-3.5 w-3.5 text-orange-400" />
                  Sign In
                </button>
              ) : (
                <Link
                  href="/settings"
                  data-glass=""
                  className="inline-flex md:hidden h-10 w-10 items-center justify-center rounded-full maxtube-gradient-bg text-xs font-bold text-white"
                  title={user.displayName || "Account"}
                >
                  {(user.displayName || user.email || "M")[0]?.toUpperCase()}
                </Link>
              )}
            </div>
          </div>

          {/* Embedded iframe / popup-blocked Sign-In Fallback Banner */}
          {!user && (needsBrowserFallback || authError) && (
            <div className="mx-auto mt-2.5 max-w-6xl">
              <div
                data-glass=""
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-orange-500/35 px-4 py-2.5 text-xs"
              >
                <span className="text-[var(--text-secondary)]">
                  {authError
                    ? authError
                    : "Sign in with Google to sync your download library & preferences across devices."}
                </span>
                {standaloneUrl && (
                  <a
                    href={standaloneUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full maxtube-gradient-bg px-3 py-1 font-semibold text-white shadow-sm hover:opacity-95"
                  >
                    Open in Browser to Sign In
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          )}
        </header>

        {/* Route Page Content */}
        <main className="flex-1 px-4 pt-3 md:px-8 md:pt-4 safe-main-pad">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>

      {/* Mobile Bottom Overflow Sheet */}
      {mobileMoreOpen && (
        <div className="fixed inset-0 z-40 md:hidden flex items-end justify-center p-4 pb-24">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileMoreOpen(false)}
          />
          <div
            data-glass=""
            className="relative z-10 w-full max-w-sm rounded-3xl p-4 space-y-2"
          >
            <div className="flex items-center justify-between pb-2 border-b border-white/10">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                More Tools
              </span>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                className="p-1 text-[var(--text-secondary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {mobileDockOverflow.map((item) => {
                const Icon = item.icon;
                const active = isRouteActive(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMoreOpen(false)}
                    data-glass=""
                    className={`flex flex-col items-center gap-1.5 rounded-2xl p-3 text-xs font-medium ${
                      active ? "border-orange-500/50 text-orange-400" : ""
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
            {!user && (
              <JellyButton
                variant="primary"
                size="sm"
                className="w-full mt-2"
                onClick={() => {
                  setMobileMoreOpen(false);
                  void signInWithGoogle();
                }}
              >
                <LogIn className="h-4 w-4" />
                Sign in with Google
              </JellyButton>
            )}
          </div>
        </div>
      )}

      {/* Mac-Style Spring-Magnifying Mobile Bottom Dock */}
      <nav
        aria-label="Mobile dock"
        onPointerMove={(e) => handleDockPointerMove(e.clientX)}
        onPointerLeave={resetDockMagnification}
        onPointerCancel={resetDockMagnification}
        className="md:hidden fixed bottom-3 inset-x-3 z-30 flex justify-center pointer-events-none"
      >
        <div
          data-glass=""
          className="pointer-events-auto flex items-center gap-1.5 rounded-3xl px-2.5 py-2 shadow-2xl"
        >
          {mobileDockPrimary.map((item, idx) => {
            const Icon = item.icon;
            const active = isRouteActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                ref={(el) => {
                  dockItemRefs.current[idx] = el;
                }}
                className={`relative flex flex-col items-center justify-center rounded-2xl px-3 py-1.5 will-change-transform ${
                  active
                    ? "maxtube-gradient-bg text-white shadow-md shadow-orange-500/30"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="mt-0.5 text-[10px] font-medium">{item.label}</span>
                {item.badge !== undefined && (
                  <span className="absolute -top-1 -right-0.5 h-4 min-w-4 rounded-full bg-amber-400 px-1 text-[9px] font-bold text-zinc-950 flex items-center justify-center">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
          <button
            type="button"
            ref={(el) => {
              dockItemRefs.current[5] = el;
            }}
            onClick={() => setMobileMoreOpen((v) => !v)}
            className="flex flex-col items-center justify-center rounded-2xl px-3 py-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] will-change-transform cursor-pointer"
          >
            <MoreHorizontal className="h-4 w-4" />
            <span className="mt-0.5 text-[10px] font-medium">More</span>
          </button>
        </div>
      </nav>

      {/* Cmd+K Search & URL Command Modal */}
      {commandPaletteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Quick search and URL inspector"
        >
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setCommandPaletteOpen(false)}
          />
          <div
            data-glass=""
            className="relative z-10 w-full max-w-2xl overflow-hidden rounded-3xl shadow-2xl"
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleCmdInspect();
              }}
              className="flex items-center gap-3 border-b border-white/10 px-4 py-3.5"
            >
              <Search className="h-5 w-5 shrink-0 text-orange-400" />
              <input
                autoFocus
                type="text"
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                placeholder="Paste video/playlist URL or search demo media..."
                className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              {cmdQuery.trim().length > 0 && (
                <JellyButton type="submit" variant="primary" size="sm">
                  {isUrlInput ? "Inspect URL" : "Search"}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </JellyButton>
              )}
              <button
                type="button"
                onClick={() => setCommandPaletteOpen(false)}
                aria-label="Close search"
                className="rounded-xl p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </form>

            <div className="max-h-96 overflow-y-auto p-3 space-y-3">
              {cmdResults.length > 0 && (
                <div>
                  <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {cmdLoading ? "Searching..." : "Media Suggestions"}
                  </div>
                  <div className="space-y-1">
                    {cmdResults.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => void handleCmdInspect(item.url)}
                        className="flex w-full items-center justify-between gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-orange-500/15 transition-colors cursor-pointer"
                      >
                        <div className="min-w-0 flex items-center gap-3">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400">
                            <Sparkles className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                              {item.title}
                            </p>
                            <p className="truncate text-xs text-[var(--text-secondary)]">
                              {item.uploader} · {item.category}
                            </p>
                          </div>
                        </div>
                        <span className="tabular-nums text-xs text-[var(--text-muted)]">
                          {formatDuration(item.duration_seconds)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {searchHistory.length > 0 && (
                <div>
                  <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Recent Queries
                  </div>
                  <div className="flex flex-wrap gap-1.5 px-1">
                    {searchHistory.slice(0, 6).map((item, i) => (
                      <button
                        key={`${item.query}_${i}`}
                        type="button"
                        data-glass=""
                        onClick={() => void handleCmdInspect(item.query)}
                        className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Clock className="h-3 w-3 text-orange-400" />
                        <span className="max-w-[200px] truncate">{item.query}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
