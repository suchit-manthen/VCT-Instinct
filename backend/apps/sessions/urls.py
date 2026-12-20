from django.urls import path

from apps.sessions.views import (
    AbandonSessionView,
    ChallengeListView,
    ClaimSessionView,
    DailyChallengeStartView,
    DailyChallengeView,
    PredictionSubmitView,
    SessionDetailView,
    SessionHistoryView,
    SessionResultsView,
    StartSessionView,
)

urlpatterns = [
    path("challenges/", ChallengeListView.as_view(), name="challenge-list"),
    path("daily/", DailyChallengeView.as_view(), name="daily-challenge"),
    path("daily/start/", DailyChallengeStartView.as_view(), name="daily-challenge-start"),
    path("sessions/start/", StartSessionView.as_view(), name="session-start"),
    path("sessions/history/", SessionHistoryView.as_view(), name="session-history"),
    path("sessions/<uuid:session_id>/", SessionDetailView.as_view(), name="session-detail"),
    path(
        "sessions/<uuid:session_id>/predictions/",
        PredictionSubmitView.as_view(),
        name="prediction-submit",
    ),
    path(
        "sessions/<uuid:session_id>/results/",
        SessionResultsView.as_view(),
        name="session-results",
    ),
    path(
        "sessions/<uuid:session_id>/abandon/",
        AbandonSessionView.as_view(),
        name="session-abandon",
    ),
    path(
        "sessions/<uuid:session_id>/claim/",
        ClaimSessionView.as_view(),
        name="session-claim",
    ),
]
