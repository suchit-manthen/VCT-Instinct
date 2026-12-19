"""Offline content analysis for clutch clips.

This analyzer reads the actual media with ``ffmpeg``/``ffprobe`` and derives a
trim window from measured signals:

* ``silencedetect`` locates the quiet build-up / hiding before the clutch and the
  quiet post-round tail, which bracket the sustained engagement.
* ``scene`` detection counts hard transitions so we can avoid starting mid-cut.

No external API, no model weights and no fabricated scores. The reported
confidence is a heuristic computed from the detected silence geometry.
"""

from __future__ import annotations

import os
import re
import shutil
import subprocess

from django.conf import settings

from .base import AnalysisResult, AnalyzerError, AnalyzerUnavailable

DEFAULT_LEAD = 5.0
MIN_REVEAL = 1.0
SILENCE_NOISE = "-30dB"
SILENCE_MIN_DURATION = "0.35"

_SILENCE_START_RE = re.compile(r"silence_start:\s*(-?[0-9.]+)")
_SILENCE_END_RE = re.compile(r"silence_end:\s*(-?[0-9.]+)")
_PTS_TIME_RE = re.compile(r"pts_time:([0-9.]+)")


def _run(cmd, timeout):
    try:
        return subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        raise AnalyzerError(f"ffmpeg could not run: {exc.__class__.__name__}") from None


def probe_duration(path, timeout=60.0):
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=nw=1:nk=1",
        path,
    ]
    result = _run(cmd, timeout)
    try:
        return float(result.stdout.strip())
    except (TypeError, ValueError):
        return None


def parse_silences(stderr_text):
    """Return ``[(start, end), ...]`` from ``silencedetect`` output."""
    intervals = []
    start = None
    for line in (stderr_text or "").splitlines():
        start_match = _SILENCE_START_RE.search(line)
        if start_match:
            try:
                start = float(start_match.group(1))
            except ValueError:
                start = None
            continue
        end_match = _SILENCE_END_RE.search(line)
        if end_match and start is not None:
            try:
                end = float(end_match.group(1))
            except ValueError:
                continue
            if end > start:
                intervals.append((max(0.0, start), end))
            start = None
    return intervals


def parse_scene_times(stderr_text):
    """Return hard-cut timestamps reported by ``showinfo`` after scene select."""
    times = []
    for line in (stderr_text or "").splitlines():
        match = _PTS_TIME_RE.search(line)
        if match:
            try:
                times.append(float(match.group(1)))
            except ValueError:
                continue
    return times


def detect_silences(path, timeout=60.0):
    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-nostats",
        "-i",
        path,
        "-vn",
        "-af",
        f"silencedetect=noise={SILENCE_NOISE}:d={SILENCE_MIN_DURATION}",
        "-f",
        "null",
        "-",
    ]
    return parse_silences(_run(cmd, timeout).stderr)


def detect_scene_times(path, timeout=60.0):
    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-nostats",
        "-i",
        path,
        "-vf",
        "select='gt(scene,0.35)',showinfo",
        "-an",
        "-f",
        "null",
        "-",
    ]
    try:
        return parse_scene_times(_run(cmd, timeout).stderr)
    except AnalyzerError:
        return []


def compute_window(*, prediction, clip_start, clip_end, silences):
    """Pure window math, isolated so it can be unit tested without ffmpeg."""
    prediction = float(prediction)
    clip_start = float(clip_start)
    clip_end = float(clip_end)

    before = [s for s in silences if s[1] <= prediction + 1e-6 and s[0] >= clip_start - 1e-6]
    after = [s for s in silences if s[0] >= prediction - 1e-6]

    lead_gap = 0.0
    band_start = None
    if before:
        lead = max(before, key=lambda s: s[1])
        band_start = lead[1]
        lead_gap = lead[1] - lead[0]

    tail_gap = 0.0
    band_end = None
    if after:
        tail = min(after, key=lambda s: s[0])
        band_end = tail[0]
        tail_gap = tail[1] - tail[0]

    if band_start is None or not (clip_start <= band_start < prediction):
        band_start = max(clip_start, prediction - DEFAULT_LEAD)
        lead_gap = 0.0
    if band_end is None or not (prediction < band_end <= clip_end):
        band_end = clip_end
        tail_gap = 0.0

    span = max(0.1, prediction - band_start)
    lead_context = min(4.0, max(1.0, 0.12 * span + 1.0))
    rec_start = max(clip_start, band_start - lead_context)
    rec_start = min(rec_start, prediction - 0.5)
    rec_start = max(0.0, rec_start)

    span_end = max(0.1, band_end - prediction)
    tail_context = min(3.0, max(1.0, 0.08 * span_end + 1.0))
    rec_end = min(clip_end, band_end + tail_context)
    rec_end = max(rec_end, prediction + MIN_REVEAL)
    rec_end = min(rec_end, clip_end)

    confidence = 0.35
    if lead_gap >= 0.8:
        confidence += 0.2
    if tail_gap >= 0.8:
        confidence += 0.2
    if clip_start < band_start:
        confidence += 0.1
    if band_end < clip_end:
        confidence += 0.1
    if (prediction - rec_start) <= 30 and (rec_end - prediction) <= 60:
        confidence += 0.05
    confidence = round(min(0.95, max(0.05, confidence)), 2)

    reasons = []
    if lead_gap:
        reasons.append(
            f"quiet build-up ended at {band_start:.1f}s ({lead_gap:.1f}s of low audio)"
        )
    else:
        reasons.append(
            f"no clear pre-clutch silence; kept {DEFAULT_LEAD:.0f}s of context before the {prediction:.1f}s pause"
        )
    if tail_gap:
        reasons.append(
            f"post-round quiet begins at {band_end:.1f}s ({tail_gap:.1f}s)"
        )
    else:
        reasons.append("action continues to the clip end, so the tail is kept")
    reasons.append(
        f"retained {lead_context:.1f}s lead-in and {tail_context:.1f}s tail around the engagement"
    )
    reasoning = "; ".join(reasons) + "."

    return {
        "start": round(rec_start, 2),
        "end": round(rec_end, 2),
        "confidence": confidence,
        "reasoning": reasoning,
        "band_start": round(band_start, 2),
        "band_end": round(band_end, 2),
        "lead_gap": round(lead_gap, 2),
        "tail_gap": round(tail_gap, 2),
        "lead_context": round(lead_context, 2),
        "tail_context": round(tail_context, 2),
    }


class LocalSignalAnalyzer:
    name = "local-signal"
    version = "1"

    def __init__(self, timeout=None):
        self.timeout = float(timeout or getattr(settings, "ANALYSIS_TIMEOUT", 60))

    def analyze(self, path, *, prediction, clip_start, clip_end, clip_id=None):
        if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
            raise AnalyzerUnavailable("ffmpeg/ffprobe are not installed on this host.")
        if not path or not os.path.isfile(path):
            raise AnalyzerError("The clip file is missing or not readable.")

        duration = probe_duration(path, self.timeout)
        if not duration or duration <= 0.5:
            raise AnalyzerError("Could not read the clip duration (missing or corrupted video).")

        clip_start = max(0.0, float(clip_start))
        clip_end = min(float(clip_end), duration)
        prediction = min(max(float(prediction), clip_start + 0.2), clip_end - 0.2)
        if clip_end - clip_start < 2.0:
            raise AnalyzerError("Clip is too short to analyze meaningfully.")

        silences = detect_silences(path, self.timeout)
        scenes = detect_scene_times(path, self.timeout)
        window = compute_window(
            prediction=prediction,
            clip_start=clip_start,
            clip_end=clip_end,
            silences=silences,
        )

        # Nudge the start earlier if a hard transition sits just after it; starting
        # mid-cut makes the trimmed clip look broken.
        start = window["start"]
        for cut in scenes:
            if start < cut <= start + 0.5:
                start = max(clip_start, cut - 0.2)
                break

        metrics = {
            "duration": round(duration, 2),
            "silence_count": len(silences),
            "scene_cuts": len(scenes),
            **{key: window[key] for key in (
                "band_start",
                "band_end",
                "lead_gap",
                "tail_gap",
                "lead_context",
                "tail_context",
            )},
        }
        return AnalysisResult(
            start=round(start, 2),
            end=window["end"],
            confidence=window["confidence"],
            reasoning=window["reasoning"],
            provider=f"{self.name}-v{self.version}",
            metrics=metrics,
        )
