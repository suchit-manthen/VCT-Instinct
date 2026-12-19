from django.contrib.auth import authenticate
from django.contrib.auth.models import User
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.accounts.models import UserProfile, UserProgress
from apps.accounts.serializers import (
    LoginSerializer,
    MeSerializer,
    ProfileUpdateSerializer,
    RegisterSerializer,
    UserProfilePublicSerializer,
    UserProgressSerializer,
)
from apps.achievements.models import Achievement, UserAchievement
from apps.achievements.serializers import AchievementSerializer
from apps.sessions.models import GameSession
from apps.sessions.serializers import SessionHistorySerializer


def _token_response(user, request, status_code=status.HTTP_200_OK):
    token, _ = Token.objects.get_or_create(user=user)
    return Response(
        {
            "token": token.key,
            "user": MeSerializer(user, context={"request": request}).data,
        },
        status=status_code,
    )


class RegisterView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    @transaction.atomic
    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return _token_response(user, request, status.HTTP_201_CREATED)


class LoginView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = authenticate(
            request,
            username=serializer.validated_data["username"],
            password=serializer.validated_data["password"],
        )
        if not user or not user.is_active:
            return Response(
                {"detail": "Invalid username or password."},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        return _token_response(user, request)


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        Token.objects.filter(user=request.user).delete()
        return Response({"detail": "Signed out."})


class MeView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get(self, request):
        return Response(MeSerializer(request.user, context={"request": request}).data)

    def patch(self, request):
        serializer = ProfileUpdateSerializer(
            request.user.profile, data=request.data, partial=True
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(
            MeSerializer(request.user, context={"request": request}).data
        )


class PublicProfileView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, username):
        profile = get_object_or_404(
            UserProfile.objects.select_related("user"),
            user__username__iexact=username,
        )
        unlocked = list(
            UserAchievement.objects.filter(user=profile.user).select_related("achievement")
        )
        unlocked_map = {
            item.achievement.code: item.unlocked_at for item in unlocked
        }
        achievements = AchievementSerializer(
            Achievement.objects.all(),
            many=True,
            context={"unlocked_map": unlocked_map},
        ).data
        recent = (
            GameSession.objects.filter(
                user=profile.user, status=GameSession.Status.COMPLETED
            )
            .select_related("game_mode")
            .order_by("-completed_at")[:5]
        )
        rank = UserProfile.objects.filter(total_xp__gt=profile.total_xp).count() + 1
        mode_progress = (
            UserProgress.objects.filter(user=profile.user)
            .select_related("game_mode")
            .order_by("-total_xp")
        )
        return Response(
            {
                "profile": {
                    **UserProfilePublicSerializer(
                        profile, context={"request": request}
                    ).data,
                    "rank": rank,
                },
                "achievements": achievements,
                "mode_progress": UserProgressSerializer(mode_progress, many=True).data,
                "recent_sessions": SessionHistorySerializer(
                    recent, many=True, context={"request": request}
                ).data,
                "is_self": bool(
                    request.user.is_authenticated and request.user.id == profile.user_id
                ),
            }
        )
