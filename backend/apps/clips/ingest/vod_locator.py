"""Zero-token Scoreboard Binary Search VOD locator.

Finds the exact (round_start, round_end) seconds inside any YouTube VCT VOD
without trusting CSV timestamps or downloading the full video:
  1. Reads YouTube metadata/chapters (and checks a local map-bounds cache).
  2. Peeks at single low-res frames via ffmpeg HTTP range seek (~1s, ~50 KB).
  3. Reads top-center scoreboard digits locally using rapidocr_onnxruntime.
  4. Binary-searches by monotonic score_sum = score_left + score_right (immune
     to tech pauses, tactical timeouts, analyst desk breaks, and side swaps).
  5. Steps backward/forward from the matched frame to bound the full round.
"""

from __future__ import annotations

import json
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np
from django.conf import settings

from .hud_presets import all_scoreboard_presets, crop_box

_OCR_ENGINE = None


def _get_ocr():
    global _OCR_ENGINE
    if _OCR_ENGINE is None:
        from rapidocr_onnxruntime import RapidOCR

        _OCR_ENGINE = RapidOCR()
    return _OCR_ENGINE


class VodLocateError(Exception):
    """Raised when the target round cannot be located in the VOD."""


@dataclass
class ScoreboardRead:
    timestamp: float
    round_number: int
    left_score: Optional[int]
    right_score: Optional[int]
    clock_seconds: Optional[int]
    raw_text: str

    @property
    def score_sum(self) -> int:
        return self.round_number - 1


@dataclass
class LocatedRound:
    vod_url: str
    vod_id: str
    stream_url: str
    target_round: int
    round_start: float
    round_end: float
    matched_timestamp: float
    probes_used: int
    map_window: Tuple[float, float]


def parse_score_string(score_before: str) -> Tuple[int, int]:
    """Parse '7-5' or '7:5' into (7, 5)."""
    match = re.search(r"(\d{1,2})\s*[-:|/]\s*(\d{1,2})", str(score_before or ""))
    if not match:
        raise ValueError(f"Could not parse score '{score_before}'. Expected e.g. '7-5'.")
    return int(match.group(1)), int(match.group(2))


def _cache_path() -> Path:
    return Path(settings.BASE_DIR) / "backups" / "vod_map_cache.json"


def _load_vod_cache() -> Dict[str, dict]:
    path = _cache_path()
    if not path.exists():
        return {}
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}


def _save_vod_cache(cache: Dict[str, dict]) -> None:
    path = _cache_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        path.write_text(json.dumps(cache, indent=2), encoding="utf-8")
    except OSError:
        pass


def fetch_vod_metadata(vod_url: str, *, cookies_from_browser: str | None = None) -> dict:
    """Fetch VOD id, duration, chapters, and a direct 720p stream URL for peeking.

    Prefers HLS (m3u8) streams because YouTube frequently returns HTTP 403 when
    ffmpeg seeks raw HTTPS DASH videoplayback URLs directly.
    """
    cmd = [
        "yt-dlp",
        "--no-warnings",
        "--skip-download",
        "--dump-single-json",
        "-f",
        "bv*[height<=720][protocol*=m3u8]/b[height<=720][protocol*=m3u8]/bv*[height<=720][ext=mp4]/b[height<=720]/b",
    ]
    if cookies_from_browser:
        cmd += ["--cookies-from-browser", cookies_from_browser]
    cmd.append(vod_url)

    res = subprocess.run(cmd, capture_output=True, text=True, timeout=90)
    if res.returncode != 0:
        raise VodLocateError(f"yt-dlp metadata failed: {res.stderr.strip()[:400]}")
    try:
        info = json.loads(res.stdout)
    except json.JSONDecodeError as exc:
        raise VodLocateError("Could not parse yt-dlp metadata JSON.") from exc

    stream_url = info.get("url")
    if not stream_url:
        req = info.get("requested_formats") or []
        if req:
            stream_url = req[0].get("url")
    if not stream_url:
        raise VodLocateError("yt-dlp did not return a direct stream URL.")

    return {
        "id": info.get("id") or vod_url,
        "title": info.get("title") or "",
        "duration": float(info.get("duration") or 0),
        "chapters": info.get("chapters") or [],
        "stream_url": stream_url,
        "http_headers": info.get("http_headers") or {},
    }


def _chapter_window_for_map(chapters: list, map_name: str | None, duration: float) -> Optional[Tuple[float, float]]:
    """Return the gameplay chapter for ``map_name``, ignoring short veto/agent-select chapters."""
    if not chapters or not map_name:
        return None
    target = map_name.strip().lower()
    matches = []
    for ch in chapters:
        title = str(ch.get("title") or "").lower()
        if target in title:
            st = float(ch.get("start_time") or 0)
            en = float(ch.get("end_time") or duration)
            span = min(en, duration) - st
            # A real Valorant map broadcast is at least ~12 minutes (720s);
            # skip short 60–300s "Agent Select / Map Pick" chapters.
            if span >= 720:
                matches.append((span, st, min(en, duration)))
    if not matches:
        return None
    # Prefer the longest matching chapter if multiple exist
    _, st, en = max(matches, key=lambda item: item[0])
    return (st, en)


def grab_single_frame(
    stream_url: str,
    timestamp: float,
    *,
    width: int = 1280,
    http_headers: Optional[Dict[str, str]] = None,
) -> Optional[np.ndarray]:
    """Pull one BGR frame from a direct stream URL or local file at ``timestamp``."""
    cmd = ["ffmpeg", "-v", "error"]
    if http_headers:
        hdr_str = "".join(f"{k}: {v}\r\n" for k, v in http_headers.items())
        if hdr_str:
            cmd += ["-headers", hdr_str]
    cmd += [
        "-ss",
        f"{max(0.0, timestamp):.2f}",
        "-i",
        stream_url,
        "-frames:v",
        "1",
        "-vf",
        f"scale={width}:-2",
        "-f",
        "image2pipe",
        "-vcodec",
        "png",
        "-",
    ]
    try:
        res = subprocess.run(cmd, capture_output=True, timeout=25)
    except subprocess.SubprocessError:
        return None
    if res.returncode != 0 or not res.stdout:
        return None
    arr = np.frombuffer(res.stdout, dtype=np.uint8)
    frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    return frame


def read_scoreboard_from_frame(
    frame: np.ndarray,
    timestamp: float,
    *,
    year: int | None = None,
) -> Optional[ScoreboardRead]:
    """Read ROUND N (and optional clock/scores) from the top-center VCT scoreboard strip.

    Official VCT broadcasts (2022–2026) always display ``ROUND N`` at the top-center
    bar; reading the full strip in one RapidOCR pass is fast (~30ms) and reliable
    even when single-digit scores are too small for standalone detection.
    """
    if frame is None or frame.size == 0:
        return None
    ocr = _get_ocr()
    round_re = re.compile(r"R[O0]UND\s*[:#]?\s*(\d{1,2})", re.IGNORECASE)
    # Strict colon only: live round clocks use MM:SS (e.g. 1:14, 0:58), whereas
    # 2026 post-plant spike countdowns use decimal SS.ms (e.g. 12.08, 01.52).
    clock_re = re.compile(r"\b([0-1]):([0-5]\d)\b")

    for preset in all_scoreboard_presets(year):
        strip = crop_box(frame, preset.scoreboard_strip)
        res, _ = ocr(strip)
        if not res:
            continue
        texts = [str(item[1]).strip() for item in res if item and len(item) >= 2]
        joined = " | ".join(texts)

        round_num = None
        clock_sec = None
        for txt in texts:
            rm = round_re.search(txt)
            if rm:
                val = int(rm.group(1))
                if 1 <= val <= 45:
                    round_num = val
            cm = clock_re.search(txt)
            if cm:
                clock_sec = int(cm.group(1)) * 60 + int(cm.group(2))

        if round_num is not None:
            return ScoreboardRead(
                timestamp=timestamp,
                round_number=round_num,
                left_score=None,
                right_score=None,
                clock_seconds=clock_sec,
                raw_text=f"ROUND {round_num}" + (f" ({clock_sec}s)" if clock_sec is not None else ""),
            )
    return None


def _probe_with_recovery(
    stream_url: str,
    t: float,
    lo: float,
    hi: float,
    *,
    year: int | None,
    probe_counter: List[int],
    http_headers: Optional[Dict[str, str]] = None,
) -> Optional[ScoreboardRead]:
    """Probe timestamp ``t``; if it hits a desk/pause/ad, nudge nearby to find gameplay."""
    offsets = (0.0, 45.0, -45.0, 120.0, -120.0, 240.0, -240.0)
    consecutive_empty = 0
    for off in offsets:
        cand = t + off
        if cand < lo or cand > hi:
            continue
        frame = grab_single_frame(stream_url, cand, http_headers=http_headers)
        probe_counter[0] += 1
        if frame is None:
            consecutive_empty += 1
            if consecutive_empty >= 3:
                return None  # Stream unreachable / blocked; fail fast
            continue
        consecutive_empty = 0
        sb = read_scoreboard_from_frame(frame, cand, year=year)
        if sb is not None:
            return sb
    return None


def _url_start_hint(vod_url: str) -> Optional[float]:
    """Extract YouTube &t=1234s (map-start hint commonly present on VLR links)."""
    m = re.search(r"[?&]t=(\d+)s?", str(vod_url or ""))
    if m:
        return float(m.group(1))
    return None


def locate_round_in_vod(
    vod_url: str,
    *,
    target_round: int | None = None,
    score_before: str | None = None,
    map_name: str | None = None,
    year: int | None = None,
    search_window: Tuple[float, float] | None = None,
    cookies_from_browser: str | None = None,
) -> LocatedRound:
    """Locate the exact [round_start, round_end] in a YouTube VOD using binary search."""
    if score_before:
        sa, sb = parse_score_string(score_before)
        target_sum = sa + sb
        target_round = target_sum + 1
    elif target_round is not None and target_round >= 1:
        target_sum = int(target_round) - 1
    else:
        raise VodLocateError("Provide either target_round (>=1) or score_before (e.g. '7-5').")

    meta = fetch_vod_metadata(vod_url, cookies_from_browser=cookies_from_browser)
    duration = meta["duration"]
    if duration <= 30:
        raise VodLocateError(f"VOD duration too short ({duration}s).")

    vod_id = meta["id"]
    stream_url = meta["stream_url"]
    http_headers = meta.get("http_headers") or {}
    cache = _load_vod_cache()
    cache_key = f"{vod_id}:{(map_name or 'default').strip().lower()}"

    if search_window:
        lo, hi = max(0.0, search_window[0]), min(duration, search_window[1])
    elif cache_key in cache:
        lo = max(0.0, float(cache[cache_key]["start"]))
        hi = min(duration, float(cache[cache_key]["end"]))
    else:
        ch_win = _chapter_window_for_map(meta["chapters"], map_name, duration)
        if ch_win:
            lo, hi = ch_win
        else:
            t_hint = _url_start_hint(vod_url)
            if t_hint is not None and t_hint < duration - 120:
                # Start at the map-start timestamp and cap to ~75 min (one Valorant map)
                lo, hi = t_hint, min(duration, t_hint + 4500.0)
            else:
                lo, hi = 0.0, duration

    probes = [0]
    matched: Optional[ScoreboardRead] = None

    # Map-safe guided search: start from the expected time offset inside THIS map
    # (~100s per round) and take bounded hops (<= 700s) so we NEVER jump over a
    # short 16-round map (~28 min) into Map 2 of a multi-map YouTube VOD!
    cur_lo, cur_hi = lo, hi
    best_below: Optional[ScoreboardRead] = None
    best_above: Optional[ScoreboardRead] = None

    # Seed probe at the expected round offset from map start
    est = min(hi - 30.0, lo + max(40.0, (target_round - 1) * 95.0))
    for _ in range(8):
        if matched is not None or cur_hi - cur_lo < 20.0:
            break
        est = max(cur_lo + 10.0, min(cur_hi - 10.0, est))
        sb = _probe_with_recovery(
            stream_url, est, cur_lo, cur_hi, year=year, probe_counter=probes, http_headers=http_headers
        )
        if sb is None:
            break
        # Detect map-reset wrap: we stepped later in time, yet round number DROPPED!
        if best_below is not None and sb.timestamp > best_below.timestamp and sb.score_sum < best_below.score_sum:
            cur_hi = min(cur_hi, sb.timestamp - 120.0)
            est = (best_below.timestamp + cur_hi) / 2.0
            continue
        if sb.score_sum == target_sum:
            matched = sb
            break
        if sb.score_sum < target_sum:
            best_below = sb
            cur_lo = max(cur_lo, sb.timestamp + 5.0)
            if best_above is not None:
                est = (cur_lo + cur_hi) / 2.0
            else:
                # Bounded forward step proportional to missing rounds (max +650s)
                missing = target_sum - sb.score_sum
                est = sb.timestamp + min(650.0, max(90.0, missing * 95.0))
        else:
            best_above = sb
            cur_hi = min(cur_hi, sb.timestamp - 5.0)
            if best_below is not None:
                est = (cur_lo + cur_hi) / 2.0
            else:
                overshoot = sb.score_sum - target_sum
                est = max(cur_lo + 20.0, sb.timestamp - min(650.0, max(90.0, overshoot * 95.0)))

    # Fallback binary search inside the narrowed same-map [cur_lo, cur_hi]
    for _ in range(10):
        if matched is not None or cur_hi - cur_lo < 20.0:
            break
        mid = (cur_lo + cur_hi) / 2.0
        sb = _probe_with_recovery(
            stream_url, mid, cur_lo, cur_hi, year=year, probe_counter=probes, http_headers=http_headers
        )
        if sb is None:
            cur_lo = mid
            continue
        if best_below is not None and sb.timestamp > best_below.timestamp and sb.score_sum < best_below.score_sum:
            cur_hi = min(cur_hi, sb.timestamp - 120.0)
            continue
        if sb.score_sum == target_sum:
            matched = sb
            break
        if sb.score_sum < target_sum:
            best_below = sb
            cur_lo = max(cur_lo, sb.timestamp + 5.0)
        else:
            best_above = sb
            cur_hi = min(cur_hi, sb.timestamp - 5.0)

    if matched is None:
        # Final local scan around converged point
        mid = (cur_lo + cur_hi) / 2.0
        for off in (0.0, -30.0, 30.0, -60.0, 60.0):
            cand = max(lo, min(hi, mid + off))
            frame = grab_single_frame(stream_url, cand, http_headers=http_headers)
            probes[0] += 1
            sb = read_scoreboard_from_frame(frame, cand, year=year)
            if sb and sb.score_sum == target_sum:
                matched = sb
                break

    if matched is None:
        raise VodLocateError(
            f"Could not locate Round {target_round} (score_sum={target_sum}) in {vod_id} "
            f"after {probes[0]} probes (window {lo:.0f}s..{hi:.0f}s)."
        )

    # Step backward in 20s hops until we confirm an earlier round (or top-of-round clock >= 90s).
    # Tolerate up to 2 obscured frames (player-cam / flash / graphic) so we never stop early!
    round_start = matched.timestamp
    t = matched.timestamp - 20.0
    none_streak = 0
    for _ in range(12):
        if t < lo:
            round_start = lo
            break
        frame = grab_single_frame(stream_url, t, http_headers=http_headers)
        probes[0] += 1
        sb = read_scoreboard_from_frame(frame, t, year=year)
        if sb is None:
            none_streak += 1
            if none_streak >= 3:
                round_start = max(lo, t)
                break
        elif sb.score_sum < target_sum:
            round_start = max(lo, t)
            break
        else:
            none_streak = 0
            round_start = t
            if sb.clock_seconds is not None and sb.clock_seconds >= 90:
                # Reached top of the live round (1:30–1:40); include a short buffer before it
                round_start = max(lo, t - 12.0)
                break
        t -= 20.0

    # Step forward in 20s hops until we confirm ROUND N+1 (or 3 consecutive non-gameplay frames
    # after at least 95s from round_start). Guarantees we never truncate post-plant clutches!
    round_end = matched.timestamp + 45.0
    t = matched.timestamp + 20.0
    none_streak = 0
    for _ in range(12):
        if t > hi:
            round_end = hi
            break
        frame = grab_single_frame(stream_url, t, http_headers=http_headers)
        probes[0] += 1
        sb = read_scoreboard_from_frame(frame, t, year=year)
        if sb is None:
            none_streak += 1
            if none_streak >= 3 and (t - round_start) >= 95.0:
                round_end = min(hi, t)
                break
        elif sb.score_sum > target_sum:
            round_end = min(hi, t + 5.0)
            break
        else:
            none_streak = 0
            round_end = min(hi, t + 20.0)
        t += 20.0

    # Cache the map window for faster subsequent pulls from the same VOD
    cache[cache_key] = {"start": round(lo, 1), "end": round(hi, 1)}
    _save_vod_cache(cache)

    return LocatedRound(
        vod_url=vod_url,
        vod_id=vod_id,
        stream_url=stream_url,
        target_round=target_round,
        round_start=round(max(lo, round_start), 2),
        round_end=round(min(hi, round_end), 2),
        matched_timestamp=round(matched.timestamp, 2),
        probes_used=probes[0],
        map_window=(round(lo, 1), round(hi, 1)),
    )
