from django.urls import path

from apps.leaderboard.views import LeaderboardView

urlpatterns = [path("leaderboard/", LeaderboardView.as_view(), name="leaderboard")]
