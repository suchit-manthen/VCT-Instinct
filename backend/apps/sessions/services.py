import logging
import random

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from apps.clips.models import Clip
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
