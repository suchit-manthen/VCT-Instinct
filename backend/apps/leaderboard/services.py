from datetime import timedelta

from django.contrib.auth.models import User
from django.utils import timezone

from apps.accounts.models import UserProfile
from apps.sessions.models import GameSession


def _period_start(period):
    now = timezone.now()
    if period == "daily":
        return now.replace(hour=0, minute=0, second=0, microsecond=0)
    if period == "weekly":
        start_of_day = now.replace(hour=0, minute=0, second=0, microsecond=0)
        return start_of_day - timedelta(days=start_of_day.weekday())
    return None


def _avatar_url(profile, request):
    if not profile or not profile.avatar:
        return None
    try:
        url = profile.avatar.url
    except ValueError:
        return None
    return request.build_absolute_uri(url) if request else url


def _entry(request, rank, username, display_name, profile, **kwargs):
    return {
        "rank": rank,
        "username": username,
        "display_name": display_name,
        "avatar_url": _avatar_url(profile, request),
        "score": kwargs.get("score", 0),
        "total_xp": kwargs.get("total_xp", profile.total_xp if profile else 0),
        "accuracy": kwargs.get("accuracy", profile.accuracy if profile else 0),
        "best_streak": kwargs.get("best_streak", profile.best_streak if profile else 0),
        "games_played": kwargs.get("games_played", profile.games_played if profile else 0),
        "session_id": kwargs.get("session_id"),
        "is_current_user": bool(
            request
            and request.user.is_authenticated
            and request.user.username == username
        ),
    }


def _session_entries(request, sessions):
    entries = []
    for index, session in enumerate(sessions):
        profile = getattr(session.user, "profile", None)
        entries.append(
            _entry(
                request,
                index + 1,
                session.user.username,
                profile.name if profile else session.user.username,
                profile,
                score=session.total_score,
                accuracy=session.accuracy,
                best_streak=session.best_streak,
                games_played=profile.games_played if profile else 0,
                session_id=str(session.id),
            )
        )
    return entries


def leaderboard_entries(*, period="weekly", sort="score", request=None, limit=50):
    if sort not in {"score", "accuracy", "streak"}:
        sort = "score"
    if period not in {"daily", "weekly", "alltime"}:
        period = "weekly"
    entries = []

    if sort in {"score", "accuracy"} and period in {"daily", "weekly"}:
        start = _period_start(period)
        sessions = (
            GameSession.objects.filter(
                status=GameSession.Status.COMPLETED,
                user__isnull=False,
                user__is_active=True,
                completed_at__gte=start,
            ).exclude(user__email__iendswith="@example.invalid")
            .select_related("user", "user__profile")
            .order_by("user_id", "-total_score", "-completed_at")
        )
        # Best completed session per player in the window.
        seen = set()
        best_sessions = []
        for session in sessions:
            if session.user_id in seen:
                continue
            seen.add(session.user_id)
            best_sessions.append(session)
        if sort == "score":
            best_sessions.sort(
                key=lambda s: (s.total_score, s.accuracy, s.best_streak), reverse=True
            )
        else:
            best_sessions.sort(
                key=lambda s: (s.accuracy, s.total_score, s.best_streak), reverse=True
            )
        entries = _session_entries(request, best_sessions)

    elif sort == "score":
        profiles = (
            UserProfile.objects.select_related("user")
            .filter(user__is_active=True)
            .exclude(user__email__iendswith="@example.invalid")
            .order_by("-total_xp", "-best_score")
        )
        entries = [
            _entry(
                request,
                index + 1,
                profile.user.username,
                profile.name,
                profile,
                score=profile.total_xp,
                total_xp=profile.total_xp,
            )
            for index, profile in enumerate(profiles)
        ]

    elif sort == "accuracy":
        profiles = list(
            UserProfile.objects.select_related("user")
            .filter(user__is_active=True, predictions_made__gte=10)
            .exclude(user__email__iendswith="@example.invalid")
            .order_by("-correct_predictions")
        )
        profiles.sort(
            key=lambda profile: (profile.accuracy, profile.predictions_made), reverse=True
        )
        entries = [
            _entry(
                request,
                index + 1,
                profile.user.username,
                profile.name,
                profile,
                score=profile.accuracy,
                total_xp=profile.total_xp,
            )
            for index, profile in enumerate(profiles)
        ]

    elif sort == "streak":
        profiles = (
            UserProfile.objects.select_related("user")
            .filter(user__is_active=True)
            .exclude(user__email__iendswith="@example.invalid")
            .order_by("-best_streak", "-total_xp")
        )
        entries = [
            _entry(
                request,
                index + 1,
                profile.user.username,
                profile.name,
                profile,
                score=profile.best_streak,
                total_xp=profile.total_xp,
            )
            for index, profile in enumerate(profiles)
        ]

    current = next((entry for entry in entries if entry["is_current_user"]), None)
    return {
        "period": period,
        "sort": sort,
        "entries": entries[:limit],
        "current_user": current,
        "total_ranked": len(entries),
        "generated_at": timezone.now(),
    }
