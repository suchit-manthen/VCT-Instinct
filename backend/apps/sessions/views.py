import logging

from django.db import transaction
from django.db.models import Prefetch, Q
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.exceptions import ValidationError
from rest_framework.generics import ListAPIView
from rest_framework.permissions import AllowAny, IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.achievements.serializers import UserAchievementSerializer
from apps.clips.serializers import ClipRevealSerializer
from apps.games.models import GameMode
from apps.predictions.models import Prediction
from apps.predictions.services import get_crowd_splits, submit_prediction
from apps.sessions.models import Challenge, ChallengeClip, GameSession, SessionClip
from apps.sessions.serializers import (
    ChallengeAdminSerializer,
    ChallengePublicSerializer,
    PredictionSubmitSerializer,
    SessionDetailSerializer,
    SessionHistorySerializer,
    SessionResultsSerializer,
    StartSessionSerializer,
)
from apps.sessions.services import (
    abandon_session,
    claim_guest_session,
    create_session,
    get_daily_summary,
    session_for_request,
    start_daily_session,
)

logger = logging.getLogger(__name__)


def _session_queryset():
    return GameSession.objects.select_related(
        "game_mode", "challenge", "user", "user__profile"
    ).prefetch_related(
        Prefetch(
            "session_clips",
            queryset=SessionClip.objects.select_related(
                "clip", "clip__game_mode"
            ).order_by("order"),
        ),
        Prefetch(
            "predictions",
            queryset=Prediction.objects.select_related("clip").order_by("submitted_at"),
        ),
    )


def serialize_session(session, serializer_class, request, **extra_context):
    prediction_map = {prediction.clip_id: prediction for prediction in session.predictions.all()}
    context = {
        "request": request,
        "prediction_map": prediction_map,
        **extra_context,
    }
    if serializer_class is SessionResultsSerializer and "crowd_split_map" not in context:
        clip_ids = [sc.clip_id for sc in session.session_clips.all()]
        context["crowd_split_map"] = get_crowd_splits(clip_ids)
    return serializer_class(session, context=context).data


class StartSessionView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "session_start"

    def post(self, request):
        serializer = StartSessionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        mode = serializer.validated_data["mode"]
        challenge = serializer.validated_data.get("challenge_obj")
        try:
            session, guest_token = create_session(
                mode=mode,
                challenge=challenge,
                user=request.user if request.user.is_authenticated else None,
            )
        except ValueError as exc:
            raise ValidationError({"detail": str(exc)})

        session = _session_queryset().get(pk=session.pk)
        try:
            payload = serialize_session(session, SessionDetailSerializer, request)
        except Exception as exc:
            # The player never received this session, so it must not linger as an
            # in-progress game. Log only the error type: exception messages from
            # storage backends can contain presigned URLs.
            logger.error(
                "Failed to serialize new session %s (%s); marking it abandoned",
                session.pk,
                type(exc).__name__,
            )
            abandon_session(session)
            raise
        payload["guest_token"] = guest_token
        return Response(payload, status=status.HTTP_201_CREATED)


class SessionDetailView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, session_id):
        session = session_for_request(request, session_id)
        session = _session_queryset().get(pk=session.pk)
        return Response(serialize_session(session, SessionDetailSerializer, request))


class PredictionSubmitView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "prediction"

    def post(self, request, session_id):
        session = session_for_request(request, session_id)
        serializer = PredictionSubmitSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        prediction, updated, new_achievements = submit_prediction(
            session_id=session.id,
            clip_id=serializer.validated_data["clip_id"],
            selected_answer=serializer.validated_data["selected_answer"],
        )
        updated = _session_queryset().get(pk=updated.pk)
        payload = serialize_session(updated, SessionDetailSerializer, request)
        reveal = ClipRevealSerializer(
            prediction.clip, context={"request": request}
        ).data
        crowd_split = get_crowd_splits([prediction.clip_id]).get(prediction.clip_id)
        return Response(
            {
                "locked": True,
                "reveal_url": reveal["reveal_url"],
                "reveal_duration": reveal["reveal_duration"],
                "reveal": reveal,
                "crowd_split": crowd_split,
                "prediction": {
                    "selected_answer": prediction.selected_answer,
                    "correct_answer": prediction.clip.correct_answer,
                    "is_correct": prediction.is_correct,
                    "points_awarded": prediction.points_awarded,
                    "bonus_points": prediction.bonus_points,
                    "total_points": prediction.points_awarded + prediction.bonus_points,
                },
                "new_achievements": UserAchievementSerializer(
                    new_achievements, many=True
                ).data,
                "session_completed": updated.status == GameSession.Status.COMPLETED,
                "session": payload,
            }
        )


class SessionResultsView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, session_id):
        session = session_for_request(request, session_id, require_completed=True)
        session = _session_queryset().get(pk=session.pk)
        return Response(
            serialize_session(session, SessionResultsSerializer, request)
        )


class AbandonSessionView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, session_id):
        session = session_for_request(request, session_id)
        abandon_session(session)
        return Response({"status": session.status})


class ClaimSessionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, session_id):
        guest_token = request.headers.get("X-Guest-Token") or (
            request.data.get("guest_token") if isinstance(request.data, dict) else None
        )
        session, claimed, reason, new_achievements = claim_guest_session(
            session_id=session_id,
            guest_token=guest_token,
            user=request.user,
        )
        if reason == "not_found":
            return Response(
                {"detail": "Session not found.", "claimed": False, "reason": reason},
                status=status.HTTP_404_NOT_FOUND,
            )
        return Response(
            {
                "claimed": claimed,
                "reason": reason,
                "session_id": str(session.id) if session else None,
                "session_status": session.status if session else None,
                "session_type": session.session_type if session else None,
                "new_achievements": UserAchievementSerializer(
                    new_achievements, many=True
                ).data,
            }
        )


def _resolve_daily_mode(slug=None):
    qs = GameMode.objects.filter(is_active=True, is_coming_soon=False).order_by("sort_order", "title")
    if slug:
        return qs.filter(slug=slug).first()
    return qs.first()


class DailyChallengeView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        mode = _resolve_daily_mode(request.query_params.get("game_mode"))
        if not mode:
            raise ValidationError({"detail": "No active game mode is available right now."})
        return Response(
            get_daily_summary(
                mode=mode,
                request=request,
                user=request.user if request.user.is_authenticated else None,
            )
        )


class DailyChallengeStartView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "session_start"

    def post(self, request):
        mode = _resolve_daily_mode(request.data.get("game_mode") if isinstance(request.data, dict) else None)
        if not mode:
            raise ValidationError({"detail": "No active game mode is available right now."})
        try:
            session, guest_token, created = start_daily_session(
                mode=mode,
                user=request.user if request.user.is_authenticated else None,
            )
        except ValueError as exc:
            raise ValidationError({"detail": str(exc)})

        session = _session_queryset().get(pk=session.pk)
        try:
            payload = serialize_session(session, SessionDetailSerializer, request)
        except Exception as exc:
            logger.error(
                "Failed to serialize daily session %s (%s)",
                session.pk,
                type(exc).__name__,
            )
            if created:
                abandon_session(session)
            raise
        payload["guest_token"] = guest_token
        payload["existing"] = not created
        return Response(
            payload,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class SessionHistoryView(ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = SessionHistorySerializer
    pagination_class = None

    def get_queryset(self):
        return (
            GameSession.objects.filter(user=self.request.user)
            .exclude(status=GameSession.Status.ABANDONED)
            .select_related("game_mode")
            .order_by("-started_at")[:20]
        )


class ChallengeListView(ListAPIView):
    permission_classes = [AllowAny]
    serializer_class = ChallengePublicSerializer
    pagination_class = None

    def get_queryset(self):
        now = timezone.now()
        qs = Challenge.objects.filter(is_active=True).select_related("game_mode")
        qs = qs.filter(
            Q(starts_at__isnull=True) | Q(starts_at__lte=now),
            Q(ends_at__isnull=True) | Q(ends_at__gte=now),
        )
        mode = self.request.query_params.get("game_mode")
        featured = self.request.query_params.get("featured")
        if mode:
            qs = qs.filter(game_mode__slug=mode)
        if featured in {"1", "true", "yes"}:
            qs = qs.filter(is_featured=True)
        return qs.prefetch_related("clips")


def _sync_challenge_clips(challenge, clip_ids):
    if clip_ids is None:
        return
    ChallengeClip.objects.filter(challenge=challenge).delete()
    ChallengeClip.objects.bulk_create(
        [
            ChallengeClip(challenge=challenge, clip_id=clip_id, order=index + 1)
            for index, clip_id in enumerate(clip_ids)
        ]
    )


class AdminChallengeViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAdminUser]
    serializer_class = ChallengeAdminSerializer
    pagination_class = None

    def get_queryset(self):
        return Challenge.objects.select_related("game_mode").prefetch_related("clips")

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        clip_ids = serializer.validated_data.pop("_clip_ids", [])
        challenge = serializer.save()
        _sync_challenge_clips(challenge, clip_ids)
        out = ChallengeAdminSerializer(challenge, context={"request": request})
        return Response(out.data, status=status.HTTP_201_CREATED)

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        clip_ids = serializer.validated_data.pop("_clip_ids", None)
        challenge = serializer.save()
        _sync_challenge_clips(challenge, clip_ids)
        out = ChallengeAdminSerializer(challenge, context={"request": request})
        return Response(out.data)
