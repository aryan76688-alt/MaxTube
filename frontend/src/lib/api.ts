import type {
  CreateJobPayload,
  DownloadJob,
  HealthResponse,
  InspectResponse,
  PlaylistInspectResponse,
  SearchResponseItem,
  StorageStats,
} from "@/types/maxtube";

export const DEFAULT_API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";

const API_URL_STORAGE_KEY = "maxtube_api_url";

function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

export function getApiBaseUrl(): string {
  if (typeof window !== "undefined") {
    try {
      const saved = window.localStorage.getItem(API_URL_STORAGE_KEY);
      if (saved && saved.trim().length > 0) {
        return normalizeBaseUrl(saved);
      }
    } catch {
      // Ignore storage access errors in restricted contexts
    }
  }
  return normalizeBaseUrl(DEFAULT_API_BASE_URL);
}

export function setApiBaseUrl(url: string): string {
  const normalized = normalizeBaseUrl(url) || normalizeBaseUrl(DEFAULT_API_BASE_URL);
  if (typeof window !== "undefined") {
    try {
      if (!url.trim() || normalized === normalizeBaseUrl(DEFAULT_API_BASE_URL)) {
        window.localStorage.removeItem(API_URL_STORAGE_KEY);
      } else {
        window.localStorage.setItem(API_URL_STORAGE_KEY, normalized);
      }
    } catch {
      // Ignore storage access errors
    }
  }
  return normalized;
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function apiFetch<T>(
  path: string,
  options: RequestInit & { idToken?: string | null } = {}
): Promise<T> {
  const { idToken, headers: customHeaders, ...rest } = options;
  const headers = new Headers(customHeaders);
  if (!headers.has("Content-Type") && rest.body) {
    headers.set("Content-Type", "application/json");
  }
  if (idToken) {
    headers.set("Authorization", `Bearer ${idToken}`);
  }

  const baseUrl = getApiBaseUrl();
  const response = await fetch(`${baseUrl}${path}`, {
    ...rest,
    headers,
  });

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const body = (await response.json()) as { detail?: string; message?: string };
      if (body?.detail) {
        detail = body.detail;
      } else if (body?.message) {
        detail = body.message;
      }
    } catch {
      try {
        const text = await response.text();
        if (text) detail = text;
      } catch {
        // Keep generic message
      }
    }
    throw new ApiError(detail, response.status);
  }

  return (await response.json()) as T;
}

export function fetchHealth(): Promise<HealthResponse> {
  return apiFetch<HealthResponse>("/health", { cache: "no-store" });
}

export function searchCatalog(q = ""): Promise<SearchResponseItem[]> {
  const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
  return apiFetch<SearchResponseItem[]>(`/api/search${qs}`, { cache: "no-store" });
}

export function inspectMedia(url: string): Promise<InspectResponse> {
  return apiFetch<InspectResponse>("/api/inspect", {
    method: "POST",
    body: JSON.stringify({ url }),
  });
}

export function inspectPlaylist(url: string): Promise<PlaylistInspectResponse> {
  return apiFetch<PlaylistInspectResponse>("/api/inspect/playlist", {
    method: "POST",
    body: JSON.stringify({ url }),
  });
}

export function createDownloadJob(
  payload: CreateJobPayload,
  idToken?: string | null
): Promise<DownloadJob> {
  return apiFetch<DownloadJob>("/api/jobs", {
    method: "POST",
    body: JSON.stringify(payload),
    idToken,
  });
}

export function createBatchJobs(
  items: CreateJobPayload[],
  idToken?: string | null
): Promise<DownloadJob[]> {
  return apiFetch<DownloadJob[]>("/api/jobs/batch", {
    method: "POST",
    body: JSON.stringify({ items }),
    idToken,
  });
}

export function listJobs(limit = 100): Promise<DownloadJob[]> {
  return apiFetch<DownloadJob[]>(`/api/jobs?limit=${limit}`, {
    cache: "no-store",
  });
}

export function cancelJob(jobId: string): Promise<DownloadJob> {
  return apiFetch<DownloadJob>(`/api/jobs/${encodeURIComponent(jobId)}/cancel`, {
    method: "POST",
  });
}

export function retryJob(jobId: string): Promise<DownloadJob> {
  return apiFetch<DownloadJob>(`/api/jobs/${encodeURIComponent(jobId)}/retry`, {
    method: "POST",
  });
}

export function deleteJob(jobId: string): Promise<{ deleted: boolean; id: string }> {
  return apiFetch<{ deleted: boolean; id: string }>(
    `/api/jobs/${encodeURIComponent(jobId)}`,
    {
      method: "DELETE",
    }
  );
}

export function fetchStorage(): Promise<StorageStats> {
  return apiFetch<StorageStats>("/api/storage", { cache: "no-store" });
}

export function cleanupStorage(): Promise<StorageStats> {
  return apiFetch<StorageStats>("/api/storage/cleanup", {
    method: "POST",
  });
}

export function getStreamUrl(jobId: string): string {
  return `${getApiBaseUrl()}/api/files/${encodeURIComponent(jobId)}/stream`;
}

export function getDownloadUrl(jobId: string): string {
  return `${getApiBaseUrl()}/api/files/${encodeURIComponent(jobId)}/download`;
}

export function getJobEventsUrl(jobId: string): string {
  return `${getApiBaseUrl()}/api/jobs/${encodeURIComponent(jobId)}/events`;
}
