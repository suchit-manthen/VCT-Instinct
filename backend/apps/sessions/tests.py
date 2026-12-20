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
        self.assertNotIn("clip_count", str(response.data))
        response = self.client.get("/api/home/")
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("correct_answer", str(response.data))
        self.assertNotIn("stats", response.data)
        self.assertNotIn("published_clips", str(response.data))
        self.assertNotIn("predictions_made", str(response.data))
        self.assertNotIn("clip_count", str(response.data))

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

        video_urls = [round_["clip"]["setup_url"] for round_ in rounds]
        poster_urls = [round_["clip"]["poster_url"] for round_ in rounds]

        self.assertEqual(len(set(video_urls)), 5)
        self.assertEqual(len(set(poster_urls)), 5)
        for url in video_urls + poster_urls:
            self.assertIn("X-Amz-Signature=", url)
            self.assertIn("account.r2.cloudflarestorage.com", url)
            self.assertNotIn("pub-", url)

        # 5 clips x (setup + poster) presigns, all from one boto3 Session.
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
                "setup_url",
                "poster_url",
                "setup_duration",
                "difficulty",
                "difficulty_label",
                "context",
                "is_featured",
                "created_at",
            },
        )
        self.assertIsNone(response.data["rounds"][0]["reveal"])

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


class Phase1AntiLeakAndSelectionTests(APITestCase):
    """A1/A2 opaque split playback and A4 independent Bernoulli(0.5) selection."""

    @classmethod
    def setUpTestData(cls):
        cls.mode = GameMode.objects.create(
            slug="clutch-or-choke",
            title="Clutch or Choke?",
            description="Test mode",
            is_active=True,
            is_coming_soon=False,
            default_rounds=5,
        )
        cls.pos_clips = []
        cls.neg_clips = []
        # Mirror live 37/21 imbalance
        for i in range(37):
            c = Clip.objects.create(
                title=f"Secret Clutch Win {i}",
                game_mode=cls.mode,
                video_asset=f"Clutches/clutch_{i}.mp4",
                start_timestamp=2.0,
                prediction_timestamp=10.0,
                end_timestamp=17.0,
                correct_answer=Clip.Outcome.POSITIVE,
                difficulty="medium",
                context={"map": "Ascent", "players": "1v3", "situation": "1v3 clutch win"},
                is_published=True,
            )
            c.setup_asset = f"clips/{c.id}/setup.mp4"
            c.reveal_asset = f"clips/{c.id}/reveal.mp4"
            c.poster = f"clips/{c.id}/poster.jpg"
            c.save(update_fields=["setup_asset", "reveal_asset", "poster"])
            cls.pos_clips.append(c)

        for i in range(21):
            c = Clip.objects.create(
                title=f"Secret Failed Choke {i}",
                game_mode=cls.mode,
                video_asset=f"Failed_Clutches/failed_{i}.mp4",
                start_timestamp=5.0,
                prediction_timestamp=14.0,
                end_timestamp=22.0,
                correct_answer=Clip.Outcome.NEGATIVE,
                difficulty="hard",
                context={"map": "Bind", "players": "1v2", "situation": "failed choke"},
                is_published=True,
            )
            c.setup_asset = f"clips/{c.id}/setup.mp4"
            c.reveal_asset = f"clips/{c.id}/reveal.mp4"
            c.poster = f"clips/{c.id}/poster.jpg"
            c.save(update_fields=["setup_asset", "reveal_asset", "poster"])
            cls.neg_clips.append(c)

    def test_prelock_payload_has_no_outcome_or_reveal_leaks(self):
        res = self.client.post(
            "/api/sessions/start/", {"game_mode": "clutch-or-choke"}, format="json"
        )
        self.assertEqual(res.status_code, 201)
        raw_rounds = str(res.data["rounds"])
        for forbidden in (
            "Clutches",
            "Failed",
            "cl-",
            "fa-",
            "reveal.mp4",
            "reveal_url",
            "video_url",
            "prediction_timestamp",
            "end_timestamp",
            "start_timestamp",
            "correct_answer",
            "Secret Clutch",
            "Secret Failed",
            "situation",
        ):
            self.assertNotIn(forbidden, raw_rounds)

        first = res.data["rounds"][0]
        self.assertIsNone(first["reveal"])
        self.assertIn(f"/clips/{first['clip']['id']}/setup.mp4", first["clip"]["setup_url"])
        self.assertIn(f"/clips/{first['clip']['id']}/poster.jpg", first["clip"]["poster_url"])

        # Locking prediction unlocks reveal_url ONLY for the locked clip
        GameSession.objects.filter(pk=res.data["id"]).update(
            started_at=timezone.now() - timedelta(seconds=30),
            last_activity_at=timezone.now() - timedelta(seconds=30),
        )
        lock_res = self.client.post(
            f"/api/sessions/{res.data['id']}/predictions/",
            {"clip_id": first["clip"]["id"], "selected_answer": "positive"},
            format="json",
            HTTP_X_GUEST_TOKEN=res.data["guest_token"],
        )
        self.assertEqual(lock_res.status_code, 200, lock_res.data)
        self.assertIn(
            f"/clips/{first['clip']['id']}/reveal.mp4", lock_res.data["reveal_url"]
        )
        self.assertIsNotNone(lock_res.data["session"]["rounds"][0]["reveal"])
        self.assertIsNone(lock_res.data["session"]["rounds"][1]["reveal"])

    def test_independent_coin_flip_selection_is_50_50_without_card_counting(self):
        import random
        from apps.sessions.services import _select_clips

        rng_state = random.getstate()
        random.seed(12345)
        try:
            all_clips = list(
                Clip.objects.filter(
                    game_mode=self.mode, is_published=True, deleted_at__isnull=True
                )
            )
            pos_total = 0
            total_rounds = 0
            r5_after_3neg_1pos = []
            five_same = 0

            with patch("apps.sessions.services.Clip.objects.filter", return_value=all_clips):
                for _ in range(2000):
                    picked = _select_clips(self.mode, None, 5)
                    outcomes = [c.correct_answer == Clip.Outcome.POSITIVE for c in picked]
                    pos_total += sum(outcomes)
                    total_rounds += 5
                    if sum(outcomes[:4]) == 1:
                        r5_after_3neg_1pos.append(outcomes[4])
                    if sum(outcomes) in (0, 5):
                        five_same += 1
        finally:
            random.setstate(rng_state)

        always_clutch_acc = pos_total / total_rounds
        self.assertGreaterEqual(always_clutch_acc, 0.48)
        self.assertLessEqual(always_clutch_acc, 0.52)

        # Card-counting check: after 3 chokes + 1 clutch, Round 5 must still be ~50%,
        # never forced to 100% clutch!
        r5_pos_rate = sum(r5_after_3neg_1pos) / len(r5_after_3neg_1pos)
        self.assertGreaterEqual(r5_pos_rate, 0.42)
        self.assertLessEqual(r5_pos_rate, 0.58)
        # 5-0 and 0-5 runs naturally occur (~6.25% of runs)
        self.assertGreater(five_same, 50)

    def test_selection_prefers_unseen_clips_for_authenticated_user(self):
        from apps.sessions.services import _select_clips

        user = User.objects.create_user(username="unseen_tester", password="StrongPass!234")
        prev_session = GameSession.objects.create(game_mode=self.mode, user=user, total_rounds=2)
        seen_ids = set()
        for clip in self.pos_clips[:30] + self.neg_clips[:15]:
            Prediction.objects.create(
                user=user,
                game_session=prev_session,
                clip=clip,
                selected_answer=Prediction.Answer.POSITIVE,
                is_correct=True,
            )
            seen_ids.add(clip.id)

        picked = _select_clips(self.mode, None, 5, user=user)
        # Since 7 unseen pos and 6 unseen neg remain, all 5 picked clips must be unseen!
        self.assertTrue(all(c.id not in seen_ids for c in picked))


class DailyChallengeAndCrowdSplitTests(APITestCase):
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
        cls.clips = []
        for idx in range(12):
            cls.clips.append(
                Clip.objects.create(
                    title=f"Daily clip {idx + 1}",
                    game_mode=cls.mode,
                    video_asset=f"clips/d-{idx}/setup.mp4",
                    setup_asset=f"clips/d-{idx}/setup.mp4",
                    reveal_asset=f"clips/d-{idx}/reveal.mp4",
                    start_timestamp=0.0,
                    prediction_timestamp=6.0,
                    end_timestamp=12.0,
                    correct_answer="positive" if idx % 2 == 0 else "negative",
                    difficulty="medium",
                    context={"map": "Ascent", "players": "1v2"},
                    is_published=True,
                )
            )

    def _auth(self, user):
        token, _ = Token.objects.get_or_create(user=user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")

    def test_daily_challenge_is_deterministic_per_utc_day(self):
        from datetime import date
        from apps.sessions.services import start_daily_session

        u1 = User.objects.create_user(username="daily_a", password="StrongPass!234")
        u2 = User.objects.create_user(username="daily_b", password="StrongPass!234")
        day_one = date(2026, 12, 20)
        day_two = date(2026, 12, 21)

        s1, _, c1 = start_daily_session(mode=self.mode, user=u1, day=day_one)
        s2, _, c2 = start_daily_session(mode=self.mode, user=u2, day=day_one)
        s3, _, c3 = start_daily_session(mode=self.mode, user=u1, day=day_two)

        self.assertTrue(c1 and c2 and c3)
        ids_1 = list(s1.session_clips.order_by("order").values_list("clip_id", flat=True))
        ids_2 = list(s2.session_clips.order_by("order").values_list("clip_id", flat=True))
        ids_3 = list(s3.session_clips.order_by("order").values_list("clip_id", flat=True))

        self.assertEqual(ids_1, ids_2)
        self.assertEqual(len(ids_1), 5)
        self.assertNotEqual(ids_1, ids_3)

    def test_daily_api_single_attempt_and_summary_leaderboard(self):
        user = User.objects.create_user(username="daily_solo", password="StrongPass!234")
        self._auth(user)

        summary_before = self.client.get("/api/daily/")
        self.assertEqual(summary_before.status_code, 200)
        self.assertIsNone(summary_before.data["user_session"])
        self.assertNotIn("correct_answer", str(summary_before.data))
        self.assertNotIn("clip_id", str(summary_before.data))

        first = self.client.post("/api/daily/start/", {}, format="json")
        self.assertEqual(first.status_code, 201)
        self.assertFalse(first.data["existing"])
        self.assertEqual(first.data["session_type"], "daily")
        self.assertNotIn("crowd_split", str(first.data))

        second = self.client.post("/api/daily/start/", {}, format="json")
        self.assertEqual(second.status_code, 200)
        self.assertTrue(second.data["existing"])
        self.assertEqual(second.data["id"], first.data["id"])

        session = GameSession.objects.get(pk=first.data["id"])
        for sc in session.session_clips.select_related("clip").order_by("order"):
            submit_prediction(
                session_id=session.id,
                clip_id=sc.clip_id,
                selected_answer=sc.clip.correct_answer,
                enforce_timing=False,
            )

        summary_after = self.client.get("/api/daily/")
        self.assertEqual(summary_after.status_code, 200)
        self.assertEqual(summary_after.data["user_session"]["status"], "completed")
        self.assertEqual(len(summary_after.data["leaderboard"]), 1)
        self.assertEqual(summary_after.data["leaderboard"][0]["username"], "daily_solo")
        self.assertTrue(summary_after.data["leaderboard"][0]["is_current_user"])

    def test_crowd_split_only_returned_post_lock_and_on_results(self):
        # Seed 3 existing predictions on clip 0: 2 positive, 1 negative
        other = User.objects.create_user(username="crowd_other", password="StrongPass!234")
        start = self.client.post("/api/sessions/start/", {"game_mode": "clutch-or-choke"}, format="json")
        self.assertEqual(start.status_code, 201)
        token = start.data["guest_token"]
        session_id = start.data["id"]

        # Pre-lock payload must never expose crowd_split or percentages
        self.assertNotIn("crowd_split", str(start.data))
        self.assertNotIn("clutch_pct", str(start.data))

        first_clip = Clip.objects.get(pk=start.data["rounds"][0]["clip"]["id"])
        for i, answer in enumerate(("positive", "positive", "negative")):
            old_sess = GameSession.objects.create(game_mode=self.mode, user=other, total_rounds=1)
            Prediction.objects.create(
                user=other,
                game_session=old_sess,
                clip=first_clip,
                selected_answer=answer,
                is_correct=(answer == first_clip.correct_answer),
            )

        # Submit guest prediction for round 1 (pick negative -> total 4: 2 pos, 2 neg => 50/50)
        GameSession.objects.filter(pk=session_id).update(
            started_at=timezone.now() - timedelta(seconds=30),
            last_activity_at=timezone.now() - timedelta(seconds=30),
        )
        resp = self.client.post(
            f"/api/sessions/{session_id}/predictions/",
            {"clip_id": str(first_clip.id), "selected_answer": "negative"},
            format="json",
            HTTP_X_GUEST_TOKEN=token,
        )
        self.assertEqual(resp.status_code, 200)
        split = resp.data["crowd_split"]
        self.assertEqual(split["total"], 4)
        self.assertEqual(split["clutch_pct"], 50)
        self.assertEqual(split["choke_pct"], 50)
        self.assertEqual(split["correct_pct"], 50)

        # Complete remaining rounds and verify GET /results/ includes crowd_split per round
        session = GameSession.objects.get(pk=session_id)
        for sc in session.session_clips.select_related("clip").order_by("order")[1:]:
            submit_prediction(
                session_id=session.id,
                clip_id=sc.clip_id,
                selected_answer=sc.clip.correct_answer,
                enforce_timing=False,
            )
        results = self.client.get(
            f"/api/sessions/{session_id}/results/",
            HTTP_X_GUEST_TOKEN=token,
        )
        self.assertEqual(results.status_code, 200)
        r0_split = results.data["rounds"][0]["crowd_split"]
        self.assertEqual(r0_split["total"], 4)
        self.assertEqual(r0_split["clutch_pct"], 50)
        self.assertIsNotNone(results.data["rounds"][1]["crowd_split"])

    def test_guest_daily_claim_moves_score_to_account_and_blocks_replay(self):
        # 1. Guest starts and completes today's daily run
        start = self.client.post("/api/daily/start/", {}, format="json")
        self.assertEqual(start.status_code, 201)
        session_id = start.data["id"]
        guest_token = start.data["guest_token"]

        session = GameSession.objects.get(pk=session_id)
        for sc in session.session_clips.select_related("clip").order_by("order"):
            submit_prediction(
                session_id=session.id,
                clip_id=sc.clip_id,
                selected_answer=sc.clip.correct_answer,
                enforce_timing=False,
            )
        session.refresh_from_db()
        guest_score = session.total_score
        self.assertGreater(guest_score, 0)

        # 2. Guest registers a brand-new account and claims the completed daily run
        user = User.objects.create_user(username="claimed_player", password="StrongPass!234")
        self._auth(user)

        claim = self.client.post(
            f"/api/sessions/{session_id}/claim/",
            {},
            format="json",
            HTTP_X_GUEST_TOKEN=guest_token,
        )
        self.assertEqual(claim.status_code, 200)
        self.assertTrue(claim.data["claimed"])
        self.assertEqual(claim.data["reason"], "claimed")

        # 3. Score/XP moved into profile and user appears on today's daily leaderboard
        user.profile.refresh_from_db()
        self.assertEqual(user.profile.total_xp, guest_score)
        self.assertEqual(user.profile.games_played, 1)
        self.assertEqual(user.profile.predictions_made, 5)
        self.assertEqual(Prediction.objects.filter(game_session=session, user=user).count(), 5)

        summary = self.client.get("/api/daily/")
        self.assertEqual(summary.data["user_session"]["id"], str(session_id))
        self.assertEqual(summary.data["leaderboard"][0]["username"], "claimed_player")
        self.assertEqual(summary.data["leaderboard"][0]["score"], guest_score)

        # 4. Calling POST /api/daily/start/ again returns the claimed completed run (cannot cheese/replay!)
        retry = self.client.post("/api/daily/start/", {}, format="json")
        self.assertEqual(retry.status_code, 200)
        self.assertTrue(retry.data["existing"])
        self.assertEqual(retry.data["id"], str(session_id))

    def test_claim_blocks_cheesing_when_user_already_played_today(self):
        user = User.objects.create_user(username="no_cheese", password="StrongPass!234")
        self._auth(user)
        official = self.client.post("/api/daily/start/", {}, format="json")
        self.assertEqual(official.status_code, 201)

        # Separate guest daily session on the same UTC date
        self.client.credentials()
        guest = self.client.post("/api/daily/start/", {}, format="json")
        self.assertEqual(guest.status_code, 201)
        guest_session = GameSession.objects.get(pk=guest.data["id"])
        for sc in guest_session.session_clips.select_related("clip").order_by("order"):
            submit_prediction(
                session_id=guest_session.id,
                clip_id=sc.clip_id,
                selected_answer=sc.clip.correct_answer,
                enforce_timing=False,
            )

        # User tries to claim the guest session -> blocked!
        self._auth(user)
        claim = self.client.post(
            f"/api/sessions/{guest.data['id']}/claim/",
            {},
            format="json",
            HTTP_X_GUEST_TOKEN=guest.data["guest_token"],
        )
        self.assertEqual(claim.status_code, 200)
        self.assertFalse(claim.data["claimed"])
        self.assertEqual(claim.data["reason"], "already_played_today")
        user.profile.refresh_from_db()
        self.assertEqual(user.profile.games_played, 0)

    def test_claim_rejects_wrong_guest_token(self):
        guest = self.client.post("/api/daily/start/", {}, format="json")
        user = User.objects.create_user(username="wrong_tok", password="StrongPass!234")
        self._auth(user)
        res = self.client.post(
            f"/api/sessions/{guest.data['id']}/claim/",
            {},
            format="json",
            HTTP_X_GUEST_TOKEN="definitely-wrong-token",
        )
        self.assertEqual(res.status_code, 403)



