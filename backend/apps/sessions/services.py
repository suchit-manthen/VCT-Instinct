import logging
import random
from datetime import datetime, time, timedelta, timezone as dt_timezone

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from apps.clips.models import Clip
from apps.common.serializers import absolute_file_url
from apps.predictions.models import Prediction
from apps.sessions.models import Challenge, GameSession, SessionClip

logger = logging.getLogger(__name__)


def _merge_scoring(mode, challenge):
    scoring = mode.resolved_scoring()
    if challenge and challenge.scoring_config:
        for key, value in challenge.scoring_config.items():
            if isinstance(value, dict) and isinstance(scoring.get(key), dict):
                scoring[key] = {**scoring[key], **value}
            else:
                scoring[key] = value
    return scoring


def _prioritize_unseen(pool, seen_ids):
    """Shuffle unseen clips first, then seen clips as fallback."""
    if not seen_ids:
        shuffled = list(pool)
        random.shuffle(shuffled)
        return shuffled
    unseen = [clip for clip in pool if clip.id not in seen_ids]
    seen = [clip for clip in pool if clip.id in seen_ids]
    random.shuffle(unseen)
    random.shuffle(seen)
    return unseen + seen


def _select_clips(mode, challenge, rounds, *, user=None):
    if challenge:
        clips = list(challenge.selected_clips())
        if len(clips) < rounds:
            raise ValueError(
                "This challenge does not have enough published clips to start."
            )
        if len(clips) > rounds:
            clips = random.sample(clips, rounds)
        return clips

    clips = list(
        Clip.objects.filter(
            game_mode=mode, is_published=True, deleted_at__isnull=True
        )
    )
    if len(clips) < rounds:
        raise ValueError(
            f"{mode.title} needs {rounds} published clips before a session can start."
        )

    # Prefer clips that already have opaque split assets (setup.mp4 + reveal.mp4)
    # whenever enough exist, so unsplit/broken clips never leak source paths.
    split_clips = [c for c in clips if c.setup_asset and c.reveal_asset]
    if len(split_clips) >= rounds:
        clips = split_clips

    seen_ids = set()
    if user and getattr(user, "is_authenticated", False):
        seen_ids = set(
            Prediction.objects.filter(user=user, clip__game_mode=mode)
            .order_by("-submitted_at")
            .values_list("clip_id", flat=True)[:60]
        )

    pos_pool = _prioritize_unseen(
        [c for c in clips if c.correct_answer == Clip.Outcome.POSITIVE], seen_ids
    )
    neg_pool = _prioritize_unseen(
        [c for c in clips if c.correct_answer == Clip.Outcome.NEGATIVE], seen_ids
    )

    # Independent Bernoulli(0.5) draw per round: neutralizes library imbalance
    # (always-CLUTCH stays at ~50%) without imposing a session 3/2 quota or
    # streak cap that players could card-count on later rounds.
    selected = []
    for _ in range(rounds):
        if pos_pool and neg_pool:
            bucket = pos_pool if random.random() < 0.5 else neg_pool
        elif pos_pool:
            bucket = pos_pool
        else:
            bucket = neg_pool
        selected.append(bucket.pop(0))
    return selected


@transaction.atomic
def create_session(*, mode, challenge=None, user=None):
    rounds = max(1, min(mode.default_rounds, 20))
    if challenge:
        rounds = max(1, min(challenge.rounds, challenge.clips.filter(is_published=True, deleted_at__isnull=True).count()))
    clips = _select_clips(mode, challenge, rounds, user=user)
    scoring = _merge_scoring(mode, challenge)

    guest_token = None
    guest_hash = None
    if not user or not user.is_authenticated:
        guest_token, guest_hash = GameSession.create_guest_token()
        user = None

    session = GameSession.objects.create(
        user=user,
        guest_token_hash=guest_hash,
        game_mode=mode,
        challenge=challenge,
        session_type=GameSession.SessionType.CHALLENGE if challenge else GameSession.SessionType.SOLO,
        total_rounds=len(clips),
        scoring_config=scoring,
    )
    SessionClip.objects.bulk_create(
        [
            SessionClip(session=session, clip=clip, order=index + 1)
            for index, clip in enumerate(clips)
        ]
    )
    logger.info("Created session %s with %s rounds", session.id, len(clips))
    return session, guest_token


def session_for_request(request, session_id, *, require_completed=False):
    session = get_object_or_404(
        GameSession.objects.select_related("game_mode", "challenge", "user"), pk=session_id
    )
    if session.user_id is not None:
        if not request.user or not request.user.is_authenticated or request.user.id != session.user_id:
            raise PermissionDenied("This session belongs to another player.")
    else:
        token = request.headers.get("X-Guest-Token")
        if not token or session.guest_token_hash != GameSession.hash_guest_token(token):
            raise PermissionDenied("A valid guest session token is required.")
    if require_completed and session.status != GameSession.Status.COMPLETED:
        from rest_framework.exceptions import ValidationError

        raise ValidationError("This session has not been completed yet.")
    return session


def abandon_session(session):
    if session.status == GameSession.Status.IN_PROGRESS:
        session.status = GameSession.Status.ABANDONED
        session.save(update_fields=["status", "last_activity_at"])
    return session


def get_featured_challenge(mode=None):
    qs = Challenge.objects.filter(is_active=True, is_featured=True).select_related("game_mode")
    for challenge in qs:
        if challenge.is_live and (mode is None or challenge.game_mode_id == mode.id):
            return challenge
    return None


def utc_day_bounds(day=None):
    """Return (date, start_dt, end_dt) in UTC for a given date (defaults to today)."""
    target_day = day or timezone.now().astimezone(dt_timezone.utc).date()
    start_dt = datetime.combine(target_day, time.min, tzinfo=dt_timezone.utc)
    end_dt = start_dt + timedelta(days=1)
    return target_day, start_dt, end_dt


def _select_daily_clips(mode, day):
    """Deterministic clip selection shared by every player for a UTC date."""
    rounds = max(1, min(mode.default_rounds, 20))
    clips = list(
        Clip.objects.filter(
            game_mode=mode, is_published=True, deleted_at__isnull=True
        ).order_by("id")
    )
    if len(clips) < rounds:
        raise ValueError(
            f"{mode.title} needs {rounds} published clips before the daily challenge can start."
        )

    split_clips = [c for c in clips if c.setup_asset and c.reveal_asset]
    if len(split_clips) >= rounds:
        clips = split_clips

    rng = random.Random(f"vct-instinct-daily:{mode.slug}:{day.isoformat()}")
    pos_pool = [c for c in clips if c.correct_answer == Clip.Outcome.POSITIVE]
    neg_pool = [c for c in clips if c.correct_answer == Clip.Outcome.NEGATIVE]
    rng.shuffle(pos_pool)
    rng.shuffle(neg_pool)

    selected = []
    for _ in range(rounds):
        if pos_pool and neg_pool:
            bucket = pos_pool if rng.random() < 0.5 else neg_pool
        elif pos_pool:
            bucket = pos_pool
        else:
            bucket = neg_pool
        selected.append(bucket.pop(0))
    return selected


@transaction.atomic
def start_daily_session(*, mode, user=None, day=None):
    """Start today's deterministic daily challenge.

    Signed-in players get one official daily run per UTC date: calling this
    again returns their existing in-progress or completed session instead of
    creating a fresh attempt. Guests can play today's exact clips with a token.
    """
    target_day, start_dt, end_dt = utc_day_bounds(day)
    if user and user.is_authenticated:
        existing = (
            GameSession.objects.filter(
                user=user,
                game_mode=mode,
                session_type=GameSession.SessionType.DAILY,
                started_at__gte=start_dt,
                started_at__lt=end_dt,
            )
            .exclude(status=GameSession.Status.ABANDONED)
            .order_by("-started_at")
            .first()
        )
        if existing:
            return existing, None, False

    clips = _select_daily_clips(mode, target_day)
    scoring = _merge_scoring(mode, None)

    guest_token = None
    guest_hash = None
    if not user or not user.is_authenticated:
        guest_token, guest_hash = GameSession.create_guest_token()
        user = None

    session = GameSession.objects.create(
        user=user,
        guest_token_hash=guest_hash,
        game_mode=mode,
        session_type=GameSession.SessionType.DAILY,
        total_rounds=len(clips),
        scoring_config=scoring,
    )
    SessionClip.objects.bulk_create(
        [
            SessionClip(session=session, clip=clip, order=index + 1)
            for index, clip in enumerate(clips)
        ]
    )
    logger.info("Created daily session %s (%s) with %s rounds", session.id, target_day, len(clips))
    return session, guest_token, True


def get_daily_summary(*, mode, request=None, user=None, day=None):
    """Public daily challenge metadata + top 10 standings for the UTC date."""
    target_day, start_dt, end_dt = utc_day_bounds(day)
    rounds = max(1, min(mode.default_rounds, 20))
    user_session = None
    if user and getattr(user, "is_authenticated", False):
        session = (
            GameSession.objects.filter(
                user=user,
                game_mode=mode,
                session_type=GameSession.SessionType.DAILY,
                started_at__gte=start_dt,
                started_at__lt=end_dt,
            )
            .exclude(status=GameSession.Status.ABANDONED)
            .order_by("-started_at")
            .first()
        )
        if session:
            user_session = {
                "id": str(session.id),
                "status": session.status,
                "total_score": session.total_score,
                "correct_predictions": session.correct_predictions,
                "total_rounds": session.total_rounds,
                "answered_count": session.answered_count,
                "accuracy": session.accuracy,
                "rating": session.rating,
            }

    top_sessions = (
        GameSession.objects.filter(
            game_mode=mode,
            session_type=GameSession.SessionType.DAILY,
            status=GameSession.Status.COMPLETED,
            user__isnull=False,
            started_at__gte=start_dt,
            started_at__lt=end_dt,
        )
        .select_related("user", "user__profile")
        .order_by("-total_score", "-correct_predictions", "completed_at")[:10]
    )

    class _Ctx:
        def __init__(self, req):
            self.context = {"request": req}

    serializer_stub = _Ctx(request)
    current_uid = user.id if user and getattr(user, "is_authenticated", False) else None
    leaderboard = []
    for index, entry in enumerate(top_sessions, start=1):
        profile = getattr(entry.user, "profile", None)
        leaderboard.append(
            {
                "rank": index,
                "username": entry.user.username,
                "display_name": profile.name if profile else entry.user.username,
                "avatar_url": absolute_file_url(serializer_stub, profile.avatar) if profile else None,
                "score": entry.total_score,
                "correct_predictions": entry.correct_predictions,
                "total_rounds": entry.total_rounds,
                "accuracy": entry.accuracy,
                "best_streak": entry.best_streak,
                "is_current_user": current_uid == entry.user_id,
            }
        )

    return {
        "date": target_day.isoformat(),
        "next_reset_at": end_dt.isoformat(),
        "rounds": rounds,
        "mode_slug": mode.slug,
        "mode_title": mode.title,
        "user_session": user_session,
        "leaderboard": leaderboard,
    }


@transaction.atomic
def claim_guest_session(*, session_id, guest_token, user):
    """Attach a guest session (and its completed stats) to an authenticated user.

    Anti-cheese guard for daily runs: if the user already has a non-abandoned
    daily session on the same UTC date, refuse to replace or duplicate it.
    """
    from apps.achievements.services import evaluate_achievements
    from apps.predictions.services import _update_profile

    session = (
        GameSession.objects.select_for_update(of=("self",))
        .select_related("game_mode")
        .filter(pk=session_id)
        .first()
    )
    if session is None:
        return None, False, "not_found", []

    if session.user_id is not None:
        if session.user_id == user.id:
            return session, False, "already_claimed", []
        raise PermissionDenied("This session belongs to another player.")

    if not guest_token or session.guest_token_hash != GameSession.hash_guest_token(guest_token):
        raise PermissionDenied("A valid guest session token is required.")

    if session.session_type == GameSession.SessionType.DAILY:
        session_day = session.started_at.astimezone(dt_timezone.utc).date()
        _, start_dt, end_dt = utc_day_bounds(session_day)
        existing_daily = (
            GameSession.objects.filter(
                user=user,
                game_mode=session.game_mode,
                session_type=GameSession.SessionType.DAILY,
                started_at__gte=start_dt,
                started_at__lt=end_dt,
            )
            .exclude(pk=session.pk)
            .exclude(status=GameSession.Status.ABANDONED)
            .first()
        )
        if existing_daily:
            return existing_daily, False, "already_played_today", []

    session.user = user
    session.guest_token_hash = None
    session.save(update_fields=["user", "guest_token_hash", "last_activity_at"])
    Prediction.objects.filter(game_session=session).update(user=user)

    new_achievements = []
    if session.status == GameSession.Status.COMPLETED:
        profile = user.profile
        _update_profile(profile, session)
        profile.refresh_from_db()
        new_achievements = evaluate_achievements(user)

    logger.info("Claimed guest session %s for user %s (status=%s)", session.id, user.id, session.status)
    return session, True, "claimed", new_achievements
