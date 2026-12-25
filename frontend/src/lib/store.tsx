"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useFirebase } from "@/components/FirebaseProvider";
import { ToastStack, type ToastItem, type ToastVariant } from "@/components/ToastStack";
import { fetchHealth, fetchStorage, listJobs } from "@/lib/api";
import type {
  DefaultQualityOption,
  DownloadJob,
  HealthResponse,
  SearchHistoryRecord,
  StorageStats,
} from "@/types/maxtube";

export interface LocalPreferences {
  defaultVideoFormat: "mp4" | "webm";
  defaultAudioFormat: "mp3" | "m4a" | "opus";
  defaultQuality: DefaultQualityOption;
  autoConvertAudio: boolean;
}

const DEFAULT_PREFS: LocalPreferences = {
  defaultVideoFormat: "mp4",
  defaultAudioFormat: "mp3",
  defaultQuality: "1080p",
  autoConvertAudio: false,
};

const PREFS_STORAGE_KEY = "maxtube_preferences_v1";
const HISTORY_STORAGE_KEY = "maxtube_search_history_v1";

export interface MaxTubeContextValue {
  theme: "dark" | "light";
  setTheme: (next: "dark" | "light") => void;
  toggleTheme: () => void;
  jobs: DownloadJob[];
  activeJobsCount: number;
  storage: StorageStats | null;
  health: HealthResponse | null;
  backendOnline: boolean;
  refreshJobs: () => Promise<void>;
  refreshStorage: () => Promise<void>;
  refreshHealth: () => Promise<void>;
  preferences: LocalPreferences;
  updatePreferences: (partial: Partial<LocalPreferences>) => Promise<void>;
  searchHistory: SearchHistoryRecord[];
  recordSearchQuery: (queryText: string, kind: "search" | "url") => Promise<void>;
  clearLocalHistory: () => void;
  selectedPlayerJobId: string | null;
  setSelectedPlayerJobId: (jobId: string | null) => void;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: React.Dispatch<React.SetStateAction<boolean>>;
  pushToast: (input: {
    title: string;
    description?: string;
    variant?: ToastVariant;
  }) => void;
  dismissToast: (id: string) => void;
}

const MaxTubeContext = createContext<MaxTubeContextValue | undefined>(undefined);

function applyThemeToDom(theme: "dark" | "light") {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("light", theme === "light");
}

export function MaxTubeProvider({ children }: { children: React.ReactNode }) {
  const {
    user,
    syncDownloadRecord,
    syncSearchRecord,
    savePreferencesToCloud,
    cloudSearches,
    cloudPreferences,
  } = useFirebase();

  const [theme, setThemeState] = useState<"dark" | "light">("dark");
  const [jobs, setJobs] = useState<DownloadJob[]>([]);
  const [storage, setStorage] = useState<StorageStats | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [backendOnline, setBackendOnline] = useState<boolean>(false);
  const [preferences, setPreferences] = useState<LocalPreferences>(DEFAULT_PREFS);
  const [localHistory, setLocalHistory] = useState<SearchHistoryRecord[]>([]);
  const [selectedPlayerJobId, setSelectedPlayerJobId] = useState<string | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState<boolean>(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const syncedStatusesRef = useRef<Map<string, string>>(new Map());
  const toastTimersRef = useRef<Map<string, number>>(new Map());

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
  }, []);

  const pushToast = useCallback(
    ({
      title,
      description,
      variant = "info",
    }: {
      title: string;
      description?: string;
      variant?: ToastVariant;
    }) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }]);
      const timer = window.setTimeout(() => {
        dismissToast(id);
      }, 4200);
      toastTimersRef.current.set(id, timer);
    },
    [dismissToast]
  );

  // Initialize theme from #light URL hash or localStorage
  useEffect(() => {
    if (typeof window === "undefined") return;

    const readHashTheme = (): "dark" | "light" => {
      if (window.location.hash.toLowerCase() === "#light") return "light";
      try {
        const stored = window.localStorage.getItem("maxtube_theme");
        if (stored === "light") return "light";
      } catch {
        // Ignore
      }
      return "dark";
    };

    const initial = readHashTheme();
    setThemeState(initial);
    applyThemeToDom(initial);

    const onHashChange = () => {
      const hashLight = window.location.hash.toLowerCase() === "#light";
      const next: "dark" | "light" = hashLight ? "light" : "dark";
      setThemeState(next);
      applyThemeToDom(next);
    };

    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  // Load local preferences & local search history
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const rawPrefs = window.localStorage.getItem(PREFS_STORAGE_KEY);
      if (rawPrefs) {
        const parsed = JSON.parse(rawPrefs) as Partial<LocalPreferences>;
        setPreferences((prev) => ({ ...prev, ...parsed }));
      }
      const rawHistory = window.localStorage.getItem(HISTORY_STORAGE_KEY);
      if (rawHistory) {
        const parsedHist = JSON.parse(rawHistory) as SearchHistoryRecord[];
        if (Array.isArray(parsedHist)) {
          setLocalHistory(parsedHist);
        }
      }
    } catch {
      // Ignore invalid localStorage payloads
    }
  }, []);

  // Apply cloud preferences when signed in
  useEffect(() => {
    if (!cloudPreferences) return;
    setPreferences({
      defaultVideoFormat: cloudPreferences.defaultVideoFormat,
      defaultAudioFormat: cloudPreferences.defaultAudioFormat,
      defaultQuality: cloudPreferences.defaultQuality,
      autoConvertAudio: Boolean(cloudPreferences.autoConvertAudio),
    });
    if (
      typeof window !== "undefined" &&
      window.location.hash.toLowerCase() !== "#light"
    ) {
      const nextTheme = cloudPreferences.theme === "light" ? "light" : "dark";
      setThemeState(nextTheme);
      applyThemeToDom(nextTheme);
    }
  }, [cloudPreferences]);

  const setTheme = useCallback(
    (next: "dark" | "light") => {
      setThemeState(next);
      applyThemeToDom(next);
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem("maxtube_theme", next);
        } catch {
          // Ignore
        }
        const url = new URL(window.location.href);
        url.hash = next === "light" ? "#light" : "";
        window.history.replaceState(null, "", url.toString());
      }
      if (user) {
        void savePreferencesToCloud({
          theme: next,
          ...preferences,
        });
      }
    },
    [user, preferences, savePreferencesToCloud]
  );

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [theme, setTheme]);

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandPaletteOpen((open) => !open);
      } else if (e.key === "Escape") {
        setCommandPaletteOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const refreshHealth = useCallback(async () => {
    try {
      const data = await fetchHealth();
      setHealth(data);
      setBackendOnline(data.status === "ok");
    } catch {
      setBackendOnline(false);
    }
  }, []);

  const refreshStorage = useCallback(async () => {
    try {
      const stats = await fetchStorage();
      setStorage(stats);
    } catch {
      // Offline
    }
  }, []);

  const refreshJobs = useCallback(async () => {
    try {
      const list = await listJobs(100);
      setJobs(list);
      setBackendOnline(true);

      if (user) {
        for (const job of list) {
          const prevStatus = syncedStatusesRef.current.get(job.id);
          if (prevStatus !== job.status) {
            syncedStatusesRef.current.set(job.id, job.status);
            void syncDownloadRecord(job);
          }
        }
      }
    } catch {
      setBackendOnline(false);
    }
  }, [user, syncDownloadRecord]);

  useEffect(() => {
    void refreshHealth();
    void refreshJobs();
    void refreshStorage();
  }, [refreshHealth, refreshJobs, refreshStorage]);

  const activeJobsCount = useMemo(
    () =>
      jobs.filter(
        (j) =>
          j.status === "queued" ||
          j.status === "extracting" ||
          j.status === "converting"
      ).length,
    [jobs]
  );

  // Adaptive polling: fast when active jobs are running, gentle otherwise
  useEffect(() => {
    const intervalMs = activeJobsCount > 0 ? 1800 : 6500;
    const id = window.setInterval(() => {
      void refreshJobs();
      if (activeJobsCount > 0) {
        void refreshStorage();
      }
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [activeJobsCount, refreshJobs, refreshStorage]);

  const updatePreferences = useCallback(
    async (partial: Partial<LocalPreferences>) => {
      const next: LocalPreferences = { ...preferences, ...partial };
      setPreferences(next);
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore
        }
      }
      if (user) {
        await savePreferencesToCloud({
          theme,
          ...next,
        });
      }
    },
    [preferences, theme, user, savePreferencesToCloud]
  );

  const recordSearchQuery = useCallback(
    async (queryText: string, kind: "search" | "url") => {
      const trimmed = queryText.trim();
      if (!trimmed) return;
      const entry: SearchHistoryRecord = {
        id: `local_${Date.now()}`,
        ownerId: user?.uid || "local",
        query: trimmed,
        kind,
        createdAt: new Date().toISOString(),
      };

      setLocalHistory((prev) => {
        const deduped = prev.filter((item) => item.query !== trimmed);
        const updated = [entry, ...deduped].slice(0, 30);
        if (typeof window !== "undefined") {
          try {
            window.localStorage.setItem(
              HISTORY_STORAGE_KEY,
              JSON.stringify(updated)
            );
          } catch {
            // Ignore
          }
        }
        return updated;
      });

      if (user) {
        await syncSearchRecord(trimmed, kind);
      }
    },
    [user, syncSearchRecord]
  );

  const clearLocalHistory = useCallback(() => {
    setLocalHistory([]);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(HISTORY_STORAGE_KEY);
      } catch {
        // Ignore
      }
    }
  }, []);

  const searchHistory = useMemo(() => {
    if (!user || cloudSearches.length === 0) return localHistory;
    const seen = new Set<string>();
    const combined: SearchHistoryRecord[] = [];
    for (const item of [...cloudSearches, ...localHistory]) {
      if (!seen.has(item.query)) {
        seen.add(item.query);
        combined.push(item);
      }
    }
    return combined.slice(0, 40);
  }, [user, cloudSearches, localHistory]);

  const value = useMemo<MaxTubeContextValue>(
    () => ({
      theme,
      setTheme,
      toggleTheme,
      jobs,
      activeJobsCount,
      storage,
      health,
      backendOnline,
      refreshJobs,
      refreshStorage,
      refreshHealth,
      preferences,
      updatePreferences,
      searchHistory,
      recordSearchQuery,
      clearLocalHistory,
      selectedPlayerJobId,
      setSelectedPlayerJobId,
      commandPaletteOpen,
      setCommandPaletteOpen,
      pushToast,
      dismissToast,
    }),
    [
      theme,
      setTheme,
      toggleTheme,
      jobs,
      activeJobsCount,
      storage,
      health,
      backendOnline,
      refreshJobs,
      refreshStorage,
      refreshHealth,
      preferences,
      updatePreferences,
      searchHistory,
      recordSearchQuery,
      clearLocalHistory,
      selectedPlayerJobId,
      commandPaletteOpen,
      pushToast,
      dismissToast,
    ]
  );

  return (
    <MaxTubeContext.Provider value={value}>
      {children}
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </MaxTubeContext.Provider>
  );
}

export function useMaxTube(): MaxTubeContextValue {
  const ctx = useContext(MaxTubeContext);
  if (!ctx) {
    throw new Error("useMaxTube must be used inside <MaxTubeProvider>");
  }
  return ctx;
}
