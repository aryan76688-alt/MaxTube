from __future__ import annotations

import ipaddress
import os
import re
import shutil
import socket
import subprocess
import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional
from urllib.parse import urlparse

import yt_dlp

from app.config import AUDIO_FORMATS, DEMO_SAMPLES, MEDIA_ROOT, VIDEO_FORMATS
from app.models import (
    FormatOption,
    InspectResponse,
    PlaylistInspectResponse,
    PlaylistItem,
    TargetFormat,
)


def find_ffmpeg_executable() -> Optional[str]:
    system_ffmpeg = shutil.which("ffmpeg")
    if system_ffmpeg:
        return system_ffmpeg
    try:
        import imageio_ffmpeg
        exe = imageio_ffmpeg.get_ffmpeg_exe()
        if exe and Path(exe).exists():
            return exe
    except Exception:
        pass
    return None


def get_yt_dlp_version() -> str:
    try:
        return yt_dlp.version.__version__
    except Exception:
        return "unknown"


def validate_public_or_demo_url(raw_url: str) -> str:
    url = raw_url.strip()
    if url.startswith("maxtube://demo/"):
        slug = url.replace("maxtube://demo/", "", 1).strip("/")
        if any(s["slug"] == slug for s in DEMO_SAMPLES):
            return url
        raise ValueError(f"Unknown demo sample '{slug}'")
    if url.startswith("maxtube://playlist/demo"):
        return url

    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("Please enter a valid http:// or https:// media URL (or maxtube://demo/... sample).")

    hostname = (parsed.hostname or "").lower()
    if not hostname:
        raise ValueError("URL is missing a hostname.")

    # Allow internal self-hosted demo URLs only when explicitly routed through maxtube://demo/
    if hostname in {"localhost", "127.0.0.1", "0.0.0.0", "::1"} or hostname.endswith(".local"):
        raise ValueError("Localhost and private network URLs are blocked for security.")

    try:
        infos = socket.getaddrinfo(hostname, None)
        for info in infos:
            ip_str = info[4][0]
            ip_obj = ipaddress.ip_address(ip_str)
            if (
                ip_obj.is_private
                or ip_obj.is_loopback
                or ip_obj.is_link_local
                or ip_obj.is_multicast
                or ip_obj.is_reserved
            ):
                raise ValueError("Private or internal IP addresses are not permitted.")
    except socket.gaierror:
        # Let yt-dlp report DNS errors clearly if unreachable
        pass

    return url


def _demo_sample_meta(slug: str) -> Optional[Dict[str, Any]]:
    for sample in DEMO_SAMPLES:
        if sample["slug"] == slug:
            return sample
    return None


def _build_demo_formats(slug: str) -> List[FormatOption]:
    sample = _demo_sample_meta(slug) or DEMO_SAMPLES[0]
    dur = float(sample["duration_seconds"])
    return [
        FormatOption(
            format_id="demo-2160p-mp4",
            ext="mp4",
            media_type="video",
            quality_label="2160p (4K)",
            resolution="3840x2160",
            fps=30,
            vcodec="h264",
            acodec="aac",
            filesize_approx=int(dur * 650_000),
            note="Demo 4K UHD MP4",
        ),
        FormatOption(
            format_id="demo-1080p-mp4",
            ext="mp4",
            media_type="video",
            quality_label="1080p (FHD)",
            resolution="1920x1080",
            fps=30,
            vcodec="h264",
            acodec="aac",
            filesize_approx=int(dur * 280_000),
            note="Recommended MP4",
        ),
        FormatOption(
            format_id="demo-720p-mp4",
            ext="mp4",
            media_type="video",
            quality_label="720p (HD)",
            resolution="1280x720",
            fps=30,
            vcodec="h264",
            acodec="aac",
            filesize_approx=int(dur * 140_000),
            note="Fast Mobile MP4",
        ),
        FormatOption(
            format_id="demo-1080p-webm",
            ext="webm",
            media_type="video",
            quality_label="1080p (WEBM)",
            resolution="1920x1080",
            fps=30,
            vcodec="vp9",
            acodec="opus",
            filesize_approx=int(dur * 220_000),
            note="Open WebM VP9",
        ),
        FormatOption(
            format_id="demo-mp3-320",
            ext="mp3",
            media_type="audio",
            quality_label="320 kbps MP3",
            vcodec="none",
            acodec="mp3",
            filesize_approx=int(dur * 40_000),
            note="High-quality MP3",
        ),
        FormatOption(
            format_id="demo-m4a-256",
            ext="m4a",
            media_type="audio",
            quality_label="256 kbps M4A",
            vcodec="none",
            acodec="aac",
            filesize_approx=int(dur * 32_000),
            note="Apple/Mobile AAC",
        ),
        FormatOption(
            format_id="demo-opus-160",
            ext="opus",
            media_type="audio",
            quality_label="160 kbps OPUS",
            vcodec="none",
            acodec="opus",
            filesize_approx=int(dur * 20_000),
            note="Compact Opus Audio",
        ),
    ]


def inspect_media_url(raw_url: str) -> InspectResponse:
    url = validate_public_or_demo_url(raw_url)
    if url.startswith("maxtube://demo/"):
        slug = url.replace("maxtube://demo/", "", 1).strip("/")
        sample = _demo_sample_meta(slug)
        if not sample:
            raise ValueError("Demo sample not found")
        return InspectResponse(
            source_url=url,
            extractor="maxtube:authorized-demo",
            media_id=slug,
            title=sample["title"],
            uploader=sample["uploader"],
            duration_seconds=float(sample["duration_seconds"]),
            thumbnail_url=None,
            description=sample["description"],
            is_demo=True,
            is_playlist=False,
            formats=_build_demo_formats(slug),
            recommended_video_formats=["mp4", "webm"],
            recommended_audio_formats=["mp3", "m4a", "opus"],
        )

    ydl_opts: Dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "skip_download": True,
        "extract_flat": False,
        "socket_timeout": 20,
    }
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=False)
    except yt_dlp.utils.DownloadError as exc:
        msg = str(exc)
        lowered = msg.lower()
        if "drm" in lowered:
            raise ValueError("This media is DRM-protected and cannot be downloaded by MaxTube.")
        if "sign in" in lowered or "login" in lowered or "private" in lowered or "cookies" in lowered:
            raise ValueError("This media requires authentication or is restricted by the source platform.")
        raise ValueError(f"Could not inspect URL: {msg}")

    if not info:
        raise ValueError("No media metadata found at that URL.")

    raw_formats = info.get("formats") or []
    formats: List[FormatOption] = []
    seen_labels = set()

    for f in raw_formats:
        ext = (f.get("ext") or "").lower()
        vcodec = f.get("vcodec") or "none"
        acodec = f.get("acodec") or "none"
        height = f.get("height")
        abr = f.get("abr")
        fps = f.get("fps")
        filesize = f.get("filesize") or f.get("filesize_approx")

        if vcodec != "none" and height:
            label = f"{height}p"
            key = ("video", ext, label)
            if key in seen_labels:
                continue
            seen_labels.add(key)
            formats.append(
                FormatOption(
                    format_id=str(f.get("format_id", label)),
                    ext=ext or "mp4",
                    media_type="video",
                    quality_label=f"{height}p{' 60fps' if fps and fps >= 50 else ''}",
                    resolution=f"{f.get('width') or '?'}x{height}",
                    fps=int(fps) if fps else None,
                    vcodec=vcodec,
                    acodec=acodec,
                    filesize_approx=int(filesize) if filesize else None,
                    note=f.get("format_note"),
                )
            )
        elif acodec != "none" and vcodec == "none":
            kbps = int(abr) if abr else 128
            label = f"{kbps} kbps {ext.upper()}"
            key = ("audio", ext, kbps)
            if key in seen_labels:
                continue
            seen_labels.add(key)
            formats.append(
                FormatOption(
                    format_id=str(f.get("format_id", "bestaudio")),
                    ext=ext or "m4a",
                    media_type="audio",
                    quality_label=label,
                    vcodec="none",
                    acodec=acodec,
                    filesize_approx=int(filesize) if filesize else None,
                    note=f.get("format_note"),
                )
            )

    if not formats:
        # Direct media file URL fallback (e.g. .mp4/.webm/.mp3 link)
        ext = (info.get("ext") or "mp4").lower()
        is_audio = ext in AUDIO_FORMATS
        formats.append(
            FormatOption(
                format_id=str(info.get("format_id") or "best"),
                ext=ext,
                media_type="audio" if is_audio else "video",
                quality_label="Original Stream",
                resolution=f"{info.get('width')}x{info.get('height')}" if info.get("height") else None,
                vcodec=info.get("vcodec"),
                acodec=info.get("acodec"),
                filesize_approx=info.get("filesize") or info.get("filesize_approx"),
                note="Direct stream",
            )
        )

    # Sort video formats descending by resolution height
    def sort_key(opt: FormatOption):
        m = re.match(r"(\d+)", opt.quality_label)
        num = int(m.group(1)) if m else 0
        return (0 if opt.media_type == "video" else 1, -num)

    formats.sort(key=sort_key)

    return InspectResponse(
        source_url=url,
        extractor=str(info.get("extractor_key") or info.get("extractor") or "web"),
        media_id=str(info.get("id") or "media"),
        title=str(info.get("title") or "Untitled Media")[:300],
        uploader=str(info.get("uploader") or info.get("channel") or "Public Source")[:200],
        duration_seconds=float(info.get("duration") or 0.0),
        thumbnail_url=info.get("thumbnail"),
        description=(info.get("description") or "")[:500] or None,
        is_demo=False,
        is_playlist=info.get("_type") == "playlist",
        formats=formats[:30],
        recommended_video_formats=["mp4", "webm"],
        recommended_audio_formats=["mp3", "m4a", "opus"],
    )


def inspect_playlist_url(raw_url: str) -> PlaylistInspectResponse:
    url = validate_public_or_demo_url(raw_url)
    if url.startswith("maxtube://playlist/demo") or url.startswith("maxtube://demo/"):
        items = [
            PlaylistItem(
                index=idx + 1,
                id=s["slug"],
                title=s["title"],
                url=f"maxtube://demo/{s['slug']}",
                uploader=s["uploader"],
                duration_seconds=float(s["duration_seconds"]),
            )
            for idx, s in enumerate(DEMO_SAMPLES)
        ]
        return PlaylistInspectResponse(
            source_url="maxtube://playlist/demo",
            title="MaxTube Authorized Starter Collection",
            uploader="MaxTube Studio",
            item_count=len(items),
            is_demo=True,
            items=items,
        )

    ydl_opts: Dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "extract_flat": "in_playlist",
        "playlistend": 30,
        "socket_timeout": 20,
    }
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=False)
    except yt_dlp.utils.DownloadError as exc:
        raise ValueError(f"Could not inspect playlist: {exc}")

    entries = info.get("entries") if info else None
    if not entries:
        # Single video fallback wrapped as a 1-item batch
        single = inspect_media_url(url)
        return PlaylistInspectResponse(
            source_url=url,
            title=single.title,
            uploader=single.uploader,
            item_count=1,
            is_demo=False,
            items=[
                PlaylistItem(
                    index=1,
                    id=single.media_id,
                    title=single.title,
                    url=single.source_url,
                    uploader=single.uploader,
                    duration_seconds=single.duration_seconds,
                    thumbnail_url=single.thumbnail_url,
                )
            ],
        )

    items: List[PlaylistItem] = []
    for idx, entry in enumerate(entries[:30]):
        if not entry:
            continue
        item_url = entry.get("webpage_url") or entry.get("url") or url
        if not str(item_url).startswith("http") and info.get("webpage_url"):
            item_url = str(info["webpage_url"])
        items.append(
            PlaylistItem(
                index=idx + 1,
                id=str(entry.get("id") or f"item-{idx + 1}"),
                title=str(entry.get("title") or f"Track {idx + 1}")[:300],
                url=str(item_url),
                uploader=str(entry.get("uploader") or info.get("uploader") or "Public Source")[:200],
                duration_seconds=float(entry.get("duration") or 0.0),
                thumbnail_url=entry.get("thumbnail"),
            )
        )

    return PlaylistInspectResponse(
        source_url=url,
        title=str(info.get("title") or "Playlist Batch")[:300],
        uploader=str(info.get("uploader") or "Public Source")[:200],
        item_count=len(items),
        is_demo=False,
        items=items,
    )


def _quality_height(quality: str) -> Optional[int]:
    m = re.search(r"(\d{3,4})", quality or "")
    return int(m.group(1)) if m else None


def _synthesize_demo_media(
    slug: str,
    job_id: str,
    media_type: str,
    target_format: TargetFormat,
    quality: str,
    on_progress: Callable[[float, float, Optional[float], int, Optional[int]], None],
    is_canceled: Callable[[], bool],
) -> tuple[Path, float]:
    ffmpeg_exe = find_ffmpeg_executable()
    if not ffmpeg_exe:
        raise RuntimeError("FFmpeg executable not found on server.")

    sample = _demo_sample_meta(slug) or DEMO_SAMPLES[0]
    duration = float(sample["duration_seconds"])
    out_path = MEDIA_ROOT / f"maxtube_{job_id}.{target_format}"
    tmp_path = MEDIA_ROOT / f"maxtube_{job_id}.part.{target_format}"

    height = _quality_height(quality) or 720
    # Cap demo synthesis resolution for fast responsive Cloud Run execution while honoring aspect
    render_h = min(height, 1080)
    render_w = int(render_h * 16 / 9)
    if render_w % 2 != 0:
        render_w += 1
    if render_h % 2 != 0:
        render_h += 1

    freq_map = {
        "liquid-neon-reel": 220,
        "ambient-pulse-mix": 293,
        "urban-motion-clip": 330,
    }
    base_freq = freq_map.get(slug, 240)

    if media_type == "audio" or target_format in AUDIO_FORMATS:
        audio_input = (
            f"aevalsrc=0.35*sin(2*PI*{base_freq}*t)+0.18*sin(2*PI*{base_freq*1.5}*t)"
            f"+0.1*sin(2*PI*2*t)*sin(2*PI*{base_freq*2}*t):s=44100:d={duration}"
        )
        codec_args: List[str]
        if target_format == "mp3":
            codec_args = ["-c:a", "libmp3lame", "-b:a", "192k"]
        elif target_format == "m4a":
            codec_args = ["-c:a", "aac", "-b:a", "192k"]
        else:
            codec_args = ["-c:a", "libopus", "-b:a", "128k"]

        cmd = [
            ffmpeg_exe,
            "-y",
            "-f",
            "lavfi",
            "-i",
            audio_input,
            *codec_args,
            "-progress",
            "pipe:1",
            "-nostats",
            str(tmp_path),
        ]
    else:
        video_input = f"testsrc2=size={render_w}x{render_h}:rate=24:duration={duration}"
        audio_input = (
            f"aevalsrc=0.3*sin(2*PI*{base_freq}*t)+0.15*sin(2*PI*{base_freq*1.25}*t):s=44100:d={duration}"
        )
        if target_format == "webm":
            codec_args = ["-c:v", "libvpx", "-b:v", "900k", "-deadline", "realtime", "-c:a", "libopus"]
        else:
            codec_args = ["-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart"]

        cmd = [
            ffmpeg_exe,
            "-y",
            "-f",
            "lavfi",
            "-i",
            video_input,
            "-f",
            "lavfi",
            "-i",
            audio_input,
            *codec_args,
            "-progress",
            "pipe:1",
            "-nostats",
            str(tmp_path),
        ]

    start_time = time.monotonic()
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)

    try:
        assert proc.stdout is not None
        out_time_us = 0
        for line in proc.stdout:
            if is_canceled():
                proc.terminate()
                tmp_path.unlink(missing_ok=True)
                raise RuntimeError("Job canceled by user")
            line = line.strip()
            if line.startswith("out_time_us="):
                try:
                    out_time_us = int(line.split("=", 1)[1])
                    pct = min(98.0, max(5.0, (out_time_us / (duration * 1_000_000.0)) * 100.0))
                    elapsed = max(0.1, time.monotonic() - start_time)
                    current_bytes = tmp_path.stat().st_size if tmp_path.exists() else 0
                    speed = current_bytes / elapsed
                    eta = max(0.0, (100.0 - pct) / max(pct, 1.0) * elapsed)
                    on_progress(pct, speed, eta, current_bytes, None)
                except ValueError:
                    pass
        ret = proc.wait()
        if ret != 0:
            stderr = proc.stderr.read() if proc.stderr else ""
            raise RuntimeError(f"FFmpeg synthesis failed ({ret}): {stderr[-300:]}")
    finally:
        if proc.poll() is None:
            proc.kill()

    tmp_path.replace(out_path)
    final_size = out_path.stat().st_size
    on_progress(100.0, 0.0, 0.0, final_size, final_size)
    return out_path, duration


def execute_media_download(
    job_id: str,
    raw_url: str,
    media_type: str,
    target_format: TargetFormat,
    quality: str,
    format_id: Optional[str],
    on_stage: Callable[[str], None],
    on_progress: Callable[[float, float, Optional[float], int, Optional[int]], None],
    is_canceled: Callable[[], bool],
) -> tuple[Path, float, Optional[str], Optional[str]]:
    url = validate_public_or_demo_url(raw_url)
    MEDIA_ROOT.mkdir(parents=True, exist_ok=True)

    if url.startswith("maxtube://demo/"):
        slug = url.replace("maxtube://demo/", "", 1).strip("/")
        on_stage("extracting")
        time.sleep(0.25)
        if is_canceled():
            raise RuntimeError("Job canceled by user")
        on_stage("converting")
        out_path, duration = _synthesize_demo_media(
            slug=slug,
            job_id=job_id,
            media_type=media_type,
            target_format=target_format,
            quality=quality,
            on_progress=on_progress,
            is_canceled=is_canceled,
        )
        sample = _demo_sample_meta(slug)
        return out_path, duration, sample["title"] if sample else None, sample["uploader"] if sample else None

    ffmpeg_exe = find_ffmpeg_executable()
    out_template = str(MEDIA_ROOT / f"maxtube_{job_id}.%(ext)s")

    def hook(d: Dict[str, Any]) -> None:
        if is_canceled():
            raise yt_dlp.utils.DownloadCancelled("Canceled by user")
        status = d.get("status")
        if status == "downloading":
            downloaded = int(d.get("downloaded_bytes") or 0)
            total = d.get("total_bytes") or d.get("total_bytes_estimate")
            total_int = int(total) if total else None
            pct = (downloaded / total_int * 90.0) if total_int and total_int > 0 else 25.0
            speed = float(d.get("speed") or 0.0)
            eta = float(d["eta"]) if d.get("eta") is not None else None
            on_progress(min(92.0, pct), speed, eta, downloaded, total_int)
        elif status == "finished":
            on_stage("converting")
            downloaded = int(d.get("total_bytes") or d.get("downloaded_bytes") or 0)
            on_progress(94.0, 0.0, 1.0, downloaded, downloaded or None)

    ydl_opts: Dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "outtmpl": out_template,
        "progress_hooks": [hook],
        "socket_timeout": 30,
        "retries": 2,
    }
    if ffmpeg_exe:
        ydl_opts["ffmpeg_location"] = ffmpeg_exe

    if media_type == "audio" or target_format in AUDIO_FORMATS:
        ydl_opts["format"] = format_id or "bestaudio/best"
        ydl_opts["postprocessors"] = [
            {
                "key": "FFmpegExtractAudio",
                "preferredcodec": target_format,
                "preferredquality": "192" if target_format == "mp3" else "0",
            }
        ]
    else:
        height = _quality_height(quality)
        if format_id and format_id != "best":
            ydl_opts["format"] = f"{format_id}+bestaudio/best"
        elif height:
            ydl_opts["format"] = (
                f"bestvideo[height<={height}][ext={target_format}]+bestaudio/"
                f"bestvideo[height<={height}]+bestaudio/best[height<={height}]/best"
            )
        else:
            ydl_opts["format"] = "bestvideo+bestaudio/best"
        ydl_opts["merge_output_format"] = target_format

    on_stage("extracting")
    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(url, download=True)

    # Locate produced output file
    expected = MEDIA_ROOT / f"maxtube_{job_id}.{target_format}"
    if not expected.exists():
        matches = sorted(MEDIA_ROOT.glob(f"maxtube_{job_id}.*"), key=lambda p: p.stat().st_mtime, reverse=True)
        matches = [m for m in matches if not m.name.endswith(".part")]
        if not matches:
            raise RuntimeError("Download finished but output file was not created.")
        expected = matches[0]

    final_size = expected.stat().st_size
    on_progress(100.0, 0.0, 0.0, final_size, final_size)
    duration = float(info.get("duration") or 0.0) if info else 0.0
    title = str(info.get("title") or "")[:300] if info else None
    uploader = str(info.get("uploader") or info.get("channel") or "")[:200] if info else None
    return expected, duration, title or None, uploader or None
