from django.db.models import Count, Q
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from apps.clips.models import Clip
from apps.clips.serializers import ClipGameplaySerializer
from apps.games.models import GameMode
from apps.games.serializers import GameModePublicSerializer
from apps.sessions.models import GameSession
from apps.sessions.serializers import ChallengePublicSerializer
from apps.sessions.services import get_featured_challenge
from apps.analytics.services import community_stats


class HomeView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        modes = GameMode.objects.annotate(
            published_clip_count=Count(
                "clips",
                filter=Q(clips__is_published=True, clips__deleted_at__isnull=True),
            )
        ).order_by("sort_order", "title")
        featured_mode = next(
            (
                mode
                for mode in modes
                if mode.is_active and not mode.is_coming_soon and mode.published_clip_count
            ),
            None,
        )
        published_qs = Clip.objects.filter(
            is_published=True, deleted_at__isnull=True
        ).select_related("game_mode")
        recent_clips = list(
            published_qs.exclude(setup_asset="").exclude(setup_asset__isnull=True)[:4]
        ) or list(published_qs[:4])
        challenge = get_featured_challenge(featured_mode) if featured_mode else None
        return Response(
            {
                "featured_mode": GameModePublicSerializer(
                    featured_mode, context={"request": request}
                ).data
                if featured_mode
                else None,
                "modes": GameModePublicSerializer(
                    modes, many=True, context={"request": request}
                ).data,
                "featured_challenge": ChallengePublicSerializer(
                    challenge, context={"request": request}
                ).data
                if challenge
                else None,
                "recent_clips": ClipGameplaySerializer(
                    recent_clips, many=True, context={"request": request}
                ).data,
                "stats": community_stats(),
            }
        )
