from django.db.models import Count, Q
from rest_framework import viewsets
from rest_framework.generics import ListAPIView, RetrieveAPIView
from rest_framework.permissions import AllowAny, IsAdminUser

from apps.games.models import GameMode
from apps.games.serializers import GameModeAdminSerializer, GameModePublicSerializer


def _mode_queryset():
    return GameMode.objects.annotate(
        published_clip_count=Count(
            "clips",
            filter=Q(clips__is_published=True, clips__deleted_at__isnull=True),
        )
    ).order_by("sort_order", "title")


class GameModeListAPIView(ListAPIView):
    permission_classes = [AllowAny]
    serializer_class = GameModePublicSerializer
    pagination_class = None

    def get_queryset(self):
        return _mode_queryset()


class GameModeDetailAPIView(RetrieveAPIView):
    permission_classes = [AllowAny]
    serializer_class = GameModePublicSerializer
    lookup_field = "slug"

    def get_queryset(self):
        return _mode_queryset()


class AdminGameModeViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAdminUser]
    serializer_class = GameModeAdminSerializer
    lookup_field = "slug"
    pagination_class = None
    http_method_names = ["get", "post", "patch", "put", "delete", "head", "options"]

    def get_queryset(self):
        return _mode_queryset()

    def perform_destroy(self, instance):
        instance.is_active = False
        instance.is_coming_soon = True
        instance.save(update_fields=["is_active", "is_coming_soon"])
