# MaxTube

**MaxTube** is a Snaptube-inspired, orange-and-black **Liquid Glass** media inspection, conversion, download queue, and playback web application built with **Next.js (TypeScript)** on **Cloudflare Workers (`.workers.dev`)**, **FastAPI + `yt-dlp` + FFmpeg** on **Google Cloud Run**, and **Firebase Auth + Cloud Firestore**.

## Architecture

- **Frontend (`frontend/`)**: Next.js 15 App Router (`output: "export"`), Tailwind CSS, strict TypeScript, Firebase Web SDK (`maxtube-db` Firestore + Google Sign-In), and a custom single-pass **WebGL2 Liquid Glass** shader (`[data-glass]`, `[data-bg]` text atlas, cubic bezel refraction, RGB chromatic dispersion, dot grid + paper grain, zero CSS `backdrop-filter`) synchronized with sub-stepped spring physics (`k=220, d=22`). Deployed to **Cloudflare Workers** (`*.workers.dev`).
- **Backend (`backend/`)**: FastAPI + `yt-dlp` + `FFmpeg` + async job queue (`asyncio` on Cloud Run, optional `Redis` + `PostgreSQL` via Docker Compose), SSRF URL validation, DRM/auth error reporting, HTTP `Range` (`206 Partial Content`) media streaming, and Firebase ID token verification. Deployed to **Google Cloud Run**.
- **Authorized Demo Mode**: Built-in `maxtube://demo/...` and `maxtube://playlist/demo` media presets synthesize real multi-harmonic audio and video streams via FFmpeg so every format (`MP4`, `WEBM`, `MP3`, `M4A`, `OPUS`) and player control can be verified end-to-end without third-party rate-limit flakiness.

## Modules

1. **Home (`/`)** — `Cmd+K` search pill, URL paste bar, featured authorized media, live stats
2. **Downloader (`/downloader`)** — Real URL inspection, Video (`MP4`, `WEBM` up to `4K`) & Audio (`MP3`, `M4A`, `OPUS`) selector
3. **Playlist (`/playlist`)** — Batch/playlist inspection and multi-select queue dispatch
4. **Queue (`/queue`)** — Real-time progress with sloshing liquid fill pills, mercury metaball loader, cancel/retry/delete
5. **Library (`/library`)** — Categorized downloads, search, direct file export, one-click playback
6. **Player (`/player`)** — Built-in HTML5 `<video>`/`<audio>` player with HTTP Range seeking, speed, PiP, and Web Audio frequency visualizer
7. **History (`/history`)** — Recent searches and downloads synced to Cloud Firestore when signed in
8. **Settings (`/settings`)** — Dark (`#131316`) / Light (`#F4EFE6`) stretching switch, format defaults, storage quota & cleanup, backend diagnostics

## Local Development

### Option 1: Docker Compose (Full Stack: PostgreSQL + Redis + FastAPI + Next.js)

```bash
docker compose up -d --build
```

- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:8000`
- Swagger Docs: `http://localhost:8000/docs`

### Option 2: Direct Local Dev

```bash
# 1. Backend
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt pytest
PYTHONPATH=. uvicorn main:app --host 127.0.0.1 --port 8080

# 2. Frontend
cd ../frontend
npm install
NEXT_PUBLIC_API_URL=http://127.0.0.1:8080 npm run dev
```

## Legal & Platform Notice

MaxTube is designed strictly for public, user-authorized, and non-DRM media streams. It does not bypass DRM, paywalls, or platform authentication restrictions. See `LICENSE` for MIT and third-party dependency notices.
