from datetime import timedelta

from django.contrib.auth.models import User
from django.db.models import Avg, Count, Q
from django.utils import timezone

from apps.clips.models import Clip
from apps.games.models import GameMode
from apps.predictions.models import Prediction
from apps.sessions.models import GameSession


def _rate(numerator, denominator):
    if not denominator:
        return 0.0
    return round((numerator / denominator) * 100, 1)


def community_stats():
    completed = GameSession.objects.filter(status=GameSession.Status.COMPLETED)
    completed_count = completed.count()
    predictions = Prediction.objects.filter(
        game_session__status=GameSession.Status.COMPLETED
    )
    prediction_count = predictions.count()
    correct_count = predictions.filter(is_correct=True).count()
    return {
        "games_played": completed_count,
        "predictions_made": prediction_count,
        "accuracy": _rate(correct_count, prediction_count),
        "players": User.objects.filter(
            game_sessions__status=GameSession.Status.COMPLETED
        ).distinct().count(),
        "published_clips": Clip.objects.filter(
            is_published=True, deleted_at__isnull=True
        ).count(),
        "active_modes": GameMode.objects.filter(
            is_active=True, is_coming_soon=False
        ).count(),
    }


def admin_analytics():
    sessions = GameSession.objects.all()
    completed = sessions.filter(status=GameSession.Status.COMPLETED)
    predictions = Prediction.objects.all()
    total_predictions = predictions.count()
    correct_predictions = predictions.filter(is_correct=True).count()
    session_total = sessions.count()
    completed_count = completed.count()

    mode_rows = []
    for mode in GameMode.objects.annotate(
        session_count=Count("sessions", distinct=True),
        completed_count=Count(
            "sessions",
            filter=Q(sessions__status=GameSession.Status.COMPLETED),
            distinct=True,
        ),
        clip_count=Count(
            "clips",
            filter=Q(clips__is_published=True, clips__deleted_at__isnull=True),
            distinct=True,
        ),
    ).order_by("-session_count"):
        mode_predictions = predictions.filter(game_session__game_mode=mode)
        mode_total = mode_predictions.count()
        mode_correct = mode_predictions.filter(is_correct=True).count()
        mode_rows.append(
            {
                "slug": mode.slug,
                "title": mode.title,
                "sessions": mode.session_count,
                "completed_sessions": mode.completed_count,
                "clips": mode.clip_count,
                "predictions": mode_total,
                "accuracy": _rate(mode_correct, mode_total),
                "is_active": mode.is_active,
                "is_coming_soon": mode.is_coming_soon,
            }
        )

    hardest = []
    clip_rows = (
        Clip.objects.annotate(
            total_predictions=Count("predictions"),
            correct_count=Count("predictions", filter=Q(predictions__is_correct=True)),
        )
        .filter(deleted_at__isnull=True)
        .select_related("game_mode")
        .order_by("correct_count", "-total_predictions")[:8]
    )
    for clip in clip_rows:
        hardest.append(
            {
                "id": str(clip.id),
                "title": clip.title,
                "mode": clip.game_mode.title,
                "difficulty": clip.difficulty,
                "predictions": clip.total_predictions,
                "accuracy": _rate(clip.correct_count, clip.total_predictions),
                "is_published": clip.is_published,
            }
        )

    positive = predictions.filter(selected_answer=Prediction.Answer.POSITIVE).count()
    negative = predictions.filter(selected_answer=Prediction.Answer.NEGATIVE).count()
    avg_score = completed.aggregate(value=Avg("total_score"))["value"] or 0

    now = timezone.now()
    activity = []
    for day_offset in range(6, -1, -1):
        day = (now - timedelta(days=day_offset)).date()
        day_sessions = completed.filter(completed_at__date=day)
        day_predictions = predictions.filter(submitted_at__date=day)
        activity.append(
            {
                "date": day.isoformat(),
                "sessions": day_sessions.count(),
                "predictions": day_predictions.count(),
                "players": day_sessions.values("user").exclude(user=None).distinct().count(),
            }
        )

    recent = []
    for prediction in predictions.select_related("clip", "game_session", "user").order_by(
        "-submitted_at"
    )[:10]:
        recent.append(
            {
                "id": str(prediction.id),
                "player": prediction.user.username if prediction.user else "guest",
                "clip": prediction.clip.title,
                "selected_answer": prediction.selected_answer,
                "is_correct": prediction.is_correct,
                "points": prediction.points_awarded + prediction.bonus_points,
                "submitted_at": prediction.submitted_at,
            }
        )

    return {
        "overview": {
            "total_games_played": completed_count,
            "total_sessions_started": session_total,
            "total_predictions": total_predictions,
            "average_accuracy": _rate(correct_predictions, total_predictions),
            "completion_rate": _rate(completed_count, session_total),
            "active_players": User.objects.filter(game_sessions__isnull=False)
            .distinct()
            .count(),
            "guest_sessions": sessions.filter(user__isnull=True).count(),
            "average_score": round(avg_score, 1),
            "published_clips": Clip.objects.filter(
                is_published=True, deleted_at__isnull=True
            ).count(),
            "draft_clips": Clip.objects.filter(
                is_published=False, deleted_at__isnull=True
            ).count(),
        },
        "modes": mode_rows,
        "hardest_clips": hardest,
        "prediction_split": {
            "positive": positive,
            "negative": negative,
            "positive_percent": _rate(positive, total_predictions),
            "negative_percent": _rate(negative, total_predictions),
        },
        "daily_activity": activity,
        "recent_predictions": recent,
    }
