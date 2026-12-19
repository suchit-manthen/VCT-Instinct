"""Orchestration for clip trim analysis and approval.

Recommendations are stored on the clip and never applied until an administrator
explicitly approves them. Original timestamps are snapshotted on the first
approval so the change is always reversible. The original media is never
modified or deleted.
"""

from __future__ import annotations

import logging
import os
import shutil
import tempfile

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from apps.clips.models import Clip

from . import build_analyzer
from .base import AnalyzerError, AnalyzerUnavailable

logger = logging.getLogger(__name__)

MIN_LEAD = 0.5
MIN_REVEAL = 1.0


def min_confidence():
    return float(getattr(settings, "ANALYSIS_MIN_CONFIDENCE", 0.5))


def materialize_video_path(clip):
    """Return ``(local_path, temp_path)`` for the clip video.

    Local file storage exposes ``.path`` directly. Remote object storage (R2/S3)
    is streamed to a temporary file for this one analysis, then deleted by the
    caller. ``temp_path`` is ``None`` when no copy was made.
    """
    field = clip.video_asset
    if not field:
        raise AnalyzerError("Clip has no video asset.")
    try:
        return field.path, None
    except (NotImplementedError, ValueError, AttributeError):
        pass

    suffix = os.path.splitext(field.name)[1] or ".mp4"
    handle = tempfile.NamedTemporaryFile(delete=False, suffix=suffix)
    try:
        with field.open("rb") as source:
            shutil.copyfileobj(source, handle, 1024 * 1024)
    finally:
        handle.close()
    return handle.name, handle.name


def _clamp(result, clip):
    """Constrain a recommendation so it only trims and always brackets the pause."""
    try:
        start = float(result.start)
        end = float(result.end)
    except (TypeError, ValueError):
        raise AnalyzerError("The analyzer returned non-numeric timestamps.") from None

    duration = None
    if isinstance(result.metrics, dict):
        try:
            duration = float(result.metrics.get("duration"))
        except (TypeError, ValueError):
            duration = None

    prediction = float(clip.prediction_timestamp)
    lower = float(clip.start_timestamp)
    upper = float(clip.end_timestamp)
    if duration and duration > 0:
        upper = min(upper, duration)

    start = max(lower, min(start, prediction - MIN_LEAD))
    end = min(upper, max(end, prediction + MIN_REVEAL))
    start = max(0.0, start)

    if not (0 <= start < prediction < end):
        raise AnalyzerError(
            f"Recommended window ({start:.2f}s–{end:.2f}s) does not bracket the "
            f"prediction pause at {prediction:.2f}s."
        )
    if end <= start:
        raise AnalyzerError("Recommended end must be after the recommended start.")
    return round(start, 2), round(end, 2)


def _mark_failed(clip_id, message):
    Clip.objects.filter(pk=clip_id).update(
        analysis_status=Clip.AnalysisStatus.FAILED,
        analysis_error=message[:2000],
        analysis_completed_at=timezone.now(),
    )


def _frames_dir_relative(result):
    raw = None
    if isinstance(result.metrics, dict):
        raw = result.metrics.get("frames_dir")
    raw = raw or (result.details or {}).get("frames_dir") if isinstance(result.details, dict) else raw
    if not raw:
        return ""
    try:
        rel = os.path.relpath(str(raw), str(settings.MEDIA_ROOT))
    except ValueError:
        return ""
    if rel.startswith(".."):
        return ""
    return rel.replace("\\", "/")[:200]


def _vision_updates(result):
    """Map the optional vision fields of an AnalysisResult onto Clip columns."""
    return {
        "analysis_model": (getattr(result, "model", "") or "")[:64],
        "analysis_cost_usd": getattr(result, "cost_usd", None),
        "analysis_frames_dir": _frames_dir_relative(result),
        "clutch_start_timestamp": getattr(result, "clutch_start", None),
        "clutch_player": (getattr(result, "clutch_player", None) or "")[:60],
        "opponent_count": getattr(result, "opponent_count", None),
        "clutch_kills": getattr(result, "clutch_kills", None),
        "clutch_failed": getattr(result, "clutch_failed", None),
        "suggested_pause_timestamp": getattr(result, "suggested_pause", None),
        "analysis_events": getattr(result, "events", None) or [],
        "analysis_evidence": getattr(result, "evidence", None) or [],
        "analysis_details": getattr(result, "details", None) or {},
        "needs_review": bool(getattr(result, "needs_review", False)),
    }


def analyze_clip(clip, *, provider=None):
    """Analyze one clip. Returns a small status dict.

    Concurrency-safe: a clip already ``processing`` is skipped, so the same clip
    is never analyzed twice at once. Human-reviewed and locked clips are always
    skipped so manual timestamps are never overwritten. Failures are recorded on
    the clip and never raise into the admin/worker caller.
    """
    if clip.is_annotation_protected:
        return {
            "status": "skipped",
            "detail": "Clip is human-reviewed or locked and cannot be re-analyzed.",
        }
    claimed = (
        Clip.objects.filter(pk=clip.pk)
        .exclude(analysis_status=Clip.AnalysisStatus.PROCESSING)
        .exclude(annotation_status__in=Clip.PROTECTED_ANNOTATION_STATUSES)
        .update(
            analysis_status=Clip.AnalysisStatus.PROCESSING,
            analysis_error="",
            analysis_completed_at=None,
        )
    )
    if not claimed:
        return {"status": "processing", "detail": "Already being analyzed or locked."}

    clip.refresh_from_db()
    temp_path = None
    try:
        path, temp_path = materialize_video_path(clip)
        analyzer = build_analyzer(provider)
        result = analyzer.analyze(
            path,
            prediction=clip.prediction_timestamp,
            clip_start=clip.start_timestamp,
            clip_end=clip.end_timestamp,
            clip_id=str(clip.pk),
        )
    except AnalyzerUnavailable as exc:
        _mark_failed(clip.pk, str(exc))
        return {"status": "failed", "detail": str(exc)}
    except AnalyzerError as exc:
        _mark_failed(clip.pk, str(exc))
        return {"status": "failed", "detail": str(exc)}
    except Exception as exc:  # noqa: BLE001 - never break the admin panel
        logger.exception("Unexpected clip analysis failure for %s", clip.pk)
        _mark_failed(clip.pk, f"Analysis crashed ({exc.__class__.__name__}).")
        return {"status": "failed", "detail": "Analysis crashed."}
    finally:
        if temp_path:
            try:
                os.unlink(temp_path)
            except OSError:
                pass

    try:
        start, end = _clamp(result, clip)
    except AnalyzerError as exc:
        updates = {
            "analysis_status": Clip.AnalysisStatus.NEEDS_REVIEW,
            "analysis_reasoning": (result.reasoning or "")[:2000],
            "analysis_provider": result.provider[:48],
            "analysis_confidence": result.confidence,
            "analysis_error": str(exc)[:2000],
            "analysis_completed_at": timezone.now(),
            "needs_review": True,
        }
        updates.update(_vision_updates(result))
        Clip.objects.filter(pk=clip.pk).update(**updates)
        return {"status": "needs_review", "detail": str(exc)}

    confidence = result.confidence
    needs_review = bool(getattr(result, "needs_review", False))
    status = Clip.AnalysisStatus.COMPLETED
    if needs_review or confidence is None or confidence < min_confidence():
        status = Clip.AnalysisStatus.NEEDS_REVIEW

    updates = {
        "recommended_start_timestamp": start,
        "recommended_end_timestamp": end,
        "analysis_confidence": confidence,
        "analysis_reasoning": (result.reasoning or "")[:2000],
        "analysis_provider": result.provider[:48],
        "analysis_error": "",
        "analysis_completed_at": timezone.now(),
        "analysis_status": status,
        "recommendation_status": Clip.RecommendationStatus.PENDING,
    }
    updates.update(_vision_updates(result))
    # The vision flag from validation is authoritative for review status.
    updates["needs_review"] = needs_review or status == Clip.AnalysisStatus.NEEDS_REVIEW
    Clip.objects.filter(pk=clip.pk).update(**updates)
    return {
        "status": status,
        "start": start,
        "end": end,
        "confidence": confidence,
    }


def mark_pending(queryset):
    """Queue clips for the ``analyze_clips`` worker without touching running or locked ones."""
    return (
        queryset.exclude(analysis_status=Clip.AnalysisStatus.PROCESSING)
        .exclude(annotation_status__in=Clip.PROTECTED_ANNOTATION_STATUSES)
        .update(
            analysis_status=Clip.AnalysisStatus.PENDING,
            analysis_error="",
        )
    )


@transaction.atomic
def apply_recommendation(clip):
    """Apply a pending recommendation to the live playback timestamps."""
    current = Clip.objects.select_for_update().get(pk=clip.pk)
    if current.is_annotation_protected:
        raise ValidationError(
            "This clip is human-reviewed or locked and cannot be overwritten."
        )
    if not current.has_pending_recommendation:
        raise ValidationError("This clip has no pending recommendation to approve.")

    start = float(current.recommended_start_timestamp)
    end = float(current.recommended_end_timestamp)
    prediction = float(current.prediction_timestamp)

    if start < 0:
        raise ValidationError("Recommended start cannot be negative.")
    if not (start < prediction < end):
        raise ValidationError(
            "Recommended window must keep the start before the pause and the end "
            "after it."
        )
    if end <= start:
        raise ValidationError("Recommended end must be after the recommended start.")

    if current.original_start_timestamp is None:
        current.original_start_timestamp = current.start_timestamp
        current.original_end_timestamp = current.end_timestamp

    current.start_timestamp = round(start, 2)
    current.end_timestamp = round(end, 2)
    current.recommendation_status = Clip.RecommendationStatus.APPROVED
    current.analysis_applied_at = timezone.now()
    current.save(
        update_fields=[
            "start_timestamp",
            "end_timestamp",
            "original_start_timestamp",
            "original_end_timestamp",
            "recommendation_status",
            "analysis_applied_at",
            "updated_at",
        ]
    )
    return current


def reject_recommendation(clip):
    current = Clip.objects.get(pk=clip.pk)
    if current.recommended_start_timestamp is None:
        raise ValidationError("This clip has no recommendation to reject.")
    current.recommendation_status = Clip.RecommendationStatus.REJECTED
    current.save(update_fields=["recommendation_status", "updated_at"])
    return current


@transaction.atomic
def revert_recommendation(clip):
    """Restore the timestamps captured before the first approval."""
    current = Clip.objects.select_for_update().get(pk=clip.pk)
    if current.is_annotation_protected:
        raise ValidationError(
            "This clip is human-reviewed or locked and cannot be reverted automatically."
        )
    if not current.can_revert:
        raise ValidationError("There is no applied trim to revert.")

    current.start_timestamp = current.original_start_timestamp
    current.end_timestamp = current.original_end_timestamp
    current.original_start_timestamp = None
    current.original_end_timestamp = None
    current.analysis_applied_at = None
    current.recommendation_status = (
        Clip.RecommendationStatus.PENDING
        if current.recommended_start_timestamp is not None
        else Clip.RecommendationStatus.NONE
    )
    current.save(
        update_fields=[
            "start_timestamp",
            "end_timestamp",
            "original_start_timestamp",
            "original_end_timestamp",
            "analysis_applied_at",
            "recommendation_status",
            "updated_at",
        ]
    )
    return current
