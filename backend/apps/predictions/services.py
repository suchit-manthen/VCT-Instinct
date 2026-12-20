import logging

from django.db import transaction
from django.db.models import Count
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.achievements.services import evaluate_achievements
from apps.accounts.models import UserProgress
from apps.predictions.models import Prediction
from apps.sessions.models import GameSession, SessionClip

logger = logging.getLogger(__name__)


def _difficulty_points(scoring, difficulty):
    points = scoring.get("difficulty_points", {})
    try:
        return int(points.get(difficulty, 100))
    except (TypeError, ValueError):
        return 100


def _streak_bonus(scoring, streak):
    bonuses = scoring.get("streak_bonus", {})
    try:
        return int(bonuses.get(str(streak), bonuses.get(streak, 0)))
    except (TypeError, ValueError):
        return 0


def _update_profile(profile, session):
    """Lifetime stats only count completed sessions."""
    profile.total_xp += session.total_score
    profile.games_played += 1
    profile.predictions_made += session.total_rounds
    profile.correct_predictions += session.correct_predictions
    profile.best_score = max(profile.best_score, session.total_score)
    profile.best_streak = max(profile.best_streak, session.best_streak)
    if (
        session.correct_predictions == session.total_rounds
        and session.perfect_bonus > 0
    ):
        profile.perfect_sessions += 1
    profile.save(
        update_fields=[
            "total_xp",
            "games_played",
            "predictions_made",
            "correct_predictions",
            "best_score",
            "best_streak",
            "perfect_sessions",
            "updated_at",
        ]
    )
    progress, _ = UserProgress.objects.get_or_create(
        user=profile.user, game_mode=session.game_mode
    )
    progress.games_played += 1
    progress.predictions_made += session.total_rounds
    progress.correct_predictions += session.correct_predictions
    progress.best_score = max(progress.best_score, session.total_score)
    progress.best_streak = max(progress.best_streak, session.best_streak)
    progress.total_xp += session.total_score
    progress.save(
        update_fields=[
            "games_played",
            "predictions_made",
            "correct_predictions",
            "best_score",
            "best_streak",
            "total_xp",
            "updated_at",
        ]
    )


@transaction.atomic
def submit_prediction(*, session_id, clip_id, selected_answer, enforce_timing=True):
    session = (
        GameSession.objects.select_for_update(of=("self",))
        .select_related("game_mode")
        .get(pk=session_id)
    )
    if session.status != GameSession.Status.IN_PROGRESS:
        raise ValidationError("This session is no longer accepting predictions.")

    try:
        session_clip = SessionClip.objects.select_related("clip").get(
            session=session, clip_id=clip_id
        )
    except SessionClip.DoesNotExist:
        raise ValidationError({"clip_id": "That clip is not part of this session."})

    if Prediction.objects.filter(game_session=session, clip=session_clip.clip).exists():
        raise ValidationError("Your prediction for this clip is already locked.")

    clip = session_clip.clip
    # Archived clips stay playable inside sessions that already contain them,
    # so deleting a clip cannot strand an in-progress run. New sessions exclude
    # archived clips during selection.
    if not clip.is_published and clip.deleted_at is None:
        raise ValidationError("This clip is no longer available.")

    if enforce_timing:
        # The API cannot prove a browser watched a video, but this stops rapid
        # scripted submissions from bypassing the setup entirely.
        marker = session.last_activity_at or session.started_at
        minimum_seconds = max(2.0, clip.setup_seconds - 1.0)
        elapsed = (timezone.now() - marker).total_seconds()
        if elapsed < minimum_seconds:
            raise ValidationError(
                "Watch the setup before locking a prediction. The clip needs a little more time."
            )

    scoring = session.scoring()
    is_correct = selected_answer == clip.correct_answer
    base_points = _difficulty_points(scoring, clip.difficulty) if is_correct else 0
    bonus_points = 0

    if is_correct:
        new_streak = session.current_streak + 1
        bonus_points = _streak_bonus(scoring, new_streak)
        session.current_streak = new_streak
        session.best_streak = max(session.best_streak, new_streak)
        session.correct_predictions += 1
    else:
        session.current_streak = 0

    prediction = Prediction.objects.create(
        user=session.user,
        game_session=session,
        clip=clip,
        selected_answer=selected_answer,
        is_correct=is_correct,
        points_awarded=base_points,
        bonus_points=bonus_points,
    )

    session.base_points_total += base_points
    session.streak_bonus_total += bonus_points
    session.total_score = session.base_points_total + session.streak_bonus_total
    session.highest_round_score = max(
        session.highest_round_score, base_points + bonus_points
    )

    answered = session.predictions.count()
    completed = answered >= session.total_rounds
    new_achievements = []

    if completed:
        perfect = session.correct_predictions == session.total_rounds
        if perfect:
            session.perfect_bonus = int(scoring.get("perfect_bonus", 250) or 0)
            session.total_score += session.perfect_bonus
        session.status = GameSession.Status.COMPLETED
        session.completed_at = timezone.now()
        if session.user_id:
            profile = session.user.profile
            _update_profile(profile, session)
            profile.refresh_from_db()
            new_achievements = evaluate_achievements(session.user)

    session.save(
        update_fields=[
            "current_streak",
            "best_streak",
            "correct_predictions",
            "base_points_total",
            "streak_bonus_total",
            "total_score",
            "highest_round_score",
            "perfect_bonus",
            "status",
            "completed_at",
            "last_activity_at",
        ]
    )

    logger.info(
        "Prediction %s on session %s: %s (%s pts)",
        prediction.id,
        session.id,
        "correct" if is_correct else "incorrect",
        base_points + bonus_points,
    )
    return prediction, session, new_achievements


def get_crowd_splits(clip_ids):
    """Aggregate crowd prediction percentages keyed by clip_id.

    Returned strictly post-lock (prediction response and completed results)
    so pre-lock payloads never reveal outcome hints or database counts.
    """
    ids = list(dict.fromkeys(clip_ids or []))
    if not ids:
        return {}
    rows = (
        Prediction.objects.filter(clip_id__in=ids)
        .values("clip_id", "selected_answer", "is_correct")
        .annotate(count=Count("id"))
    )
    buckets = {}
    for row in rows:
        cid = row["clip_id"]
        bucket = buckets.setdefault(cid, {"positive": 0, "negative": 0, "correct": 0})
        count = int(row["count"] or 0)
        if row["selected_answer"] == "positive":
            bucket["positive"] += count
        elif row["selected_answer"] == "negative":
            bucket["negative"] += count
        if row["is_correct"]:
            bucket["correct"] += count

    splits = {}
    for cid, bucket in buckets.items():
        total = bucket["positive"] + bucket["negative"]
        if total <= 0:
            continue
        clutch_pct = round((bucket["positive"] / total) * 100)
        choke_pct = 100 - clutch_pct
        correct_pct = round((bucket["correct"] / total) * 100)
        splits[cid] = {
            "total": total,
            "clutch_pct": clutch_pct,
            "choke_pct": choke_pct,
            "correct_pct": correct_pct,
        }
    return splits
