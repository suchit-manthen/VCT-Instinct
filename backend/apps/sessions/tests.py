from datetime import timedelta
from unittest.mock import patch

import boto3
from django.contrib.auth.models import User
from django.test import override_settings
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase

from apps.accounts.models import UserProfile, UserProgress
from apps.achievements.models import Achievement, UserAchievement
from apps.clips.models import Clip
from apps.games.models import GameMode
from apps.predictions.models import Prediction
from apps.predictions.services import submit_prediction
from apps.sessions.models import Challenge, ChallengeClip, GameSession
from apps.sessions.services import create_session
from config.r2_storage import reset_presign_clients
from config.storage import s3_storage_settings


class GameplayAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.mode = GameMode.objects.create(
            slug="clutch-or-choke",
            title="Clutch or Choke?",
            description="Test mode",
            question="WHAT HAPPENS NEXT?",
            positive_label="CLUTCH",
            negative_label="CHOKE",
            difficulty="medium",
            is_active=True,
            is_coming_soon=False,
            default_rounds=10,
        )
        cls.other_mode = GameMode.objects.create(
            slug="will-she-ace",
            title="Will She Ace?",
            description="Not live",
            difficulty="hard",
            is_active=True,
            is_coming_soon=True,
        )
        cls.clips = []
        for index in range(10):
            cls.clips.append(
                Clip.objects.create(
                    title=f"Test clip {index + 1}",
                    description="Test setup",
                    game_mode=cls.mode,
                    video_asset=f"demo/clips/test-{index}.mp4",
                    start_timestamp=1,
                    prediction_timestamp=9.2,
                    end_timestamp=16,
                    correct_answer="positive" if index % 2 == 0 else "negative",
                    difficulty="easy",
                    context={"agent": "Jett", "map": "Ascent"},
                    is_published=True,
                )
            )
        cls.challenge = Challenge.objects.create(
            name="Test Gauntlet",
            slug="test-gauntlet",
            game_mode=cls.mode,
            rounds=10,
            is_active=True,
            is_featured=True,
            scoring_config={
                "difficulty_points": {"easy": 500},
                "perfect_bonus": 500,
            },
        )
        for index, clip in enumerate(cls.clips):
            ChallengeClip.objects.create(challenge=cls.challenge, clip=clip, order=index + 1)
        cls.achievement = Achievement.objects.create(
            code="first-blood",
            name="First Blood",
            description="First correct",
            icon="crosshair",
            criteria_type="correct_predictions",
            threshold=1,
        )
        cls.streak_achievement = Achievement.objects.create(
            code="on-fire",
            name="On Fire",
            description="Five streak",
            icon="flame",
            criteria_type="best_streak",
            threshold=5,
        )

    def start_guest(self):
        response = self.client.post(
            "/api/sessions/start/",
            {"game_mode": "clutch-or-choke"},
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.data)
        return response.data

    def auth(self, user):
        token, _ = Token.objects.get_or_create(user=user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")

    def make_user(self, username):
        user = User.objects.create_user(username=username, password="StrongPass!234")
        return user

    def test_start_payload_hides_correct_answer(self):
        data = self.start_guest()
        self.assertIn("guest_token", data)
        self.assertEqual(data["status"], "in_progress")
        self.assertEqual(len(data["rounds"]), 10)
        self.assertNotIn("correct_answer", str(data))
        self.assertNotIn("title", data["rounds"][0]["clip"])
        self.assertNotIn("type", data["rounds"][0]["clip"].get("context", {}))
        self.assertEqual(data["rounds"][0]["prediction"], None)

    def test_guest_ownership_requires_matching_token(self):
        data = self.start_guest()
        session_id = data["id"]
        token = data["guest_token"]

        missing = self.client.get(f"/api/sessions/{session_id}/")
        self.assertEqual(missing.status_code, 403)

        wrong = self.client.get(
            f"/api/sessions/{session_id}/", HTTP_X_GUEST_TOKEN="not-the-token"
        )
        self.assertEqual(wrong.status_code, 403)

        valid = self.client.get(
            f"/api/sessions/{session_id}/", HTTP_X_GUEST_TOKEN=token
        )
        self.assertEqual(valid.status_code, 200)

    def test_timing_guard_blocks_instant_prediction(self):
        data = self.start_guest()
        response = self.client.post(
            f"/api/sessions/{data['id']}/predictions/",
            {"clip_id": data["rounds"][0]["clip"]["id"], "selected_answer": "positive"},
            format="json",
            HTTP_X_GUEST_TOKEN=data["guest_token"],
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("Watch the setup", str(response.data))

    def test_prediction_api_locks_and_returns_outcome(self):
        data = self.start_guest()
        session = GameSession.objects.get(pk=data["id"])
        GameSession.objects.filter(pk=session.pk).update(
            started_at=timezone.now() - timedelta(seconds=30),
            last_activity_at=timezone.now() - timedelta(seconds=30),
        )
        clip_id = data["rounds"][0]["clip"]["id"]
        clip = Clip.objects.get(pk=clip_id)
        response = self.client.post(
            f"/api/sessions/{data['id']}/predictions/",
            {"clip_id": clip_id, "selected_answer": clip.correct_answer},
            format="json",
            HTTP_X_GUEST_TOKEN=data["guest_token"],
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(response.data["locked"])
        self.assertTrue(response.data["prediction"]["is_correct"])
        self.assertEqual(response.data["prediction"]["points_awarded"], 100)
        self.assertEqual(
            response.data["prediction"]["correct_answer"], clip.correct_answer
        )

        session.refresh_from_db()
        self.assertEqual(session.total_score, 100)
        self.assertEqual(session.correct_predictions, 1)

        GameSession.objects.filter(pk=session.pk).update(
            last_activity_at=timezone.now() - timedelta(seconds=30)
        )
        duplicate = self.client.post(
            f"/api/sessions/{data['id']}/predictions/",
            {"clip_id": clip_id, "selected_answer": clip.correct_answer},
            format="json",
            HTTP_X_GUEST_TOKEN=data["guest_token"],
        )
        self.assertEqual(duplicate.status_code, 400)
        self.assertIn("already locked", str(duplicate.data))

        detail = self.client.get(
            f"/api/sessions/{data['id']}/", HTTP_X_GUEST_TOKEN=data["guest_token"]
        )
        self.assertEqual(detail.status_code, 200)
        self.assertNotIn("correct_answer", str(detail.data))
        self.assertTrue(detail.data["rounds"][0]["prediction"]["is_correct"])

    def test_five_round_perfect_session(self):
        user = self.make_user("fiveroundplayer")
        challenge = Challenge.objects.create(
            name="Five round test",
            slug="five-round-test",
            game_mode=self.mode,
            rounds=5,
            is_active=True,
            scoring_config={},
        )
        for index, clip in enumerate(self.clips):
            ChallengeClip.objects.create(challenge=challenge, clip=clip, order=index + 1)
        session, _ = create_session(
            mode=self.mode, challenge=challenge, user=user
        )
        self.assertEqual(session.total_rounds, 5)
        for session_clip in session.session_clips.select_related("clip").order_by("order"):
            submit_prediction(
                session_id=session.id,
                clip_id=session_clip.clip_id,
                selected_answer=session_clip.clip.correct_answer,
                enforce_timing=False,
            )
        session.refresh_from_db()
        self.assertEqual(session.status, GameSession.Status.COMPLETED)
        self.assertEqual(session.correct_predictions, 5)
        self.assertEqual(session.perfect_bonus, 250)
        self.assertEqual(session.total_score, 850)
        progress = UserProgress.objects.get(user=user, game_mode=self.mode)
        self.assertEqual(progress.games_played, 1)
        self.assertEqual(progress.total_xp, 850)
        user.profile.refresh_from_db()
        self.assertEqual(user.profile.perfect_sessions, 1)

    def test_scoring_streaks_perfect_bonus_and_profile(self):
        user = self.make_user("perfectplayer")
        session, _ = create_session(mode=self.mode, user=user)
        for session_clip in session.session_clips.select_related("clip").order_by("order"):
            submit_prediction(
                session_id=session.id,
                clip_id=session_clip.clip_id,
                selected_answer=session_clip.clip.correct_answer,
                enforce_timing=False,
            )
        session.refresh_from_db()
        profile = UserProfile.objects.get(user=user)
        # 10 easy clips: 1000 base + 25 (3 streak) + 75 (5 streak) + 250 perfect.
        self.assertEqual(session.total_score, 1350)
        self.assertEqual(session.base_points_total, 1000)
        self.assertEqual(session.streak_bonus_total, 100)
        self.assertEqual(session.perfect_bonus, 250)
        self.assertEqual(session.status, GameSession.Status.COMPLETED)
        self.assertEqual(session.correct_predictions, 10)
        self.assertEqual(session.best_streak, 10)
        self.assertEqual(profile.games_played, 1)
        self.assertEqual(profile.total_xp, 1350)
        self.assertEqual(profile.predictions_made, 10)
        self.assertEqual(profile.correct_predictions, 10)
        self.assertEqual(profile.perfect_sessions, 1)
        self.assertEqual(profile.accuracy, 100.0)
        self.assertEqual(profile.best_streak, 10)
        progress = UserProgress.objects.get(user=user, game_mode=self.mode)
        self.assertEqual(progress.games_played, 1)
        self.assertEqual(progress.total_xp, 1350)
        self.assertEqual(progress.correct_predictions, 10)
        self.assertEqual(progress.accuracy, 100.0)
        self.assertTrue(
            UserAchievement.objects.filter(user=user, achievement=self.achievement).exists()
        )
        self.assertTrue(
            UserAchievement.objects.filter(
                user=user, achievement=self.streak_achievement
            ).exists()
        )

    def test_challenge_scoring_snapshot_overrides_difficulty(self):
        user = self.make_user("challenger")
        session, _ = create_session(
            mode=self.mode, challenge=self.challenge, user=user
        )
        self.assertEqual(session.scoring_config["difficulty_points"]["easy"], 500)
        for session_clip in session.session_clips.select_related("clip").order_by("order"):
            submit_prediction(
                session_id=session.id,
                clip_id=session_clip.clip_id,
                selected_answer=session_clip.clip.correct_answer,
                enforce_timing=False,
            )
        session.refresh_from_db()
        self.assertEqual(session.total_score, 5600)

    def test_results_hidden_until_completion_and_include_breakdown(self):
        user = self.make_user("resultsplayer")
        session, _ = create_session(mode=self.mode, user=user)
        self.auth(user)
        incomplete = self.client.get(f"/api/sessions/{session.id}/results/")
        self.assertEqual(incomplete.status_code, 400)

        for session_clip in session.session_clips.select_related("clip").order_by("order"):
            submit_prediction(
                session_id=session.id,
                clip_id=session_clip.clip_id,
                selected_answer=session_clip.clip.correct_answer,
                enforce_timing=False,
            )
        response = self.client.get(f"/api/sessions/{session.id}/results/")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["total_score"], 1350)
        self.assertEqual(len(response.data["rounds"]), 10)
        self.assertIn("correct_answer", response.data["rounds"][0]["prediction"])
        self.assertEqual(response.data["rating"], "Absolute Prediction Machine")
        self.assertIn("score_breakdown", response.data)
        self.assertEqual(response.data["score_breakdown"]["perfect_bonus"], 250)

    def test_other_user_cannot_access_session(self):
        owner = self.make_user("owner")
        intruder = self.make_user("intruder")
        session, _ = create_session(mode=self.mode, user=owner)
        self.auth(intruder)
        response = self.client.get(f"/api/sessions/{session.id}/")
        self.assertEqual(response.status_code, 403)

    def test_coming_soon_mode_cannot_start(self):
        response = self.client.post(
            "/api/sessions/start/",
            {"game_mode": "will-she-ace"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("not playable", str(response.data))

    def test_registration_login_and_profile(self):
        register = self.client.post(
            "/api/auth/register/",
            {
                "username": "newplayer",
                "email": "new@example.com",
                "password": "A-Strong-Pass-2026",
                "password_confirm": "A-Strong-Pass-2026",
                "display_name": "New Player",
            },
            format="json",
        )
        self.assertEqual(register.status_code, 201, register.data)
        token = register.data["token"]
        self.assertEqual(register.data["user"]["profile"]["display_name"], "New Player")

        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token}")
        me = self.client.get("/api/auth/me/")
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.data["username"], "newplayer")

        public = self.client.get("/api/profiles/newplayer/")
        self.assertEqual(public.status_code, 200)
        self.assertEqual(public.data["profile"]["display_name"], "New Player")
        self.assertNotIn("email", str(public.data))

    def test_leaderboard_excludes_guests(self):
        user = self.make_user("rankedplayer")
        session, _ = create_session(mode=self.mode, user=user)
        for session_clip in session.session_clips.select_related("clip").order_by("order"):
            submit_prediction(
                session_id=session.id,
                clip_id=session_clip.clip_id,
                selected_answer=session_clip.clip.correct_answer,
                enforce_timing=False,
            )
        guest_session, _ = create_session(mode=self.mode, user=None)
        for session_clip in guest_session.session_clips.select_related("clip").order_by("order"):
            submit_prediction(
                session_id=guest_session.id,
                clip_id=session_clip.clip_id,
                selected_answer=session_clip.clip.correct_answer,
                enforce_timing=False,
            )

        response = self.client.get("/api/leaderboard/?period=daily&sort=score")
        self.assertEqual(response.status_code, 200)
        usernames = [entry["username"] for entry in response.data["entries"]]
        self.assertIn("rankedplayer", usernames)
        self.assertNotIn("guest", usernames)
        self.assertEqual(response.data["entries"][0]["score"], 1350)

    def test_admin_endpoints_require_staff(self):
        user = self.make_user("normaluser")
        self.auth(user)
        denied = self.client.get("/api/admin/clips/")
        self.assertEqual(denied.status_code, 403)

        admin = User.objects.create_user(
            username="staffuser", password="StrongPass!234", is_staff=True
        )
        self.auth(admin)
        allowed = self.client.get("/api/admin/clips/")
        self.assertEqual(allowed.status_code, 200)

        analytics = self.client.get("/api/admin/analytics/")
        self.assertEqual(analytics.status_code, 200)

    def test_public_mode_listing_does_not_expose_answers(self):
        response = self.client.get("/api/games/")
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("correct_answer", str(response.data))
        response = self.client.get("/api/home/")
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("correct_answer", str(response.data))

    def test_prediction_requires_valid_session_clip(self):
        data = self.start_guest()
        GameSession.objects.filter(pk=data["id"]).update(
            last_activity_at=timezone.now() - timedelta(seconds=30)
        )
        outsider = Clip.objects.create(
            title="Outside clip",
            game_mode=self.mode,
            video_asset="demo/clips/outside.mp4",
            prediction_timestamp=5,
            end_timestamp=10,
            correct_answer="positive",
            is_published=True,
        )
        response = self.client.post(
            f"/api/sessions/{data['id']}/predictions/",
            {"clip_id": str(outsider.id), "selected_answer": "positive"},
            format="json",
            HTTP_X_GUEST_TOKEN=data["guest_token"],
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("not part of this session", str(response.data))


class SessionStartPresigningTests(APITestCase):
    """POST /api/sessions/start/ must presign each round once, with one client."""

    R2_ENV = {
        "R2_ACCESS_KEY_ID": "test-access-key",
        "R2_SECRET_ACCESS_KEY": "test-secret-key",
        "R2_BUCKET_NAME": "mogi-media",
        "R2_ENDPOINT_URL": "https://account.r2.cloudflarestorage.com",
        "R2_REGION": "auto",
        "R2_SIGNED_URLS": "True",
        "R2_PUBLIC_DOMAIN": "",
    }

    @classmethod
    def setUpTestData(cls):
        cls.mode = GameMode.objects.create(
            slug="clutch-or-choke",
            title="Clutch or Choke?",
            description="Test mode",
            question="WHAT HAPPENS NEXT?",
            positive_label="CLUTCH",
            negative_label="CHOKE",
            difficulty="medium",
            is_active=True,
            is_coming_soon=False,
            default_rounds=5,
        )
        for index in range(5):
            Clip.objects.create(
                title=f"Presign clip {index + 1}",
                game_mode=cls.mode,
                video_asset=f"mogi/mogi-{index + 1:02d}.mp4",
                poster=f"mogi/posters/mogi-{index + 1:02d}.jpg",
                start_timestamp=1,
                prediction_timestamp=9,
                end_timestamp=15,
                correct_answer="positive",
                difficulty="easy",
                is_published=True,
            )

    def setUp(self):
        reset_presign_clients()
        self.addCleanup(reset_presign_clients)

    def signed_storages(self):
        options = {
            **s3_storage_settings(self.R2_ENV)["options"],
            # Credentials come from the AWS_* settings in production; pass the
            # fake keys explicitly so boto3 never probes instance metadata.
            "access_key": self.R2_ENV["R2_ACCESS_KEY_ID"],
            "secret_key": self.R2_ENV["R2_SECRET_ACCESS_KEY"],
        }
        return {
            "default": {
                "BACKEND": "config.r2_storage.R2Storage",
                "OPTIONS": options,
            },
            "staticfiles": {
                "BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"
            },
        }

    def test_start_presigns_every_round_once_with_a_single_client(self):
        self.assertFalse(GameMode.objects.filter(slug="clutch-or-choke").count() > 1)

        with override_settings(STORAGES=self.signed_storages()), patch(
            "config.r2_storage.boto3.Session", wraps=boto3.Session
        ) as session_cls:
            response = self.client.post(
                "/api/sessions/start/",
                {"game_mode": "clutch-or-choke"},
                format="json",
            )

        self.assertEqual(response.status_code, 201, getattr(response, "data", None))
        rounds = response.data["rounds"]
        self.assertEqual(len(rounds), 5)

        video_urls = [round_["clip"]["video_url"] for round_ in rounds]
        poster_urls = [round_["clip"]["poster_url"] for round_ in rounds]

        self.assertEqual(len(set(video_urls)), 5)
        self.assertEqual(len(set(poster_urls)), 5)
        for url in video_urls + poster_urls:
            self.assertIn("X-Amz-Signature=", url)
            self.assertIn("account.r2.cloudflarestorage.com", url)
            self.assertNotIn("pub-", url)

        # 5 clips x (video + poster) presigns, all from one boto3 Session.
        self.assertEqual(session_cls.call_count, 1)

    def test_start_response_keys_are_unchanged(self):
        with override_settings(STORAGES=self.signed_storages()):
            response = self.client.post(
                "/api/sessions/start/",
                {"game_mode": "clutch-or-choke"},
                format="json",
            )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(
            set(response.data),
            {
                "id",
                "mode",
                "challenge",
                "session_type",
                "status",
                "total_score",
                "total_rounds",
                "correct_predictions",
                "answered_count",
                "current_round",
                "current_streak",
                "best_streak",
                "highest_round_score",
                "perfect_bonus",
                "accuracy",
                "rating",
                "scoring",
                "started_at",
                "completed_at",
                "is_guest",
                "rounds",
                "guest_token",
            },
        )
        self.assertEqual(
            set(response.data["rounds"][0]["clip"]),
            {
                "id",
                "game_mode",
                "video_url",
                "poster_url",
                "start_timestamp",
                "prediction_timestamp",
                "end_timestamp",
                "difficulty",
                "difficulty_label",
                "context",
                "is_featured",
                "created_at",
            },
        )

    def test_failed_serialization_does_not_leave_an_in_progress_session(self):
        with override_settings(STORAGES=self.signed_storages()), patch(
            "apps.sessions.views.serialize_session",
            side_effect=RuntimeError("storage unavailable"),
        ):
            with self.assertRaises(RuntimeError):
                self.client.post(
                    "/api/sessions/start/",
                    {"game_mode": "clutch-or-choke"},
                    format="json",
                )

        self.assertEqual(
            GameSession.objects.filter(
                status=GameSession.Status.IN_PROGRESS
            ).count(),
            0,
        )
        self.assertEqual(
            GameSession.objects.filter(status=GameSession.Status.ABANDONED).count(),
            1,
        )
