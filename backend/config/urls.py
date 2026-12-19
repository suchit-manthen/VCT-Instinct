from django.conf import settings
from django.contrib import admin
from django.db import connection
from django.http import JsonResponse
from django.urls import include, path, re_path
from rest_framework.routers import DefaultRouter
from rest_framework.permissions import AllowAny
from rest_framework.views import APIView

from apps.clips.views import AdminClipViewSet
from apps.common.media import serve_media
from apps.games.views import AdminGameModeViewSet
from apps.sessions.views import AdminChallengeViewSet

admin.site.site_header = "VCT INSTINCT Control Room"
admin.site.site_title = "VCT INSTINCT Admin"
admin.site.index_title = "Clutch or Choke operations"


class HealthView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
            database = "ok"
        except Exception:
            database = "error"
        return JsonResponse(
            {"status": "ok" if database == "ok" else "degraded", "database": database}
        )


router = DefaultRouter()
router.register("admin/clips", AdminClipViewSet, basename="admin-clips")
router.register("admin/games", AdminGameModeViewSet, basename="admin-games")
router.register("admin/challenges", AdminChallengeViewSet, basename="admin-challenges")

api_patterns = [
    path("health/", HealthView.as_view(), name="health"),
    path("", include("apps.accounts.urls")),
    path("", include("apps.games.urls")),
    path("", include("apps.sessions.urls")),
    path("", include("apps.leaderboard.urls")),
    path("", include("apps.analytics.urls")),
    path("", include(router.urls)),
]

urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("api/", include(api_patterns)),
]

if settings.DEBUG:
    urlpatterns += [
        re_path(r"^media/(?P<path>.*)$", serve_media, name="dev-media"),
    ]
