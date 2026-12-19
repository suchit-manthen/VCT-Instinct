"""Deterministic validation of raw VLM analysis output.

The model's JSON is never trusted blindly. This module checks timestamps against
the real duration, enforces monotonic events, cross-checks kill counts against
the event list, and flags anything contradictory for human review.
"""

from __future__ import annotations

import math


def _num(value):
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if math.isnan(number) or math.isinf(number):
        return None
    return number


def _int(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def validate_vision_payload(
    data,
    *,
    duration,
    prediction,
    clip_start,
    clip_end,
    pause_tolerance=3.0,
    min_confidence=0.5,
):
    """Return ``{ok, issues, needs_review, normalized}`` for a raw payload."""
    issues = []
    if not isinstance(data, dict):
        return {
            "ok": False,
            "issues": ["Model output is not a JSON object."],
            "needs_review": True,
            "normalized": {},
        }

    duration = _num(duration)
    prediction = _num(prediction)
    clip_start = _num(clip_start) or 0.0
    clip_end = _num(clip_end)

    rec_start = _num(data.get("recommended_start_timestamp"))
    rec_end = _num(data.get("recommended_end_timestamp"))
    clutch_start = _num(data.get("clutch_start_timestamp"))
    suggested_pause = _num(data.get("suggested_pause_timestamp"))
    confidence = _num(data.get("confidence"))

    if confidence is not None:
        if confidence < 0 or confidence > 1:
            issues.append("Confidence outside 0..1.")
        confidence = round(min(1.0, max(0.0, confidence)), 2)
    else:
        issues.append("No confidence score returned.")

    # --- recommended window ---
    if rec_start is None or rec_end is None:
        issues.append("Missing numeric recommended start/end.")
    else:
        if rec_start < 0 or (duration and rec_start > duration):
            issues.append("Recommended start outside the video duration.")
        if duration and rec_end > duration:
            issues.append("Recommended end outside the video duration.")
        if rec_end <= rec_start:
            issues.append("Recommended end is not after the recommended start.")
        if prediction is not None and not (rec_start < prediction < rec_end):
            issues.append("Recommended window does not bracket the prediction pause.")

    # --- clutch start vs the game's pause ---
    if clutch_start is not None:
        if clip_end and not (clip_start - 0.01 <= clutch_start <= clip_end + 0.01):
            issues.append("Detected clutch start is outside the clip range.")
        if (
            prediction is not None
            and abs(clutch_start - prediction) > float(pause_tolerance)
        ):
            issues.append(
                f"Detected clutch start ({clutch_start:.1f}s) differs from the "
                f"prediction pause ({prediction:.1f}s) by more than "
                f"{float(pause_tolerance):.0f}s."
            )

    # --- opponents ---
    opponent_count = _int(data.get("opponent_count"))
    if opponent_count is not None and opponent_count < 2:
        issues.append("A failed 1vN clutch needs at least 2 opponents.")

    # --- kills ---
    raw_kills = data.get("clutch_kills")
    kills = []
    if isinstance(raw_kills, list):
        last = None
        for entry in raw_kills:
            if not isinstance(entry, dict):
                issues.append("A clutch kill entry is not an object.")
                continue
            ts = _num(entry.get("timestamp"))
            if ts is None:
                issues.append("A clutch kill is missing a timestamp.")
                continue
            if duration and not (0 <= ts <= duration):
                issues.append(f"Kill timestamp {ts:.1f}s is outside the video.")
            if last is not None and ts < last - 0.05:
                issues.append("Clutch kill timestamps are not in order.")
            last = ts
            kills.append(
                {
                    "timestamp": round(ts, 2),
                    "victim": entry.get("victim"),
                    "evidence": str(entry.get("evidence") or "")[:400],
                }
            )
    clutch_kills = len(kills)
    explicit_kills = _int(data.get("clutch_kills_count"))
    if explicit_kills is not None and explicit_kills != clutch_kills:
        issues.append("Reported kill count does not match the kill list.")

    # --- key events ---
    raw_events = data.get("key_events")
    events = []
    if isinstance(raw_events, list):
        last = None
        for entry in raw_events:
            if not isinstance(entry, dict):
                issues.append("A key event entry is not an object.")
                continue
            ts = _num(entry.get("timestamp"))
            if ts is None:
                issues.append("A key event is missing a timestamp.")
                continue
            if duration and not (0 <= ts <= duration):
                issues.append(f"Event timestamp {ts:.1f}s is outside the video.")
            if last is not None and ts < last - 0.05:
                issues.append("Key event timestamps are not in order.")
            last = ts
            events.append(
                {
                    "timestamp": round(ts, 2),
                    "type": str(entry.get("type") or "event")[:80],
                    "evidence": str(entry.get("evidence") or "")[:400],
                }
            )

    # --- outcome consistency with the dataset (failed clutches) ---
    clutch_failed = data.get("clutch_failed")
    if clutch_failed is False:
        issues.append("Model reports the clutch succeeded, but this dataset is failed 1vN clutches.")

    evidence = data.get("visual_evidence")
    if isinstance(evidence, str):
        evidence = [evidence]
    if not isinstance(evidence, list):
        evidence = []
    evidence = [str(item)[:400] for item in evidence if item]
    if not evidence:
        issues.append("No visual evidence cited.")

    model_needs_review = bool(data.get("needs_review"))
    if model_needs_review:
        issues.append("Model flagged the analysis for review.")

    if confidence is not None and confidence < float(min_confidence):
        issues.append("Confidence below the configured threshold.")

    normalized = {
        "clutch_player": (str(data["clutch_player"])[:60] if data.get("clutch_player") else None),
        "clutch_start_timestamp": round(clutch_start, 2) if clutch_start is not None else None,
        "opponent_count": opponent_count,
        "clutch_kills": kills,
        "clutch_kills_count": clutch_kills,
        "clutch_failed": clutch_failed if isinstance(clutch_failed, bool) else None,
        "key_events": events,
        "recommended_start_timestamp": round(rec_start, 2) if rec_start is not None else None,
        "recommended_end_timestamp": round(rec_end, 2) if rec_end is not None else None,
        "suggested_pause_timestamp": round(suggested_pause, 2)
        if suggested_pause is not None
        else None,
        "confidence": confidence,
        "reasoning": str(data.get("reasoning") or "")[:2000],
        "visual_evidence": evidence,
    }

    blocking = (
        rec_start is None
        or rec_end is None
        or rec_end <= rec_start
        or (duration is not None and (rec_start < 0 or rec_end > duration))
    )
    return {
        "ok": not issues,
        "blocking": blocking,
        "issues": issues,
        "needs_review": bool(issues),
        "normalized": normalized,
    }
