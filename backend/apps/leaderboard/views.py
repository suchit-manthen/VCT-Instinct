from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.leaderboard.services import leaderboard_entries


class LeaderboardView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        period = request.query_params.get("period", "weekly")
        sort = request.query_params.get("sort", "score")
        if period not in {"daily", "weekly", "alltime"}:
            period = "weekly"
        if sort not in {"score", "accuracy", "streak"}:
            sort = "score"
        return Response(
            leaderboard_entries(period=period, sort=sort, request=request)
        )
