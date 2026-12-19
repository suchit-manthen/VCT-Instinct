from django.urls import path

from apps.games.home_views import HomeView
from apps.games.views import GameModeDetailAPIView, GameModeListAPIView

urlpatterns = [
    path("home/", HomeView.as_view(), name="home"),
    path("games/", GameModeListAPIView.as_view(), name="game-list"),
    path("games/<slug:slug>/", GameModeDetailAPIView.as_view(), name="game-detail"),
]
