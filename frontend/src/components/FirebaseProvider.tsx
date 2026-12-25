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
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import {
  createGoogleProvider,
  getFirebaseAuth,
  getFirebaseDb,
  handleFirestoreError,
  OperationType,
} from "@/lib/firebase";
import type {
  CloudDownloadRecord,
  DownloadJob,
  SearchHistoryRecord,
  UserPreferences,
} from "@/types/maxtube";

export interface SavePreferencesInput {
  theme: "dark" | "light";
  defaultVideoFormat: "mp4" | "webm";
  defaultAudioFormat: "mp3" | "m4a" | "opus";
  defaultQuality: UserPreferences["defaultQuality"];
  autoConvertAudio?: boolean;
}

export interface FirebaseContextValue {
  user: User | null;
  loading: boolean;
  idToken: string | null;
  authError: string | null;
  needsBrowserFallback: boolean;
  standaloneUrl: string;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  syncDownloadRecord: (job: DownloadJob) => Promise<void>;
  syncSearchRecord: (queryText: string, kind: "search" | "url") => Promise<void>;
  savePreferencesToCloud: (prefs: SavePreferencesInput) => Promise<void>;
  cloudDownloads: CloudDownloadRecord[];
  cloudSearches: SearchHistoryRecord[];
  cloudPreferences: UserPreferences | null;
}

const FirebaseContext = createContext<FirebaseContextValue | undefined>(undefined);

function isEmbeddedContext(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function normalizeHttpUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.slice(0, 2048);
  }
  if (trimmed.startsWith("maxtube://demo/")) {
    const slug = trimmed.slice("maxtube://demo/".length);
    return `https://maxtube.local/demo/${encodeURIComponent(slug)}`.slice(0, 2048);
  }
  return `https://maxtube.local/media?src=${encodeURIComponent(trimmed)}`.slice(0, 2048);
}

function sanitizeJobId(jobId: string): string {
  const cleaned = jobId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
  return cleaned || "job_unknown";
}

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [needsBrowserFallback, setNeedsBrowserFallback] = useState<boolean>(false);
  const [standaloneUrl, setStandaloneUrl] = useState<string>("");
  const [cloudDownloads, setCloudDownloads] = useState<CloudDownloadRecord[]>([]);
  const [cloudSearches, setCloudSearches] = useState<SearchHistoryRecord[]>([]);
  const [cloudPreferences, setCloudPreferences] = useState<UserPreferences | null>(null);

  const cloudDownloadsMapRef = useRef<Map<string, CloudDownloadRecord>>(new Map());

  useEffect(() => {
    if (typeof window === "undefined") return;

    // 127.0.0.1 -> localhost redirect guard so Firebase OAuth authorized domains work cleanly
    if (window.location.hostname === "127.0.0.1") {
      const targetUrl = window.location.href.replace("://127.0.0.1", "://localhost");
      window.location.replace(targetUrl);
      return;
    }

    setStandaloneUrl(window.location.href);
    if (isEmbeddedContext()) {
      setNeedsBrowserFallback(true);
    }

    const auth = getFirebaseAuth();
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setLoading(false);
      if (nextUser) {
        try {
          const token = await nextUser.getIdToken();
          setIdToken(token);
        } catch {
          setIdToken(null);
        }
      } else {
        setIdToken(null);
        setCloudDownloads([]);
        setCloudSearches([]);
        setCloudPreferences(null);
        cloudDownloadsMapRef.current.clear();
      }
    });

    return () => unsubscribe();
  }, []);

  // Gate all Firestore listeners behind authenticated user state
  useEffect(() => {
    if (!user) return;
    const db = getFirebaseDb();

    const downloadsQuery = query(
      collection(db, "downloads"),
      where("ownerId", "==", user.uid)
    );
    const unsubDownloads = onSnapshot(
      downloadsQuery,
      (snapshot) => {
        const items: CloudDownloadRecord[] = [];
        const map = new Map<string, CloudDownloadRecord>();
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as CloudDownloadRecord;
          const record: CloudDownloadRecord = {
            ...data,
            id: docSnap.id,
          };
          items.push(record);
          map.set(docSnap.id, record);
        });
        items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        cloudDownloadsMapRef.current = map;
        setCloudDownloads(items);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, "downloads");
      }
    );

    const searchesQuery = query(
      collection(db, "searches"),
      where("ownerId", "==", user.uid)
    );
    const unsubSearches = onSnapshot(
      searchesQuery,
      (snapshot) => {
        const items: SearchHistoryRecord[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as SearchHistoryRecord;
          items.push({ ...data, id: docSnap.id });
        });
        items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setCloudSearches(items.slice(0, 40));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, "searches");
      }
    );

    const prefRef = doc(db, "preferences", user.uid);
    const unsubPrefs = onSnapshot(
      prefRef,
      (docSnap) => {
        if (docSnap.exists()) {
          setCloudPreferences(docSnap.data() as UserPreferences);
        } else {
          setCloudPreferences(null);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `preferences/${user.uid}`);
      }
    );

    return () => {
      unsubDownloads();
      unsubSearches();
      unsubPrefs();
    };
  }, [user]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    if (typeof window !== "undefined") {
      setStandaloneUrl(window.location.href);
      if (window.location.hostname === "127.0.0.1") {
        window.location.replace(
          window.location.href.replace("://127.0.0.1", "://localhost")
        );
        return;
      }
    }

    const auth = getFirebaseAuth();
    const provider = createGoogleProvider();
    try {
      const result = await signInWithPopup(auth, provider);
      const token = await result.user.getIdToken();
      setIdToken(token);
      setNeedsBrowserFallback(isEmbeddedContext());
    } catch (err: unknown) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code)
          : "";
      const message =
        err instanceof Error ? err.message : "Unable to sign in with Google.";

      if (
        code === "auth/popup-blocked" ||
        code === "auth/operation-not-supported-in-this-environment" ||
        code === "auth/unauthorized-domain" ||
        isEmbeddedContext()
      ) {
        setNeedsBrowserFallback(true);
      }

      if (code !== "auth/popup-closed-by-user") {
        setAuthError(message);
      }
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    const auth = getFirebaseAuth();
    await signOut(auth);
    setIdToken(null);
  }, []);

  const syncDownloadRecord = useCallback(
    async (job: DownloadJob) => {
      if (!user) return;
      const db = getFirebaseDb();
      const safeJobId = sanitizeJobId(job.id);
      const docId = `${user.uid}_${safeJobId}`;
      const docRef = doc(db, "downloads", docId);
      const existing = cloudDownloadsMapRef.current.get(docId);

      const payload: Omit<CloudDownloadRecord, "id"> = {
        ownerId: user.uid,
        jobId: safeJobId,
        sourceUrl: normalizeHttpUrl(job.source_url),
        title: (job.title || "Untitled Media").slice(0, 300),
        uploader: (job.uploader || "Unknown").slice(0, 200),
        mediaType: job.media_type,
        format: job.format,
        quality: (job.quality || "best").slice(0, 64),
        status: job.status,
        durationSeconds: Math.max(0, Number(job.duration_seconds) || 0),
        fileSizeBytes: Math.max(
          0,
          Number(job.file_size_bytes ?? job.total_bytes ?? job.downloaded_bytes) || 0
        ),
        createdAt: existing?.createdAt || job.created_at || new Date().toISOString(),
      };

      if (job.thumbnail_url && job.thumbnail_url.trim().length > 0) {
        payload.thumbnailUrl = job.thumbnail_url.trim().slice(0, 2048);
      }

      try {
        if (existing) {
          await updateDoc(docRef, {
            sourceUrl: payload.sourceUrl,
            title: payload.title,
            uploader: payload.uploader,
            mediaType: payload.mediaType,
            format: payload.format,
            quality: payload.quality,
            status: payload.status,
            durationSeconds: payload.durationSeconds,
            fileSizeBytes: payload.fileSizeBytes,
            ...(payload.thumbnailUrl ? { thumbnailUrl: payload.thumbnailUrl } : {}),
          });
        } else {
          await setDoc(docRef, payload);
        }
      } catch (err) {
        handleFirestoreError(
          err,
          existing ? OperationType.UPDATE : OperationType.CREATE,
          `downloads/${docId}`
        );
      }
    },
    [user]
  );

  const syncSearchRecord = useCallback(
    async (queryText: string, kind: "search" | "url") => {
      if (!user) return;
      const trimmed = queryText.trim().slice(0, 1024);
      if (!trimmed) return;

      const db = getFirebaseDb();
      const record: Omit<SearchHistoryRecord, "id"> = {
        ownerId: user.uid,
        query: trimmed,
        kind,
        createdAt: new Date().toISOString(),
      };

      try {
        await addDoc(collection(db, "searches"), record);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, "searches");
      }
    },
    [user]
  );

  const savePreferencesToCloud = useCallback(
    async (prefs: SavePreferencesInput) => {
      if (!user) return;
      const db = getFirebaseDb();
      const prefRef = doc(db, "preferences", user.uid);
      const payload: UserPreferences = {
        ownerId: user.uid,
        theme: prefs.theme,
        defaultVideoFormat: prefs.defaultVideoFormat,
        defaultAudioFormat: prefs.defaultAudioFormat,
        defaultQuality: prefs.defaultQuality,
        autoConvertAudio: Boolean(prefs.autoConvertAudio),
        updatedAt: new Date().toISOString(),
      };

      try {
        if (cloudPreferences) {
          await updateDoc(prefRef, {
            theme: payload.theme,
            defaultVideoFormat: payload.defaultVideoFormat,
            defaultAudioFormat: payload.defaultAudioFormat,
            defaultQuality: payload.defaultQuality,
            autoConvertAudio: payload.autoConvertAudio,
            updatedAt: payload.updatedAt,
          });
        } else {
          await setDoc(prefRef, payload);
        }
      } catch (err) {
        handleFirestoreError(
          err,
          cloudPreferences ? OperationType.UPDATE : OperationType.CREATE,
          `preferences/${user.uid}`
        );
      }
    },
    [user, cloudPreferences]
  );

  const value = useMemo<FirebaseContextValue>(
    () => ({
      user,
      loading,
      idToken,
      authError,
      needsBrowserFallback,
      standaloneUrl,
      signInWithGoogle,
      signOutUser,
      syncDownloadRecord,
      syncSearchRecord,
      savePreferencesToCloud,
      cloudDownloads,
      cloudSearches,
      cloudPreferences,
    }),
    [
      user,
      loading,
      idToken,
      authError,
      needsBrowserFallback,
      standaloneUrl,
      signInWithGoogle,
      signOutUser,
      syncDownloadRecord,
      syncSearchRecord,
      savePreferencesToCloud,
      cloudDownloads,
      cloudSearches,
      cloudPreferences,
    ]
  );

  return (
    <FirebaseContext.Provider value={value}>{children}</FirebaseContext.Provider>
  );
}

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error("useFirebase must be used inside a <FirebaseProvider>");
  }
  return ctx;
}
