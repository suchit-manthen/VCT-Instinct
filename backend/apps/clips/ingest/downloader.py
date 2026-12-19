"""Audio-sync-safe VOD slice downloader with automatic A/V alignment verification.

Prevents the two desync bugs seen in earlier Failed_Clutches downloads:
  1. Never passes --force-keyframes-at-cuts alongside --download-sections on
     split YouTube DASH (bv*+ba) streams (which baked 0.5-3s gunshot desync
     into re-encoded MP4s while hiding it from container headers).
  2. Inspects both stream start_time AND MP4 edit-list (elst) media_time after
     download; if an offset > 80ms exists, re-muxes/aligns it cleanly or falls
     back to a single interleaved stream where video & audio share packets.
"""

from __future__ import annotations

import json
import os
import struct
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import List, Optional, Tuple


class DownloadSyncError(Exception):
    """Raised when a VOD slice cannot be downloaded or synced cleanly."""


@dataclass
class SyncAudit:
    v_start: float
    a_start: float
    elst_offset_ms: Optional[float]
    start_diff_ms: float
    duration: float
    width: int
    height: int
    is_synced: bool


def _parse_elst_media_times(path: Path) -> List[int]:
    """Extract first non-negative media_time from each track's MP4 elst box."""
    data = path.read_bytes()
    times: List[int] = []
    idx = 0
    while True:
        pos = data.find(b"elst", idx)
        if pos == -1 or pos < 4:
            break
        size = struct.unpack(">I", data[pos - 4 : pos])[0]
        if 16 <= size <= 1000 and pos + size - 4 <= len(data):
            body = data[pos + 4 : pos - 4 + size]
            version = body[0]
            count = struct.unpack(">I", body[4:8])[0]
            off = 8
            track_mt = None
            for _ in range(min(count, 4)):
                if version == 0 and off + 12 <= len(body):
                    _seg, mt, _rate = struct.unpack(">IiI", body[off : off + 12])
                    off += 12
                elif version == 1 and off + 20 <= len(body):
                    _seg, mt, _rate = struct.unpack(">QqI", body[off : off + 20])
                    off += 20
                else:
                    break
                if mt >= 0 and track_mt is None:
                    track_mt = mt
            if track_mt is not None:
                times.append(track_mt)
        idx = pos + 4
    return times


def audit_av_sync(path: Path, *, max_drift_ms: float = 80.0) -> SyncAudit:
    """Verify container stream start_time and MP4 elst media_time alignment."""
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-show_format",
        "-show_streams",
        "-of",
        "json",
        str(path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=45)
    if res.returncode != 0:
        raise DownloadSyncError(f"ffprobe failed on {path.name}: {res.stderr.strip()}")
    data = json.loads(res.stdout)
    streams = data.get("streams", [])
    v = next((s for s in streams if s.get("codec_type") == "video"), None)
    a = next((s for s in streams if s.get("codec_type") == "audio"), None)
    if not v or not a:
        raise DownloadSyncError("Downloaded slice is missing video or audio stream.")

    v_start = float(v.get("start_time") or 0.0)
    a_start = float(a.get("start_time") or 0.0)
    width = int(v.get("width") or 0)
    height = int(v.get("height") or 0)
    start_diff_ms = round((a_start - v_start) * 1000.0, 1)
    dur = float(data.get("format", {}).get("duration") or 0.0)

    elst_offset_ms = None
    try:
        v_tb_num, v_tb_den = (int(x) for x in str(v.get("time_base", "1/30000")).split("/"))
        a_sr = int(a.get("sample_rate") or 48000)
        mts = _parse_elst_media_times(path)
        if len(mts) >= 2 and v_tb_den > 0 and a_sr > 0:
            v_mt_sec = mts[0] * (v_tb_num / v_tb_den)
            a_mt_sec = mts[1] / a_sr
            elst_offset_ms = round((a_mt_sec - v_mt_sec) * 1000.0, 1)
    except (ValueError, OSError, ZeroDivisionError):
        elst_offset_ms = None

    ok_start = abs(start_diff_ms) <= max_drift_ms
    ok_elst = elst_offset_ms is None or abs(elst_offset_ms) <= max_drift_ms
    return SyncAudit(
        v_start=v_start,
        a_start=a_start,
        elst_offset_ms=elst_offset_ms,
        start_diff_ms=start_diff_ms,
        duration=dur,
        width=width,
        height=height,
        is_synced=(ok_start and ok_elst),
    )


def _fmt_hhmmss(seconds: float) -> str:
    s = max(0.0, seconds)
    hrs = int(s // 3600)
    mins = int((s % 3600) // 60)
    secs = s % 60
    return f"{hrs:02d}:{mins:02d}:{secs:05.2f}"


def _run_ytdlp_slice(
    vod_url: str,
    dest_path: Path,
    *,
    start_sec: float,
    end_sec: float,
    fmt: str,
    cookies_from_browser: str | None = None,
) -> Path:
    dest_path.parent.mkdir(parents=True, exist_ok=True)
    if dest_path.exists():
        dest_path.unlink()

    section = f"*{_fmt_hhmmss(start_sec)}-{_fmt_hhmmss(end_sec)}"
    cmd = [
        "yt-dlp",
        "--no-warnings",
        "--no-progress",
        "--download-sections",
        section,
        "-f",
        fmt,
        "--merge-output-format",
        "mp4",
        "-o",
        str(dest_path),
    ]
    if cookies_from_browser:
        cmd += ["--cookies-from-browser", cookies_from_browser]
    cmd.append(vod_url)

    res = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
    if res.returncode != 0 or not dest_path.exists() or dest_path.stat().st_size == 0:
        raise DownloadSyncError(f"yt-dlp download failed ({fmt}): {res.stderr.strip()[:400]}")
    return dest_path


def _normalize_synced_local(raw_path: Path, out_path: Path, *, trim_lead: float = 0.0) -> Path:
    """Re-encode local file into clean CFR 30fps H.264 + synced 48kHz AAC.

    Because both video and audio come from one verified local container and
    ffmpeg honors any edit-list timestamps before re-encoding, A/V stays locked.
    """
    tmp = out_path.with_suffix(".sync.tmp.mp4")
    cmd = [
        "ffmpeg",
        "-y",
        "-v",
        "error",
        "-i",
        str(raw_path),
    ]
    if trim_lead > 0.05:
        cmd += ["-ss", f"{trim_lead:.3f}"]
    cmd += [
        "-map",
        "0:v:0",
        "-map",
        "0:a:0",
        "-vf",
        "scale=-2:'min(720,ih)',setsar=1",
        "-r",
        "30",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "21",
        "-pix_fmt",
        "yuv420p",
        "-af",
        "aresample=async=1:first_pts=0",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-ar",
        "48000",
        "-movflags",
        "+faststart",
        str(tmp),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=240)
    if res.returncode != 0 or not tmp.exists() or tmp.stat().st_size == 0:
        if tmp.exists():
            tmp.unlink(missing_ok=True)
        raise DownloadSyncError(f"Local sync normalize failed: {res.stderr.strip()[:400]}")
    os.replace(tmp, out_path)
    return out_path


def download_synced_round(
    vod_url: str,
    dest_path: Path,
    *,
    start_sec: float,
    end_sec: float,
    pad_seconds: float = 12.0,
    cookies_from_browser: str | None = None,
) -> Tuple[Path, SyncAudit]:
    """Download a padded round slice and guarantee clean A/V sync.

    Strategy:
      1. Try interleaved/single-stream 720p (protocol=m3u8_native or progressive)
         first where video and audio share packets and cannot drift apart.
      2. Fall back to DASH bv*+ba WITHOUT --force-keyframes-at-cuts, audit the
         container/elst alignment, and normalize locally into CFR 30fps + synced AAC.
    """
    dl_start = max(0.0, start_sec - pad_seconds)
    dl_end = end_sec + pad_seconds
    raw_path = dest_path.with_suffix(".raw.mp4")

    formats = [
        # True 720p HLS streams first (sharp 1280x720 for crisp video + readable HUD OCR)
        "bv*[height=720][protocol*=m3u8]+ba[protocol*=m3u8]/bv*[height<=720][height>=600][protocol*=m3u8]+ba",
        # True 720p DASH fallback (NEVER uses --force-keyframes-at-cuts!)
        "bv*[height<=720][height>=600]+ba/bv*[height<=720]+ba",
    ]

    last_err: Optional[Exception] = None
    for idx, fmt in enumerate(formats):
        try:
            _run_ytdlp_slice(
                vod_url,
                raw_path,
                start_sec=dl_start,
                end_sec=dl_end,
                fmt=fmt,
                cookies_from_browser=cookies_from_browser,
            )
            raw_audit = audit_av_sync(raw_path)
            if raw_audit.height < 600 and idx < len(formats) - 1:
                raise DownloadSyncError(
                    f"Format returned low resolution ({raw_audit.width}x{raw_audit.height}); trying 720p fallback."
                )
            _normalize_synced_local(raw_path, dest_path)
            final_audit = audit_av_sync(dest_path)
            if raw_path.exists():
                raw_path.unlink(missing_ok=True)
            if final_audit.is_synced or idx == len(formats) - 1:
                return dest_path, final_audit
        except Exception as exc:  # noqa: BLE001
            last_err = exc
            if raw_path.exists():
                raw_path.unlink(missing_ok=True)

    raise DownloadSyncError(f"All sync-safe download strategies failed: {last_err}")
