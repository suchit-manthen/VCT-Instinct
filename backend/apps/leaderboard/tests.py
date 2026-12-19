from django.contrib.auth.models import User
from django.test import TestCase

from apps.accounts.models import UserProfile
from apps.leaderboard.services import leaderboard_entries


class DemoLeaderboardFilterTests(TestCase):
    def test_reserved_demo_accounts_are_not_ranked(self):
        demo = User.objects.create_user("seeded-demo", email="seeded-demo@example.invalid")
        real = User.objects.create_user("community-player", email="player@example.com")
        UserProfile.objects.filter(user=demo).update(total_xp=9000)
        UserProfile.objects.filter(user=real).update(total_xp=100)

        board = leaderboard_entries(period="alltime", sort="score")

        self.assertEqual([entry["username"] for entry in board["entries"]], ["community-player"])
