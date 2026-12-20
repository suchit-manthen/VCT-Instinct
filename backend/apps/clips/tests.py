import json
import tempfile
from io import StringIO
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

import boto3
import botocore.httpsession
from django.conf import settings
from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import connections
from django.test import (
    RequestFactory,
    SimpleTestCase,
    TestCase,
    TransactionTestCase,
    override_settings,
)
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase
from storages.backends.s3 import S3Storage

from apps.clips.models import Clip
from apps.common.media import serve_media
from apps.games.models import GameMode
from apps.predictions.models import Prediction
from apps.sessions.models import Challenge, ChallengeClip, GameSession, SessionClip
from config.r2_storage import (
    R2Storage,
    presign_client,
    reset_presign_clients,
    warm_media_urls,
)
from config.storage import DEFAULT_SIGNED_URL_EXPIRE, s3_storage_settings


class MediaRangeTests(TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp_dir.cleanup)
        media_root = Path(self.temp_dir.name)
        (media_root / "demo").mkdir()
        self.media_file = media_root / "demo" / "clip.mp4"
        self.media_file.write_bytes(b"0123456789abcdef")

    def test_range_request_returns_partial_content(self):
        with self.settings(MEDIA_ROOT=self.temp_dir.name):
            request = RequestFactory().get(
                "/media/demo/clip.mp4", HTTP_RANGE="bytes=4-7"
            )
            response = serve_media(request, "demo/clip.mp4")
        self.assertEqual(response.status_code, 206)
        self.assertEqual(response["Content-Range"], "bytes 4-7/16")
        self.assertEqual(response["Accept-Ranges"], "bytes")
        self.assertEqual(b"".join(response.streaming_content), b"4567")

    def test_full_request_is_streamable(self):
        with self.settings(MEDIA_ROOT=self.temp_dir.name):
            request = RequestFactory().get("/media/demo/clip.mp4")
            response = serve_media(request, "demo/clip.mp4")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Accept-Ranges"], "bytes")
        response.close()

    def test_invalid_range_is_rejected(self):
        with self.settings(MEDIA_ROOT=self.temp_dir.name):
            request = RequestFactory().get(
                "/media/demo/clip.mp4", HTTP_RANGE="bytes=99-200"
            )
            response = serve_media(request, "demo/clip.mp4")
        self.assertEqual(response.status_code, 416)


class AdminOperationsTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.mode = GameMode.objects.create(
            slug="clutch-or-choke",
            title="Clutch or Choke?",
            description="Test",
            is_active=True,
            is_coming_soon=False,
        )
        cls.clips = [
            Clip.objects.create(
                title=f"Admin clip {index}",
                game_mode=cls.mode,
                video_asset=f"demo/clips/admin-{index}.mp4",
                prediction_timestamp=5,
                end_timestamp=10,
                correct_answer="positive" if index % 2 == 0 else "negative",
                difficulty="medium",
                is_published=True,
            )
            for index in range(3)
        ]
        cls.admin = User.objects.create_user(
            username="operator",
            password="StrongPass!234",
            is_staff=True,
            is_superuser=True,
        )

    def setUp(self):
        token, _ = Token.objects.get_or_create(user=self.admin)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")

    def test_admin_can_create_clip_with_context_and_multipart(self):
        temp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(temp_dir.cleanup)
        payload = {
            "title": "Admin uploaded clip",
            "description": "Uploaded via the control room",
            "game_mode": "clutch-or-choke",
            "difficulty": "hard",
            "correct_answer": "positive",
            "start_timestamp": "1.0",
            "prediction_timestamp": "8.5",
            "end_timestamp": "14.0",
            "is_published": "true",
            "is_featured": "false",
            "context": json.dumps(
                {"agent": "Jett", "map": "Ascent", "players": "1v2"}
            ),
            "video_asset": SimpleUploadedFile(
                "admin-upload.mp4", b"not-a-real-video", content_type="video/mp4"
            ),
        }
        with self.settings(MEDIA_ROOT=temp_dir.name):
            response = self.client.post("/api/admin/clips/", payload, format="multipart")
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["correct_answer"], "positive")
        self.assertEqual(response.data["context"]["agent"], "Jett")
        self.assertTrue(response.data["video_url"])

        public = self.client.get("/api/games/")
        self.assertNotIn("correct_answer", str(public.data))

    def test_admin_can_create_challenge_and_public_can_read_it(self):
        payload = {
            "name": "Admin Gauntlet",
            "slug": "admin-gauntlet",
            "description": "Three clips, two rounds",
            "game_mode": "clutch-or-choke",
            "rounds": 2,
            "is_featured": False,
            "is_active": True,
            "clip_ids": [str(clip.id) for clip in self.clips],
            "scoring_config": {
                "difficulty_points": {"easy": 111},
                "streak_bonus": {"3": 10, "5": 20},
                "perfect_bonus": 100,
            },
        }
        response = self.client.post("/api/admin/challenges/", payload, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["clip_count"], 3)
        self.assertEqual(len(response.data["clips"]), 3)
        self.assertEqual(response.data["clips"][0]["id"], str(self.clips[0].id))

        public = self.client.get("/api/challenges/")
        self.assertEqual(public.status_code, 200)
        self.assertIn("admin-gauntlet", [item["slug"] for item in public.data])

    def test_admin_can_toggle_mode_availability(self):
        response = self.client.patch(
            "/api/admin/games/clutch-or-choke/",
            {"is_coming_soon": True},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(response.data["is_coming_soon"])

    def test_non_staff_cannot_create_clip(self):
        normal = User.objects.create_user(username="viewer", password="StrongPass!234")
        token, _ = Token.objects.get_or_create(user=normal)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
        response = self.client.post(
            "/api/admin/clips/",
            {
                "title": "Nope",
                "game_mode": "clutch-or-choke",
                "correct_answer": "positive",
                "prediction_timestamp": "4",
                "end_timestamp": "8",
            },
            format="multipart",
        )
        self.assertEqual(response.status_code, 403)

    def test_admin_can_permanently_delete_unused_clip(self):
        clip = self.clips[1]

        response = self.client.delete(f"/api/admin/clips/{clip.id}/")

        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(response.data["deleted"])
        self.assertFalse(response.data["archived"])
        self.assertFalse(Clip.objects.filter(pk=clip.pk).exists())

        listing = self.client.get("/api/admin/clips/")
        self.assertEqual(listing.status_code, 200)
        self.assertNotIn(str(clip.id), [str(item["id"]) for item in listing.data])

    def test_admin_delete_archives_clip_with_session_history(self):
        clip = self.clips[0]
        session = GameSession.objects.create(game_mode=self.mode, total_rounds=1)
        SessionClip.objects.create(session=session, clip=clip, order=1)
        Prediction.objects.create(
            game_session=session,
            clip=clip,
            selected_answer=Prediction.Answer.POSITIVE,
            is_correct=True,
        )
        challenge = Challenge.objects.create(
            slug="delete-test",
            name="Delete test",
            game_mode=self.mode,
            rounds=1,
        )
        ChallengeClip.objects.create(challenge=challenge, clip=clip, order=1)

        response = self.client.delete(f"/api/admin/clips/{clip.id}/")

        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(response.data["deleted"])
        self.assertTrue(response.data["archived"])
        clip.refresh_from_db()
        self.assertIsNotNone(clip.deleted_at)
        self.assertFalse(clip.is_published)
        self.assertFalse(clip.is_featured)
        self.assertTrue(SessionClip.objects.filter(session=session, clip=clip).exists())
        self.assertTrue(Prediction.objects.filter(game_session=session, clip=clip).exists())
        self.assertFalse(ChallengeClip.objects.filter(challenge=challenge).exists())

        listing = self.client.get("/api/admin/clips/")
        self.assertNotIn(str(clip.id), [str(item["id"]) for item in listing.data])





class R2StorageSettingsTests(SimpleTestCase):
    """The signing rules for Cloudflare R2 media URLs."""

    R2_ENV = {
        "R2_ACCESS_KEY_ID": "test-access-key",
        "R2_SECRET_ACCESS_KEY": "test-secret-key",
        "R2_BUCKET_NAME": "mogi-media",
        "R2_ENDPOINT_URL": "https://account.r2.cloudflarestorage.com",
        "R2_REGION": "auto",
    }

    def r2(self, **extra):
        return s3_storage_settings({**self.R2_ENV, **extra})

    def test_signed_url_expiry_defaults_to_one_hour(self):
        config = self.r2(R2_SIGNED_URLS="True")

        self.assertEqual(DEFAULT_SIGNED_URL_EXPIRE, 3600)
        self.assertEqual(config["signed_url_expire"], 3600)
        self.assertEqual(config["options"]["querystring_expire"], 3600)

    def test_signed_url_expiry_can_be_configured(self):
        config = self.r2(R2_SIGNED_URLS="True", R2_SIGNED_URL_EXPIRE="900")

        self.assertEqual(config["signed_url_expire"], 900)
        self.assertEqual(config["options"]["querystring_expire"], 900)

    def test_signed_url_expiry_must_be_a_positive_integer(self):
        for value in ("soon", "0", "-60"):
            with self.subTest(value=value):
                with self.assertRaisesMessage(ValueError, "R2_SIGNED_URL_EXPIRE"):
                    self.r2(R2_SIGNED_URLS="True", R2_SIGNED_URL_EXPIRE=value)

    def test_signed_urls_without_public_domain_are_genuinely_presigned(self):
        config = self.r2(R2_SIGNED_URLS="True", R2_PUBLIC_DOMAIN="")

        self.assertIsNone(config["options"]["custom_domain"])
        self.assertTrue(config["options"]["querystring_auth"])

        with override_settings(
            AWS_ACCESS_KEY_ID=self.R2_ENV["R2_ACCESS_KEY_ID"],
            AWS_SECRET_ACCESS_KEY=self.R2_ENV["R2_SECRET_ACCESS_KEY"],
        ):
            storage = S3Storage(**config["options"])
            url = storage.url("mogi/mogi-01.mp4")

        self.assertIn("account.r2.cloudflarestorage.com", url)
        self.assertIn("mogi/mogi-01.mp4", url)
        self.assertIn("X-Amz-Signature=", url)
        self.assertIn("X-Amz-Expires=3600", url)
        self.assertIn("X-Amz-Credential=test-access-key", url)
        self.assertNotIn("pub-", url)

    def test_private_bucket_configuration_is_preserved(self):
        config = self.r2(R2_SIGNED_URLS="True", R2_PUBLIC_DOMAIN="")

        self.assertTrue(config["signed_urls"])
        self.assertEqual(config["public_domain"], "")
        self.assertEqual(config["options"]["bucket_name"], "mogi-media")
        self.assertEqual(config["options"]["default_acl"], None)
        self.assertFalse(config["options"]["file_overwrite"])

    def test_public_bucket_url_uses_the_custom_domain_and_is_unsigned(self):
        config = self.r2(R2_SIGNED_URLS="False", R2_PUBLIC_DOMAIN="pub-abc123.r2.dev")

        self.assertFalse(config["options"]["querystring_auth"])
        storage = S3Storage(**config["options"])
        url = storage.url("mogi/mogi-01.mp4")

        self.assertEqual(url, "https://pub-abc123.r2.dev/mogi/mogi-01.mp4")
        self.assertNotIn("X-Amz-Signature", url)

    def test_public_domain_is_ignored_when_signing_is_enabled(self):
        with self.assertWarns(RuntimeWarning):
            config = self.r2(
                R2_SIGNED_URLS="True", R2_PUBLIC_DOMAIN="pub-abc123.r2.dev"
            )

        self.assertEqual(config["public_domain"], "")
        self.assertIsNone(config["options"]["custom_domain"])
        self.assertTrue(config["options"]["querystring_auth"])


class R2PresignedUrlTests(SimpleTestCase):
    """Presigning must reuse one client and must not touch the bucket."""

    R2_ENV = {
        "R2_ACCESS_KEY_ID": "test-access-key",
        "R2_SECRET_ACCESS_KEY": "test-secret-key",
        "R2_BUCKET_NAME": "mogi-media",
        "R2_ENDPOINT_URL": "https://account.r2.cloudflarestorage.com",
        "R2_REGION": "auto",
    }

    def setUp(self):
        reset_presign_clients()
        self.addCleanup(reset_presign_clients)

    def options(self, **extra):
        env = {
            **self.R2_ENV,
            "R2_SIGNED_URLS": "True",
            "R2_PUBLIC_DOMAIN": "",
            **extra,
        }
        # s3_storage_settings() leaves the keys to the AWS_* settings; the
        # storage itself reads them from settings, so hand them over explicitly
        # here and never let boto3 fall back to instance metadata.
        return {
            **s3_storage_settings(env)["options"],
            "access_key": self.R2_ENV["R2_ACCESS_KEY_ID"],
            "secret_key": self.R2_ENV["R2_SECRET_ACCESS_KEY"],
        }

    def storage(self, **extra):
        return R2Storage(**self.options(**extra))

    @staticmethod
    def _comparable(url):
        """Drop the time-dependent parts of a presigned URL."""
        parsed = urlparse(url)
        query = parse_qs(parsed.query)
        query.pop("X-Amz-Date", None)
        query.pop("X-Amz-Signature", None)
        if "X-Amz-Credential" in query:
            key, _date, *scope = query["X-Amz-Credential"][0].split("/")
            query["X-Amz-Credential"] = ["/".join([key, *scope])]
        return parsed.scheme, parsed.netloc, parsed.path, sorted(query.items())

    def test_signed_url_matches_the_upstream_backend(self):
        ours = self.storage()
        upstream = S3Storage(**self.options())

        mine = ours.url("mogi/mogi-01.mp4")
        theirs = upstream.url("mogi/mogi-01.mp4")

        self.assertEqual(self._comparable(mine), self._comparable(theirs))
        self.assertIn("X-Amz-Signature=", mine)
        self.assertIn("X-Amz-Expires=3600", mine)

    def test_url_generation_does_not_build_a_boto3_resource(self):
        storage = self.storage()

        with patch.object(
            S3Storage, "_create_session", side_effect=AssertionError("resource built")
        ):
            url = storage.url("mogi/mogi-01.mp4")

        self.assertIn("X-Amz-Signature=", url)

    def test_url_generation_makes_no_network_calls(self):
        storage = self.storage()

        with patch.object(
            botocore.httpsession.URLLib3Session,
            "send",
            side_effect=AssertionError("presigning must not call S3"),
        ):
            url = storage.url("mogi/mogi-01.mp4")

        self.assertIn("mogi/mogi-01.mp4", url)

    def test_one_boto3_session_is_shared_by_every_url(self):
        first, second = self.storage(), self.storage()

        with patch("config.r2_storage.boto3.Session", wraps=boto3.Session) as session_cls:
            first_url = first.url("mogi/mogi-01.mp4")
            second_url = second.url("mogi/mogi-02.mp4")

        self.assertIn("X-Amz-Signature=", first_url)
        self.assertIn("X-Amz-Signature=", second_url)
        self.assertEqual(session_cls.call_count, 1)
        self.assertIs(presign_client(first), presign_client(second))

    def test_public_domain_urls_stay_unsigned(self):
        storage = self.storage(R2_SIGNED_URLS="False", R2_PUBLIC_DOMAIN="pub-abc123.r2.dev")

        self.assertEqual(
            storage.url("mogi/mogi-01.mp4"),
            "https://pub-abc123.r2.dev/mogi/mogi-01.mp4",
        )

    def _storages(self):
        return {
            "default": {
                "BACKEND": "config.r2_storage.R2Storage",
                "OPTIONS": self.options(),
            },
            "staticfiles": {
                "BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"
            },
        }

    def test_warmup_builds_only_the_cached_client(self):
        from django.core.files.storage import default_storage

        with override_settings(STORAGES=self._storages()), patch(
            "config.r2_storage.boto3.Session", wraps=boto3.Session
        ) as session_cls:
            self.assertTrue(warm_media_urls())
            default_storage.url("mogi/mogi-01.mp4")

        self.assertEqual(session_cls.call_count, 1)

    def test_warmup_never_breaks_worker_boot(self):
        with override_settings(STORAGES=self._storages()), patch.object(
            R2Storage, "url", side_effect=RuntimeError("no credentials")
        ):
            self.assertFalse(warm_media_urls())

    def test_warmup_is_skipped_for_local_file_storage(self):
        self.assertFalse(warm_media_urls())


class MemoryS3Storage:
    """Minimal S3-like storage: objects in a dict, CopyObject for promotion."""

    bucket_name = "test-bucket"

    def __init__(self):
        self.objects: dict[str, bytes] = {}
        self.deleted: list[str] = []
        self.saved: list[str] = []
        self.fail_save = False
        self.fail_copy = False
        self.bucket = SimpleNamespace(
            meta=SimpleNamespace(
                client=SimpleNamespace(copy_object=self._copy_object)
            )
        )

    def _copy_object(self, Bucket, Key, CopySource):
        if self.fail_copy:
            raise OSError("R2 copy failed")
        self.objects[Key] = self.objects[CopySource["Key"]]

    def exists(self, name):
        return name in self.objects

    def save(self, name, content, max_length=None):
        if self.fail_save:
            raise OSError("R2 unreachable")
        self.saved.append(name)
        self.objects[name] = content.read()
        return name

    def delete(self, name):
        self.deleted.append(name)
        self.objects.pop(name, None)


# ---------------------------------------------------------------------------
# AI trim analysis
# ---------------------------------------------------------------------------

from django.contrib.admin.sites import AdminSite  # noqa: E402

from apps.clips.admin import ClipAdmin  # noqa: E402
from apps.clips.analysis import services as analysis_services  # noqa: E402
from apps.clips.analysis.base import AnalysisResult, AnalyzerError  # noqa: E402
from apps.clips.analysis.local import (  # noqa: E402
    compute_window,
    parse_scene_times,
    parse_silences,
)
from apps.clips.serializers import ClipGameplaySerializer  # noqa: E402


def make_mode():
    return GameMode.objects.create(
        slug="clutch-or-choke",
        title="Clutch or Choke?",
        description="Test",
        is_active=True,
        is_coming_soon=False,
    )


def make_clip(mode, *, start=0.0, prediction=14.0, end=20.0, **extra):
    return Clip.objects.create(
        title=extra.pop("title", "Test clip"),
        game_mode=mode,
        video_asset=extra.pop("video_asset", "demo/clips/test.mp4"),
        start_timestamp=start,
        prediction_timestamp=prediction,
        end_timestamp=end,
        correct_answer=extra.pop("correct_answer", "negative"),
        difficulty=extra.pop("difficulty", "medium"),
        **extra,
    )


class _FakeAnalyzer:
    def __init__(self, result=None, exc=None):
        self.result = result
        self.exc = exc
        self.calls = 0

    def analyze(self, path, **kwargs):
        self.calls += 1
        if self.exc:
            raise self.exc
        return self.result


class ClipAnalysisModelTests(TestCase):
    def setUp(self):
        self.clip = make_clip(make_mode())

    def test_duration_properties(self):
        self.assertEqual(self.clip.duration, 20.0)
        self.assertIsNone(self.clip.recommended_duration)
        self.assertIsNone(self.clip.time_saved)
        self.assertFalse(self.clip.has_pending_recommendation)

    def test_recommendation_properties(self):
        self.clip.recommended_start_timestamp = 3.0
        self.clip.recommended_end_timestamp = 18.0
        self.clip.recommendation_status = Clip.RecommendationStatus.PENDING
        self.assertEqual(self.clip.recommended_duration, 15.0)
        self.assertEqual(self.clip.time_saved, 5.0)
        self.assertTrue(self.clip.has_pending_recommendation)


class RecommendationWorkflowTests(TestCase):
    def setUp(self):
        self.mode = make_mode()
        self.clip = make_clip(self.mode)
        self.clip.recommended_start_timestamp = 3.0
        self.clip.recommended_end_timestamp = 17.0
        self.clip.recommendation_status = Clip.RecommendationStatus.PENDING
        self.clip.analysis_status = Clip.AnalysisStatus.COMPLETED
        self.clip.save()

    def test_approve_applies_and_snapshots_originals(self):
        updated = analysis_services.apply_recommendation(self.clip)
        self.assertEqual(updated.start_timestamp, 3.0)
        self.assertEqual(updated.end_timestamp, 17.0)
        self.assertEqual(updated.prediction_timestamp, 14.0)
        self.assertEqual(updated.original_start_timestamp, 0.0)
        self.assertEqual(updated.original_end_timestamp, 20.0)
        self.assertEqual(updated.recommendation_status, Clip.RecommendationStatus.APPROVED)
        self.assertIsNotNone(updated.analysis_applied_at)

    def test_revert_restores_original(self):
        analysis_services.apply_recommendation(self.clip)
        reverted = analysis_services.revert_recommendation(self.clip)
        self.assertEqual(reverted.start_timestamp, 0.0)
        self.assertEqual(reverted.end_timestamp, 20.0)
        self.assertIsNone(reverted.original_start_timestamp)
        self.assertIsNone(reverted.analysis_applied_at)
        self.assertEqual(reverted.recommendation_status, Clip.RecommendationStatus.PENDING)

    def test_reject_leaves_timestamps_untouched(self):
        rejected = analysis_services.reject_recommendation(self.clip)
        self.assertEqual(rejected.start_timestamp, 0.0)
        self.assertEqual(rejected.end_timestamp, 20.0)
        self.assertEqual(rejected.recommendation_status, Clip.RecommendationStatus.REJECTED)

    def test_apply_requires_pending_recommendation(self):
        fresh = make_clip(self.mode, title="Fresh")
        with self.assertRaisesMessage(Exception, "no pending recommendation"):
            analysis_services.apply_recommendation(fresh)

    def test_apply_rejects_window_that_breaks_bracket(self):
        self.clip.recommended_start_timestamp = 15.0
        self.clip.recommended_end_timestamp = 17.0
        self.clip.save()
        with self.assertRaisesMessage(Exception, "before the pause"):
            analysis_services.apply_recommendation(self.clip)

    def test_revert_without_snapshot_raises(self):
        with self.assertRaisesMessage(Exception, "no applied trim"):
            analysis_services.revert_recommendation(self.clip)

    def test_public_serializer_reflects_approved_window(self):
        analysis_services.apply_recommendation(self.clip)
        self.clip.refresh_from_db()
        data = ClipGameplaySerializer(self.clip).data
        self.assertEqual(data["setup_duration"], 11.0)
        self.assertNotIn("video_url", data)
        self.assertNotIn("reveal_url", data)
        self.assertNotIn("start_timestamp", data)
        self.assertNotIn("prediction_timestamp", data)
        self.assertNotIn("end_timestamp", data)
        self.assertNotIn("title", data)


class AnalyzeClipServiceTests(TestCase):
    def setUp(self):
        self.mode = make_mode()
        self.clip = make_clip(self.mode)

    def _run(self, fake):
        with patch(
            "apps.clips.analysis.services.build_analyzer", return_value=fake
        ), patch(
            "apps.clips.analysis.services.materialize_video_path",
            return_value=("/tmp/fake.mp4", None),
        ):
            result = analysis_services.analyze_clip(self.clip)
        self.clip.refresh_from_db()
        return result

    def test_successful_analysis_stores_recommendation(self):
        fake = _FakeAnalyzer(
            AnalysisResult(
                start=3.0,
                end=17.0,
                confidence=0.8,
                reasoning="Detected action band.",
                provider="fake-v1",
                metrics={"duration": 20.0},
            )
        )
        result = self._run(fake)
        self.assertEqual(result["status"], Clip.AnalysisStatus.COMPLETED)
        self.assertEqual(self.clip.recommended_start_timestamp, 3.0)
        self.assertEqual(self.clip.recommended_end_timestamp, 17.0)
        self.assertEqual(self.clip.recommendation_status, Clip.RecommendationStatus.PENDING)
        self.assertEqual(self.clip.analysis_provider, "fake-v1")
        self.assertEqual(self.clip.analysis_confidence, 0.8)

    def test_low_confidence_routes_to_needs_review(self):
        fake = _FakeAnalyzer(
            AnalysisResult(3.0, 17.0, 0.2, "Weak signal.", "fake-v1", {"duration": 20.0})
        )
        result = self._run(fake)
        self.assertEqual(result["status"], Clip.AnalysisStatus.NEEDS_REVIEW)
        self.assertEqual(self.clip.recommended_start_timestamp, 3.0)

    def test_non_numeric_result_needs_review(self):
        fake = _FakeAnalyzer(
            AnalysisResult(None, 17.0, 0.9, "Bad output.", "fake-v1", {"duration": 20.0})
        )
        result = self._run(fake)
        self.assertEqual(result["status"], Clip.AnalysisStatus.NEEDS_REVIEW)
        self.assertIn("non-numeric", self.clip.analysis_error)

    def test_analyzer_error_marks_failed_without_raising(self):
        fake = _FakeAnalyzer(exc=AnalyzerError("boom"))
        result = self._run(fake)
        self.assertEqual(result["status"], Clip.AnalysisStatus.FAILED)
        self.assertIn("boom", self.clip.analysis_error)

    def test_missing_media_is_handled(self):
        with patch(
            "apps.clips.analysis.services.build_analyzer",
            return_value=_FakeAnalyzer(),
        ), patch(
            "apps.clips.analysis.services.materialize_video_path",
            side_effect=AnalyzerError("no file"),
        ):
            result = analysis_services.analyze_clip(self.clip)
        self.clip.refresh_from_db()
        self.assertEqual(result["status"], Clip.AnalysisStatus.FAILED)
        self.assertIn("no file", self.clip.analysis_error)

    def test_concurrent_clip_is_skipped(self):
        self.clip.analysis_status = Clip.AnalysisStatus.PROCESSING
        self.clip.save()
        fake = _FakeAnalyzer(
            AnalysisResult(3.0, 17.0, 0.9, "x", "fake-v1", {"duration": 20.0})
        )
        result = self._run(fake)
        self.assertEqual(result["status"], "processing")
        self.assertEqual(fake.calls, 0)


class LocalAnalyzerMathTests(SimpleTestCase):
    def test_parse_silences(self):
        text = (
            "[silencedetect @ 0x] silence_start: 0\n"
            "[silencedetect @ 0x] silence_end: 2.5 | silence_duration: 2.5\n"
            "[silencedetect @ 0x] silence_start: 18.0\n"
            "[silencedetect @ 0x] silence_end: 19.5 | silence_duration: 1.5\n"
        )
        self.assertEqual(parse_silences(text), [(0.0, 2.5), (18.0, 19.5)])

    def test_parse_scene_times(self):
        text = (
            "[Parsed_showinfo_2 @ 0x] n:0 pts:0 pts_time:1.234 ...\n"
            "[Parsed_showinfo_2 @ 0x] n:1 pts:0 pts_time:12.5 ...\n"
        )
        self.assertEqual(parse_scene_times(text), [1.234, 12.5])

    def test_compute_window_brackets_prediction_with_context(self):
        window = compute_window(
            prediction=14.0,
            clip_start=0.0,
            clip_end=20.0,
            silences=[(0.0, 3.0), (17.0, 20.0)],
        )
        self.assertLess(window["start"], 14.0)
        self.assertGreater(window["end"], 14.0)
        self.assertGreaterEqual(window["start"], 0.0)
        self.assertLessEqual(window["end"], 20.0)
        self.assertGreaterEqual(window["confidence"], 0.5)

    def test_compute_window_without_silence_is_low_confidence(self):
        window = compute_window(
            prediction=14.0, clip_start=0.0, clip_end=20.0, silences=[]
        )
        self.assertLess(window["start"], 14.0)
        self.assertLessEqual(window["end"], 20.0)
        self.assertLessEqual(window["confidence"], 0.55)


class AnalyzeClipsCommandTests(TestCase):
    def setUp(self):
        self.mode = make_mode()

    def test_processes_only_pending_clips(self):
        pending = make_clip(
            self.mode, title="Pending", analysis_status=Clip.AnalysisStatus.PENDING
        )
        make_clip(self.mode, title="Done", analysis_status=Clip.AnalysisStatus.COMPLETED)
        out = StringIO()
        with patch(
            "apps.clips.management.commands.analyze_clips.analyze_clip",
            return_value={"status": Clip.AnalysisStatus.COMPLETED},
        ) as mocked:
            call_command("analyze_clips", limit=10, stdout=out)
        self.assertEqual(mocked.call_count, 1)
        self.assertEqual(mocked.call_args.args[0].pk, pending.pk)


class AdminAnalysisActionTests(TestCase):
    def setUp(self):
        self.mode = make_mode()
        self.admin = User.objects.create_user(
            username="operator", password="StrongPass!234", is_staff=True
        )
        self.admin_obj = ClipAdmin(Clip, AdminSite())

    def _request(self):
        return RequestFactory().post("/")

    def test_approve_selected_applies_recommendation(self):
        clip = make_clip(self.mode)
        clip.recommended_start_timestamp = 3.0
        clip.recommended_end_timestamp = 17.0
        clip.recommendation_status = Clip.RecommendationStatus.PENDING
        clip.save()
        with patch.object(ClipAdmin, "message_user"):
            self.admin_obj.approve_selected(
                self._request(), Clip.objects.filter(pk=clip.pk)
            )
        clip.refresh_from_db()
        self.assertEqual(clip.start_timestamp, 3.0)
        self.assertEqual(clip.recommendation_status, Clip.RecommendationStatus.APPROVED)

    def test_large_batch_queues_instead_of_running(self):
        make_clip(self.mode, title="A")
        make_clip(self.mode, title="B")
        with patch.object(ClipAdmin, "message_user"), override_settings(
            ANALYSIS_INLINE_LIMIT=1
        ):
            self.admin_obj.analyze_selected(
                self._request(), Clip.objects.all()
            )
        self.assertEqual(
            Clip.objects.filter(analysis_status=Clip.AnalysisStatus.PENDING).count(), 2
        )

    def test_small_batch_runs_inline(self):
        clip = make_clip(self.mode)
        with patch.object(ClipAdmin, "message_user"), patch(
            "apps.clips.admin.analyze_clip",
            return_value={"status": Clip.AnalysisStatus.COMPLETED},
        ) as mocked, override_settings(ANALYSIS_INLINE_LIMIT=3):
            self.admin_obj.analyze_selected(
                self._request(), Clip.objects.filter(pk=clip.pk)
            )
        self.assertEqual(mocked.call_count, 1)

    def test_revert_selected_restores_original(self):
        clip = make_clip(self.mode)
        clip.recommended_start_timestamp = 3.0
        clip.recommended_end_timestamp = 17.0
        clip.recommendation_status = Clip.RecommendationStatus.PENDING
        clip.save()
        analysis_services.apply_recommendation(clip)
        with patch.object(ClipAdmin, "message_user"):
            self.admin_obj.revert_selected(
                self._request(), Clip.objects.filter(pk=clip.pk)
            )
        clip.refresh_from_db()
        self.assertEqual(clip.start_timestamp, 0.0)
        self.assertEqual(clip.end_timestamp, 20.0)

    def test_preview_page_renders_for_staff(self):
        from django.test import Client
        from django.urls import reverse

        clip = make_clip(self.mode)
        clip.recommended_start_timestamp = 3.0
        clip.recommended_end_timestamp = 17.0
        clip.recommendation_status = Clip.RecommendationStatus.PENDING
        clip.save()
        client = Client()
        client.force_login(self.admin)
        response = client.get(reverse("admin:clips_clip_preview", args=[clip.pk]))
        self.assertEqual(response.status_code, 200)
        body = response.content.decode()
        self.assertIn("Recommended window", body)
        self.assertIn("Approve recommended trim", body)

    def test_admin_changelist_and_change_form_render(self):
        from django.test import Client
        from django.urls import reverse

        superuser = User.objects.create_superuser(
            username="root", password="StrongPass!234"
        )
        clip = make_clip(self.mode)
        client = Client()
        client.force_login(superuser)
        storages = {
            "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
            "staticfiles": {
                "BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"
            },
        }
        with override_settings(STORAGES=storages):
            self.assertEqual(
                client.get(reverse("admin:clips_clip_changelist")).status_code, 200
            )
            self.assertEqual(
                client.get(
                    reverse("admin:clips_clip_change", args=[clip.pk])
                ).status_code,
                200,
            )


# ---------------------------------------------------------------------------
# Vision-based analysis
# ---------------------------------------------------------------------------

from apps.clips.analysis import AnalyzerUnavailable  # noqa: E402
from apps.clips.analysis import build_analyzer  # noqa: E402
from apps.clips.analysis.validation import validate_vision_payload  # noqa: E402
from apps.clips.analysis.vlm import VLMVisionAnalyzer  # noqa: E402


def _vision_payload(**overrides):
    payload = {
        "clutch_player": "FiNESSE",
        "clutch_start_timestamp": 24.5,
        "opponent_count": 4,
        "clutch_kills": [
            {"timestamp": 26.0, "victim": "Sacy", "evidence": "kill feed"},
            {"timestamp": 29.0, "victim": "Less", "evidence": "kill feed"},
        ],
        "clutch_failed": True,
        "key_events": [
            {"timestamp": 24.5, "type": "last_survivor", "evidence": "team dead"},
            {"timestamp": 30.5, "type": "elimination", "evidence": "player died"},
        ],
        "recommended_start_timestamp": 18.0,
        "recommended_end_timestamp": 32.0,
        "suggested_pause_timestamp": 24.5,
        "visual_evidence": ["kill feed shows two kills"],
        "confidence": 0.8,
        "reasoning": "Clutch starts at 24.5s.",
        "needs_review": False,
    }
    payload.update(overrides)
    return payload


class VisionValidationTests(SimpleTestCase):
    def validate(self, **overrides):
        return validate_vision_payload(
            _vision_payload(**overrides),
            duration=40.0,
            prediction=25.0,
            clip_start=0.0,
            clip_end=40.0,
            pause_tolerance=3.0,
            min_confidence=0.5,
        )

    def test_valid_payload_passes(self):
        result = self.validate()
        self.assertTrue(result["ok"], result["issues"])
        self.assertFalse(result["needs_review"])
        self.assertEqual(result["normalized"]["clutch_kills_count"], 2)
        self.assertEqual(result["normalized"]["clutch_player"], "FiNESSE")

    def test_missing_window_is_blocking(self):
        result = self.validate(recommended_start_timestamp=None)
        self.assertTrue(result["blocking"])
        self.assertTrue(result["needs_review"])

    def test_out_of_range_timestamp_flagged(self):
        result = self.validate(recommended_end_timestamp=99.0)
        self.assertFalse(result["ok"])
        self.assertTrue(result["needs_review"])

    def test_end_before_start_is_blocking(self):
        result = self.validate(
            recommended_start_timestamp=30.0, recommended_end_timestamp=20.0
        )
        self.assertTrue(result["blocking"])

    def test_outcome_contradiction_flagged(self):
        result = self.validate(clutch_failed=False)
        self.assertFalse(result["ok"])
        self.assertTrue(any("succeeded" in issue for issue in result["issues"]))

    def test_single_opponent_flagged(self):
        result = self.validate(opponent_count=1)
        self.assertFalse(result["ok"])

    def test_unsorted_kills_flagged(self):
        result = self.validate(
            clutch_kills=[
                {"timestamp": 29.0},
                {"timestamp": 26.0},
            ]
        )
        self.assertTrue(any("not in order" in issue for issue in result["issues"]))

    def test_pause_mismatch_flagged(self):
        result = self.validate(clutch_start_timestamp=10.0)
        self.assertTrue(any("differs" in issue for issue in result["issues"]))
        self.assertTrue(result["needs_review"])


class VisionAnalyzerPipelineTests(TestCase):
    VLM_SETTINGS = {
        "ANALYSIS_PROVIDER": "vlm",
        "VLM_PROVIDER": "openai",
        "VLM_API_KEY": "test-key",
        "VLM_MODEL": "gpt-4o",
        "VLM_COARSE_MAX_FRAMES": 4,
        "VLM_FINE_MAX_FRAMES": 6,
        "VLM_FINE_INTERVAL": 1.0,
        "VLM_PAUSE_TOLERANCE": 3.0,
        "VLM_INPUT_COST_PER_M": 2.50,
        "VLM_OUTPUT_COST_PER_M": 10.00,
    }

    def _run(self, coarse, fine, *, prediction=25.0, duration=40.0):
        import json
        import tempfile
        from pathlib import Path

        with override_settings(**self.VLM_SETTINGS):
            analyzer = VLMVisionAnalyzer()
            tmp = tempfile.TemporaryDirectory()
            self.addCleanup(tmp.cleanup)
            clip_path = Path(tmp.name) / "clip.mp4"
            clip_path.write_bytes(b"not-a-real-video")
            records = [
                {"timestamp": 10.0, "path": "a.jpg", "filename": "a.jpg"},
                {"timestamp": 20.0, "path": "b.jpg", "filename": "b.jpg"},
            ]
            with patch(
                "apps.clips.analysis.vlm.probe_duration", return_value=duration
            ), patch(
                "apps.clips.analysis.vlm.frame_lib.clip_frames_dir",
                return_value=Path(tmp.name),
            ), patch(
                "apps.clips.analysis.vlm.frame_lib.extract_timeline",
                side_effect=[records, records],
            ), patch(
                "apps.clips.analysis.vlm.frame_lib.encode_image", return_value="b64"
            ), patch(
                "apps.clips.analysis.vlm.frame_lib.write_manifest"
            ), patch.object(
                VLMVisionAnalyzer,
                "_call",
                side_effect=[
                    (json.dumps(coarse), {"input_tokens": 800, "output_tokens": 200}),
                    (json.dumps(fine), {"input_tokens": 1200, "output_tokens": 400}),
                ],
            ) as call:
                result = analyzer.analyze(
                    str(clip_path),
                    prediction=prediction,
                    clip_start=0.0,
                    clip_end=duration,
                    clip_id="test",
                )
        return result, call

    def test_two_pass_pipeline_returns_structured_result(self):
        coarse = {
            "clutch_start_timestamp": 24.5,
            "clutch_end_timestamp": 31.0,
            "opponent_count": 4,
            "clutch_failed": True,
            "confidence": 0.7,
            "needs_review": False,
        }
        result, call = self._run(coarse, _vision_payload())
        self.assertEqual(call.call_count, 2)
        self.assertEqual(result.start, 18.0)
        self.assertEqual(result.end, 32.0)
        self.assertEqual(result.clutch_player, "FiNESSE")
        self.assertEqual(result.opponent_count, 4)
        self.assertEqual(result.clutch_kills, 2)
        self.assertTrue(result.clutch_failed)
        self.assertEqual(result.model, "gpt-4o")
        self.assertFalse(result.needs_review)
        # 2000 input + 600 output tokens at the configured rates.
        self.assertAlmostEqual(result.cost_usd, 0.011, places=4)

    def test_blocking_output_raises(self):
        coarse = {"clutch_start_timestamp": 24.5, "clutch_end_timestamp": 31.0}
        bad_fine = _vision_payload(recommended_start_timestamp=None)
        with self.assertRaises(AnalyzerError):
            self._run(coarse, bad_fine)

    def test_missing_config_raises_unavailable(self):
        with override_settings(
            ANALYSIS_PROVIDER="vlm", VLM_PROVIDER="", VLM_API_KEY="", VLM_MODEL=""
        ):
            with self.assertRaises(AnalyzerUnavailable):
                VLMVisionAnalyzer()

    def test_retries_then_raises_on_rate_limit(self):
        import urllib.error

        with override_settings(**self.VLM_SETTINGS, VLM_MAX_RETRIES=1):
            analyzer = VLMVisionAnalyzer()
        error = urllib.error.HTTPError("http://x", 429, "rate", {}, None)
        with patch(
            "apps.clips.analysis.vlm.urllib.request.urlopen", side_effect=error
        ) as urlopen, patch("apps.clips.analysis.vlm.time.sleep"):
            with self.assertRaises(AnalyzerError):
                analyzer._post_with_retry("http://x", {}, {})
        self.assertEqual(urlopen.call_count, 2)


class VisionServicePersistTests(TestCase):
    def _result(self, **overrides):
        fields = dict(
            start=3.0,
            end=17.0,
            confidence=0.83,
            reasoning="Vision says so.",
            provider="vlm-openai-v2",
            model="gpt-4o",
            clutch_start=10.0,
            clutch_player="crashies",
            opponent_count=3,
            clutch_kills=2,
            clutch_failed=True,
            suggested_pause=9.5,
            events=[{"timestamp": 10.0, "type": "last_survivor", "evidence": "x"}],
            evidence=["kill feed shows two kills"],
            needs_review=False,
            cost_usd=0.05,
            details={"ok": True},
        )
        fields.update(overrides)
        return AnalysisResult(**fields)

    def test_vision_fields_persist(self):
        mode = make_mode()
        clip = make_clip(mode)
        fake = _FakeAnalyzer(self._result())
        with patch(
            "apps.clips.analysis.services.build_analyzer", return_value=fake
        ), patch(
            "apps.clips.analysis.services.materialize_video_path",
            return_value=("/tmp/f.mp4", None),
        ):
            result = analysis_services.analyze_clip(clip)
        clip.refresh_from_db()
        self.assertEqual(result["status"], Clip.AnalysisStatus.COMPLETED)
        self.assertEqual(clip.clutch_player, "crashies")
        self.assertEqual(clip.opponent_count, 3)
        self.assertEqual(clip.clutch_kills, 2)
        self.assertTrue(clip.clutch_failed)
        self.assertEqual(clip.analysis_model, "gpt-4o")
        self.assertEqual(clip.analysis_events[0]["type"], "last_survivor")
        self.assertEqual(clip.analysis_evidence, ["kill feed shows two kills"])
        self.assertFalse(clip.needs_review)

    def test_needs_review_flag_routes_to_review(self):
        mode = make_mode()
        clip = make_clip(mode)
        fake = _FakeAnalyzer(self._result(needs_review=True))
        with patch(
            "apps.clips.analysis.services.build_analyzer", return_value=fake
        ), patch(
            "apps.clips.analysis.services.materialize_video_path",
            return_value=("/tmp/f.mp4", None),
        ):
            result = analysis_services.analyze_clip(clip)
        clip.refresh_from_db()
        self.assertEqual(result["status"], Clip.AnalysisStatus.NEEDS_REVIEW)
        self.assertTrue(clip.needs_review)


class VisionNoFallbackTests(TestCase):
    def test_vision_provider_without_config_fails_clearly(self):
        with override_settings(
            ANALYSIS_PROVIDER="vlm", VLM_PROVIDER="", VLM_API_KEY="", VLM_MODEL=""
        ):
            with self.assertRaises(AnalyzerUnavailable):
                build_analyzer()
            clip = make_clip(make_mode())
            result = analysis_services.analyze_clip(clip)
        clip.refresh_from_db()
        self.assertEqual(result["status"], Clip.AnalysisStatus.FAILED)
        self.assertEqual(clip.analysis_status, Clip.AnalysisStatus.FAILED)
        self.assertIn("not configured", clip.analysis_error)


class AnalyzeClipsEstimateTests(TestCase):
    def test_estimate_makes_no_api_calls(self):
        mode = make_mode()
        make_clip(mode, title="A")
        make_clip(mode, title="B")
        out = StringIO()
        with patch(
            "apps.clips.management.commands.analyze_clips.analyze_clip"
        ) as mocked:
            call_command("analyze_clips", estimate=True, limit=10, stdout=out)
        mocked.assert_not_called()
        text = out.getvalue()
        self.assertIn("Estimated", text)
        self.assertIn("No API calls", text)


class DeepSeekAdapterTests(TestCase):
    """DeepSeek uses the OpenAI-compatible path; no network calls are made."""

    def test_deepseek_defaults_model_and_base_url(self):
        with override_settings(
            VLM_PROVIDER="deepseek",
            VLM_API_KEY="test-key",
            VLM_MODEL="",
            VLM_BASE_URL="",
        ):
            analyzer = VLMVisionAnalyzer()
        self.assertEqual(analyzer.model, "deepseek-flash")
        self.assertEqual(analyzer.base_url, "https://api.deepseek.com")
        self.assertEqual(
            analyzer._openai_url(), "https://api.deepseek.com/chat/completions"
        )

    def test_deepseek_payload_uses_model_and_thinking(self):
        with override_settings(
            VLM_PROVIDER="deepseek",
            VLM_API_KEY="test-key",
            VLM_MODEL="deepseek-flash",
            VLM_BASE_URL="https://api.deepseek.com",
            VLM_THINKING="disabled",
        ):
            analyzer = VLMVisionAnalyzer()
        response = {
            "choices": [{"message": {"content": "{}"}}],
            "usage": {"prompt_tokens": 1, "completion_tokens": 1},
        }
        with patch.object(
            analyzer, "_post_with_retry", return_value=response
        ) as mock_post:
            analyzer._call_openai(["b64"], "prompt")
        url, payload, _headers = mock_post.call_args.args
        self.assertEqual(url, "https://api.deepseek.com/chat/completions")
        self.assertEqual(payload["model"], "deepseek-flash")
        self.assertEqual(payload["thinking"], {"type": "disabled"})
        self.assertEqual(payload["response_format"], {"type": "json_object"})

    def test_openai_endpoint_unchanged(self):
        from apps.clips.analysis.vlm import OPENAI_URL

        with override_settings(
            VLM_PROVIDER="openai",
            VLM_API_KEY="test-key",
            VLM_MODEL="gpt-4o",
            VLM_BASE_URL="",
            VLM_THINKING="disabled",
        ):
            analyzer = VLMVisionAnalyzer()
        self.assertEqual(analyzer._openai_url(), OPENAI_URL)
        response = {
            "choices": [{"message": {"content": "{}"}}],
            "usage": {"prompt_tokens": 1, "completion_tokens": 1},
        }
        with patch.object(
            analyzer, "_post_with_retry", return_value=response
        ) as mock_post:
            analyzer._call_openai(["b64"], "prompt")
        _url, payload, _headers = mock_post.call_args.args
        self.assertNotIn("thinking", payload)

    def test_custom_openai_base_url_is_joined(self):
        with override_settings(
            VLM_PROVIDER="openai",
            VLM_API_KEY="test-key",
            VLM_MODEL="some-model",
            VLM_BASE_URL="https://host/v1",
        ):
            analyzer = VLMVisionAnalyzer()
        self.assertEqual(analyzer._openai_url(), "https://host/v1/chat/completions")

    def test_deepseek_is_configured_without_explicit_model(self):
        from apps.clips.analysis import vlm_configured

        with override_settings(
            VLM_PROVIDER="deepseek", VLM_API_KEY="k", VLM_MODEL=""
        ):
            self.assertTrue(vlm_configured())
        with override_settings(
            VLM_PROVIDER="openai", VLM_API_KEY="k", VLM_MODEL=""
        ):
            self.assertFalse(vlm_configured())


class CommandCodeCLIAnalyzerTests(TestCase):
    """The CLI analyzer is exercised with mocks; cmdc is never invoked."""

    def _analyzer(self, **overrides):
        import sys

        settings_override = {
            "ANALYSIS_PROVIDER": "commandcode",
            "COMMANDCODE_CLI_MODEL": "deepseek/deepseek-v4.1-flash",
            "COMMANDCODE_CLI_MAX_TURNS": 6,
            "COMMANDCODE_CLI_EFFORT": "low",
            "COMMANDCODE_CLI_SINGLE_PASS": False,
            "COMMANDCODE_CLI_COARSE_FRAMES": 6,
            "COMMANDCODE_CLI_FINE_FRAMES": 8,
            "COMMANDCODE_CLI_NO_SKILLS": True,
            "COMMANDCODE_CLI_SAFE_MODE": True,
        }
        settings_override.update(overrides)
        with override_settings(**settings_override):
            with patch(
                "apps.clips.analysis.commandcode_cli.shutil.which",
                return_value=sys.executable,
            ):
                from apps.clips.analysis.commandcode_cli import CommandCodeCLIAnalyzer

                return CommandCodeCLIAnalyzer()

    def test_build_argv_is_safe_and_uses_stdin(self):
        analyzer = self._analyzer()
        argv = analyzer.build_argv()
        self.assertEqual(argv[0], analyzer.binary)
        self.assertIn("-p", argv)
        self.assertIn("-m", argv)
        self.assertIn("deepseek/deepseek-v4.1-flash", argv)
        self.assertIn("--output-format", argv)
        self.assertIn("--no-session", argv)
        self.assertIn("--skip-onboarding", argv)
        self.assertIn("--effort", argv)
        self.assertIn("low", argv)
        self.assertIn("--no-skills", argv)
        self.assertIn("--safe-mode", argv)
        self.assertEqual(argv[argv.index("--max-turns") + 1], "6")
        self.assertNotIn("--yolo", argv)
        # The prompt is delivered via stdin, not argv.
        self.assertNotIn("prompt text", argv)

    def test_invoke_uses_shell_false_and_stdin(self):
        import json
        import subprocess

        analyzer = self._analyzer()
        ndjson = "\n".join(
            [
                json.dumps({"type": "event", "event": {"type": "tool_running"}}),
                json.dumps(
                    {
                        "type": "result",
                        "subtype": "success",
                        "durationMs": 1234,
                        "usage": {"input_tokens": 900, "output_tokens": 100},
                        "finalText": '{"ok": true}',
                    }
                ),
            ]
        )
        completed = subprocess.CompletedProcess(
            args=[], returncode=0, stdout=ndjson, stderr=""
        )
        with patch(
            "apps.clips.analysis.commandcode_cli.subprocess.run",
            return_value=completed,
        ) as run:
            text, usage, duration, result, stderr, events = analyzer._invoke("PROMPT")
        kwargs = run.call_args.kwargs
        self.assertIs(kwargs["shell"], False)
        self.assertEqual(kwargs["input"], "PROMPT")
        self.assertEqual(kwargs["timeout"], analyzer.timeout)
        self.assertNotIn("--yolo", run.call_args.args[0])
        self.assertEqual(text, '{"ok": true}')
        self.assertEqual(
            usage,
            {
                "input_tokens": 900,
                "output_tokens": 100,
                "cache_read_tokens": 0,
                "cache_write_tokens": 0,
            },
        )
        self.assertEqual(duration, 1234)
        self.assertEqual(stderr, "")
        self.assertEqual(events["total"], 1)
        self.assertEqual(events["tool_calls"], 1)

    def test_exit_codes_map_to_clear_errors(self):
        import subprocess

        analyzer = self._analyzer()
        for code, needle in ((3, "authenticated"), (5, "rate limit"), (10, "credits")):
            completed = subprocess.CompletedProcess(
                args=[], returncode=code, stdout="", stderr="detail"
            )
            with patch(
                "apps.clips.analysis.commandcode_cli.subprocess.run",
                return_value=completed,
            ):
                with self.assertRaisesMessage(AnalyzerError, needle):
                    analyzer._invoke("PROMPT")

    def test_missing_result_line_raises(self):
        import subprocess

        analyzer = self._analyzer()
        completed = subprocess.CompletedProcess(
            args=[], returncode=0, stdout="", stderr=""
        )
        with patch(
            "apps.clips.analysis.commandcode_cli.subprocess.run",
            return_value=completed,
        ):
            with self.assertRaisesMessage(AnalyzerError, "no result"):
                analyzer._invoke("PROMPT")

    def test_usage_normalization_and_cost(self):
        analyzer = self._analyzer(
            COMMANDCODE_CLI_INPUT_COST_PER_M=0.15,
            COMMANDCODE_CLI_OUTPUT_COST_PER_M=0.60,
            COMMANDCODE_CLI_CACHE_READ_COST_PER_M=0.003,
        )
        usage = analyzer._normalize_usage(
            {
                "prompt_tokens": 1000,
                "completion_tokens": 500,
                "cacheReadTokens": 2000,
            }
        )
        self.assertEqual(
            usage,
            {
                "input_tokens": 1000,
                "output_tokens": 500,
                "cache_read_tokens": 2000,
                "cache_write_tokens": 0,
            },
        )
        # 1000*0.15/M + 2000*0.003/M + 500*0.60/M = 0.000456
        self.assertAlmostEqual(analyzer._cost(usage), 0.000456, delta=0.0001)

    def test_provider_selection_requires_no_api_key(self):
        import sys

        with override_settings(
            ANALYSIS_PROVIDER="commandcode",
            VLM_API_KEY="",
            VLM_PROVIDER="",
            VLM_MODEL="",
        ):
            with patch(
                "apps.clips.analysis.commandcode_cli.shutil.which",
                return_value=sys.executable,
            ):
                analyzer = build_analyzer()
        self.assertEqual(analyzer.__class__.__name__, "CommandCodeCLIAnalyzer")

    def test_two_pass_pipeline_with_mocked_cli(self):
        import json
        import tempfile
        from pathlib import Path

        analyzer = self._analyzer(
            COMMANDCODE_CLI_INPUT_COST_PER_M=0.15,
            COMMANDCODE_CLI_OUTPUT_COST_PER_M=0.60,
        )
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        clip_path = Path(tmp.name) / "clip.mp4"
        clip_path.write_bytes(b"not-a-real-video")
        records = [
            {"timestamp": 10.0, "path": str(Path(tmp.name) / "a.jpg"), "filename": "a.jpg"},
            {"timestamp": 20.0, "path": str(Path(tmp.name) / "b.jpg"), "filename": "b.jpg"},
        ]
        coarse = {
            "clutch_start_timestamp": 24.5,
            "clutch_end_timestamp": 31.0,
            "opponent_count": 4,
            "clutch_failed": True,
            "confidence": 0.7,
            "needs_review": False,
        }
        fine = _vision_payload()
        events = {"total": 3, "by_type": {"tool_running": 1}, "tool_calls": 1, "tools": {"read_file": 1}}
        invoke_results = [
            (
                json.dumps(coarse),
                {"input_tokens": 800, "output_tokens": 200},
                1000,
                {"type": "result", "subtype": "success"},
                "",
                events,
            ),
            (
                json.dumps(fine),
                {"input_tokens": 1200, "output_tokens": 400},
                1500,
                {"type": "result", "subtype": "success"},
                "",
                events,
            ),
        ]
        with patch(
            "apps.clips.analysis.commandcode_cli.probe_duration", return_value=40.0
        ), patch(
            "apps.clips.analysis.commandcode_cli.frame_lib.clip_frames_dir",
            return_value=Path(tmp.name),
        ), patch(
            "apps.clips.analysis.commandcode_cli.frame_lib.extract_timeline",
            side_effect=[records, records],
        ), patch(
            "apps.clips.analysis.commandcode_cli.frame_lib.write_manifest"
        ), patch.object(
            type(analyzer), "_invoke", side_effect=invoke_results
        ) as invoke:
            result = analyzer.analyze(
                str(clip_path),
                prediction=25.0,
                clip_start=0.0,
                clip_end=40.0,
                clip_id="cc-test",
            )
        self.assertEqual(invoke.call_count, 2)
        self.assertEqual(result.start, 18.0)
        self.assertEqual(result.end, 32.0)
        self.assertEqual(result.clutch_player, "FiNESSE")
        self.assertEqual(result.opponent_count, 4)
        self.assertEqual(result.clutch_kills, 2)
        self.assertEqual(result.model, "deepseek/deepseek-v4.1-flash")
        self.assertTrue(result.provider.startswith("commandcode-cli"))
        self.assertFalse(result.needs_review)
        # 2000 input at $0.15/M + 600 output at $0.60/M ≈ 0.00066 → 0.0007
        self.assertAlmostEqual(result.cost_usd, 0.0007, places=4)
        self.assertEqual(result.metrics["duration_ms"], 2500)
        self.assertEqual(result.metrics["mode"], "two-pass")
        self.assertEqual(result.metrics["turns"], 6)
        self.assertEqual(result.metrics["tool_calls"], 2)
        self.assertEqual(
            result.metrics["usage"],
            {
                "input_tokens": 2000,
                "output_tokens": 600,
                "cache_read_tokens": 0,
                "cache_write_tokens": 0,
            },
        )

    def test_single_pass_pipeline_makes_one_cli_call(self):
        import json
        import tempfile
        from pathlib import Path
        from types import SimpleNamespace

        analyzer = self._analyzer(
            COMMANDCODE_CLI_SINGLE_PASS=True, COMMANDCODE_CLI_SINGLE_FRAMES=6
        )
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        clip_path = Path(tmp.name) / "clip.mp4"
        clip_path.write_bytes(b"not-a-real-video")
        records = [
            {"timestamp": 20.0, "path": str(Path(tmp.name) / "a.jpg"), "filename": "a.jpg"},
            {"timestamp": 30.0, "path": str(Path(tmp.name) / "b.jpg"), "filename": "b.jpg"},
        ]
        invoke_results = [
            (
                json.dumps(_vision_payload()),
                {"input_tokens": 500, "output_tokens": 150},
                900,
                {"type": "result", "subtype": "success"},
                "",
                {"total": 2, "by_type": {}, "tool_calls": 1, "tools": {"read_file": 1}},
            )
        ]
        with patch(
            "apps.clips.analysis.commandcode_cli.probe_duration", return_value=40.0
        ), patch(
            "apps.clips.analysis.commandcode_cli.frame_lib.clip_frames_dir",
            return_value=Path(tmp.name),
        ), patch(
            "apps.clips.analysis.commandcode_cli.frame_lib.extract_timeline",
            return_value=records,
        ), patch(
            "apps.clips.analysis.commandcode_cli.frame_lib.write_manifest"
        ), patch(
            "apps.clips.analysis.commandcode_cli.LocalSignalAnalyzer.analyze",
            return_value=SimpleNamespace(start=18.0, end=32.0, reasoning="hint"),
        ), patch.object(
            type(analyzer), "_invoke", side_effect=invoke_results
        ) as invoke:
            result = analyzer.analyze(
                str(clip_path), prediction=25.0, clip_start=0.0,
                clip_end=40.0, clip_id="cc-single",
            )
        self.assertEqual(invoke.call_count, 1)
        self.assertEqual(result.metrics["mode"], "single-pass")
        self.assertEqual(result.start, 18.0)
        self.assertEqual(result.end, 32.0)
        self.assertEqual(result.metrics["turns"], 2)

    def test_parse_stream_counts_events_and_tools(self):
        import json

        analyzer = self._analyzer()
        ndjson = "\n".join(
            [
                json.dumps({"type": "event", "event": {"type": "tool_running", "toolName": "read_file"}}),
                json.dumps({"type": "event", "event": {"type": "tool_running", "toolName": "read_file"}}),
                json.dumps({"type": "event", "event": {"type": "assistant_text"}}),
                json.dumps({"type": "result", "subtype": "success", "finalText": "{}"}),
            ]
        )
        result, events = analyzer._parse_stream(ndjson)
        self.assertEqual(result["type"], "result")
        self.assertEqual(events["total"], 3)
        self.assertEqual(events["tool_calls"], 2)
        self.assertEqual(events["tools"]["read_file"], 2)

    def test_cost_includes_cache_read(self):
        analyzer = self._analyzer()
        usage = {
            "input_tokens": 0,
            "output_tokens": 0,
            "cache_read_tokens": 1_000_000,
            "cache_write_tokens": 0,
        }
        self.assertAlmostEqual(analyzer._cost(usage), 0.003, places=4)


class FrameOptimizationTests(SimpleTestCase):
    def test_dedupe_times_drops_near_duplicates(self):
        from apps.clips.analysis.frames import dedupe_times

        self.assertEqual(
            dedupe_times([1.0, 1.1, 1.5, 2.0], min_gap=0.35), [1.0, 1.5, 2.0]
        )

    def test_contact_sheets_reduce_image_count(self):
        import tempfile
        from pathlib import Path

        from PIL import Image

        from apps.clips.analysis.frames import build_contact_sheets

        with tempfile.TemporaryDirectory() as tmp:
            records = []
            for index in range(4):
                path = Path(tmp) / f"f{index}.jpg"
                Image.new("RGB", (200, 100), (index * 40, 60, 90)).save(path)
                records.append(
                    {"timestamp": float(index), "path": str(path), "filename": path.name}
                )
            sheets = build_contact_sheets(
                records, tmp, prefix="sheet", cols=2, rows=2, cell_width=100
            )
            self.assertEqual(len(sheets), 1)
            self.assertEqual(sheets[0]["timestamps"], [0.0, 1.0, 2.0, 3.0])
            self.assertTrue(Path(sheets[0]["path"]).exists())


class Phase0SafetyTests(TransactionTestCase):
    """Data-safety invariants: B1 (junction media), B2 (seed), B3 (admin bulk), B4 (backup)."""

    def setUp(self):
        self.mode = make_mode()
        self.admin = User.objects.create_user(
            username="safety_admin",
            password="StrongPass!234",
            is_staff=True,
            is_superuser=True,
        )
        self.token = Token.objects.create(user=self.admin)

    def test_b1_deleting_seeded_clip_never_deletes_archive_media(self):
        from rest_framework.test import APIClient

        with tempfile.TemporaryDirectory() as tmp:
            media_root = Path(tmp)
            archive_file = media_root / "Clutches" / "original_clutch.mp4"
            archive_file.parent.mkdir(parents=True, exist_ok=True)
            archive_file.write_bytes(b"precious-original-footage")

            managed_file = media_root / "clips" / "2026" / "12" / "managed.mp4"
            managed_file.parent.mkdir(parents=True, exist_ok=True)
            managed_file.write_bytes(b"managed-upload")

            with override_settings(MEDIA_ROOT=tmp):
                archive_clip = make_clip(
                    self.mode,
                    title="Archive clip",
                    video_asset="Clutches/original_clutch.mp4",
                )
                managed_clip = make_clip(
                    self.mode,
                    title="Managed clip",
                    video_asset="clips/2026/12/managed.mp4",
                )
                client = APIClient()
                client.credentials(HTTP_AUTHORIZATION=f"Token {self.token.key}")

                res1 = client.delete(f"/api/admin/clips/{archive_clip.id}/")
                self.assertEqual(res1.status_code, 200)
                self.assertTrue(archive_file.exists(), "Original archive MP4 must remain intact!")

                res2 = client.delete(f"/api/admin/clips/{managed_clip.id}/")
                self.assertEqual(res2.status_code, 200)
                self.assertFalse(managed_file.exists(), "Managed clips/ file should be cleaned up.")

    def test_b2_seed_vct_clips_never_overwrites_existing_rows(self):
        from apps.clips.management.commands import seed_vct_clips as seed_mod

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "Clutches").mkdir()
            (root / "Failed_Clutches").mkdir()
            (root / "Clutches" / "01 - test 1v3 clutch.mp4").write_bytes(b"fake")
            cache_file = root / "clip_durations.json"

            with patch.object(seed_mod, "SOURCE_ROOT", root), patch.object(
                seed_mod, "DURATION_CACHE", cache_file
            ), patch.object(seed_mod, "_probe_duration", return_value=30.0):
                out1 = StringIO()
                call_command("seed_vct_clips", stdout=out1)
                clip = Clip.objects.get(video_asset="Clutches/01 - test 1v3 clutch.mp4")

                # Simulate human edits + lock
                clip.title = "My Hand-Edited Title"
                clip.start_timestamp = 4.5
                clip.prediction_timestamp = 14.25
                clip.end_timestamp = 22.75
                clip.annotation_status = Clip.AnnotationStatus.LOCKED
                clip.save()

                out2 = StringIO()
                call_command("seed_vct_clips", stdout=out2)
                clip.refresh_from_db()
                self.assertEqual(clip.title, "My Hand-Edited Title")
                self.assertEqual(clip.start_timestamp, 4.5)
                self.assertEqual(clip.prediction_timestamp, 14.25)
                self.assertEqual(clip.end_timestamp, 22.75)
                self.assertEqual(clip.annotation_status, Clip.AnnotationStatus.LOCKED)

                # Even with --refresh-timestamps, locked clip is untouched
                out3 = StringIO()
                call_command("seed_vct_clips", refresh_timestamps=True, stdout=out3)
                clip.refresh_from_db()
                self.assertEqual(clip.start_timestamp, 4.5)
                self.assertEqual(clip.prediction_timestamp, 14.25)
                self.assertEqual(clip.end_timestamp, 22.75)

    def test_b3_admin_bulk_actions_skip_human_reviewed_and_locked_clips(self):
        admin_obj = ClipAdmin(Clip, AdminSite())
        req = RequestFactory().post("/")

        locked = make_clip(
            self.mode,
            title="Locked",
            start=5.0,
            prediction=12.0,
            end=19.0,
            annotation_status=Clip.AnnotationStatus.LOCKED,
        )
        locked.recommended_start_timestamp = 1.0
        locked.recommended_end_timestamp = 18.0
        locked.recommendation_status = Clip.RecommendationStatus.PENDING
        locked.original_start_timestamp = 0.0
        locked.original_end_timestamp = 20.0
        locked.save()

        reviewed = make_clip(
            self.mode,
            title="Reviewed",
            start=6.0,
            prediction=13.0,
            end=19.0,
            annotation_status=Clip.AnnotationStatus.HUMAN_REVIEWED,
        )
        reviewed.recommended_start_timestamp = 2.0
        reviewed.recommended_end_timestamp = 17.0
        reviewed.recommendation_status = Clip.RecommendationStatus.PENDING
        reviewed.save()

        seeded = make_clip(
            self.mode,
            title="Seeded",
            start=0.0,
            prediction=12.0,
            end=20.0,
            annotation_status=Clip.AnnotationStatus.SEEDED,
        )
        seeded.recommended_start_timestamp = 3.0
        seeded.recommended_end_timestamp = 17.0
        seeded.recommendation_status = Clip.RecommendationStatus.PENDING
        seeded.save()

        qs = Clip.objects.filter(pk__in=[locked.pk, reviewed.pk, seeded.pk])
        with patch.object(ClipAdmin, "message_user"):
            admin_obj.approve_selected(req, qs)
            admin_obj.revert_selected(req, Clip.objects.filter(pk=locked.pk))
            admin_obj.analyze_selected(req, Clip.objects.filter(pk=locked.pk))

        locked.refresh_from_db()
        reviewed.refresh_from_db()
        seeded.refresh_from_db()

        self.assertEqual((locked.start_timestamp, locked.end_timestamp), (5.0, 19.0))
        self.assertEqual((reviewed.start_timestamp, reviewed.end_timestamp), (6.0, 19.0))
        self.assertEqual((seeded.start_timestamp, seeded.end_timestamp), (3.0, 17.0))

    def test_b4_export_clips_backup_writes_valid_json(self):
        make_clip(self.mode, title="Backup target")
        with tempfile.TemporaryDirectory() as tmp:
            out_file = Path(tmp) / "clips.json"
            out = StringIO()
            call_command("export_clips_backup", output=str(out_file), stdout=out)
            self.assertTrue(out_file.exists())
            data = json.loads(out_file.read_text(encoding="utf-8"))
            self.assertEqual(len(data), 1)
            self.assertEqual(data[0]["fields"]["title"], "Backup target")


class Phase2IngestAndReviewTests(APITestCase):
    """Tests for Phase 2 VOD ingest helpers, publish guards, and Studio review/audio-sync APIs."""

    @classmethod
    def setUpTestData(cls):
        cls.mode = make_mode()
        cls.admin = User.objects.create_user(
            username="phase2_admin",
            password="StrongPass!234",
            is_staff=True,
            is_superuser=True,
        )

    def setUp(self):
        token, _ = Token.objects.get_or_create(user=self.admin)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")

    def test_score_parser_and_exclusion_guard(self):
        from apps.clips.ingest.exclusions import is_excluded_round, load_exclusion_keys
        from apps.clips.ingest.vod_locator import parse_score_string

        self.assertEqual(parse_score_string("7-5"), (7, 5))
        self.assertEqual(parse_score_string("12:10"), (12, 10))
        with self.assertRaises(ValueError):
            parse_score_string("invalid")

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "vct_masters_champions_failed_clutches.csv").write_text(
                "event,map,round,clutcher\nChampions 2024,Ascent,14,Smoggy\n",
                encoding="utf-8",
            )
            keys = load_exclusion_keys(source_root=root)
            self.assertTrue(
                is_excluded_round(
                    map_name="ascent", round_number=14, clutcher="smoggy", exclusion_keys=keys
                )
            )
            self.assertFalse(
                is_excluded_round(
                    map_name="Lotus", round_number=9, clutcher="Smoggy", exclusion_keys=keys
                )
            )

    def test_publish_blocks_setup_under_5_seconds(self):
        draft = make_clip(
            self.mode,
            title="Too short setup",
            start=10.0,
            prediction=13.5,
            end=20.0,
            is_published=False,
            annotation_status=Clip.AnnotationStatus.AI_SUGGESTED,
        )
        res = self.client.patch(
            f"/api/admin/clips/{draft.id}/", {"is_published": True}, format="json"
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("5.0 seconds", str(res.data))

        res_approve = self.client.post(
            f"/api/admin/clips/{draft.id}/review-approve/", {"publish": True}, format="json"
        )
        self.assertEqual(res_approve.status_code, 400)
        self.assertIn("5.0 seconds", str(res_approve.data))

    def test_review_approve_locks_human_reviewed_and_blocks_locked_ts_edit(self):
        draft = make_clip(
            self.mode,
            title="Ready draft",
            start=10.0,
            prediction=18.0,
            end=25.0,
            is_published=False,
            annotation_status=Clip.AnnotationStatus.AI_SUGGESTED,
        )
        draft.setup_asset = f"clips/{draft.id}/setup.mp4"
        draft.reveal_asset = f"clips/{draft.id}/reveal.mp4"
        draft.save(update_fields=["setup_asset", "reveal_asset"])

        with patch("apps.clips.views.build_split_assets_for_clip") as mocked_split:
            res = self.client.post(
                f"/api/admin/clips/{draft.id}/review-approve/",
                {"prediction_timestamp": 17.5, "publish": True},
                format="json",
            )
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(mocked_split.call_count, 1)
        draft.refresh_from_db()
        self.assertTrue(draft.is_published)
        self.assertEqual(draft.prediction_timestamp, 17.5)
        self.assertEqual(draft.annotation_status, Clip.AnnotationStatus.HUMAN_REVIEWED)
        self.assertEqual(draft.reviewed_by, self.admin)

        # Locked clips cannot have timestamps overwritten via review-approve
        draft.annotation_status = Clip.AnnotationStatus.LOCKED
        draft.save(update_fields=["annotation_status"])
        blocked = self.client.post(
            f"/api/admin/clips/{draft.id}/review-approve/",
            {"prediction_timestamp": 16.0, "publish": True},
            format="json",
        )
        self.assertEqual(blocked.status_code, 400)
        self.assertIn("locked", str(blocked.data).lower())

    def test_audio_sync_endpoint_flags_and_shifts_without_touching_timestamps(self):
        clip = make_clip(
            self.mode,
            title="Locked audio test",
            start=50.0,
            prediction=56.0,
            end=61.0,
            is_published=True,
            annotation_status=Clip.AnnotationStatus.LOCKED,
        )
        with patch("apps.clips.views.build_split_assets_for_clip") as mocked_split:
            res = self.client.post(
                f"/api/admin/clips/{clip.id}/audio-sync/",
                {"audio_offset_ms": -250, "audio_desync_flagged": True},
                format="json",
            )
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(mocked_split.call_count, 1)
        clip.refresh_from_db()
        self.assertEqual(clip.audio_offset_ms, -250)
        self.assertTrue(clip.audio_desync_flagged)
        self.assertEqual((clip.start_timestamp, clip.prediction_timestamp, clip.end_timestamp), (50.0, 56.0, 61.0))


class ClipSubmissionAPITests(APITestCase):
    def test_guest_and_user_can_submit_round_suggestions(self):
        from apps.clips.models import ClipSubmission

        guest_res = self.client.post(
            "/api/submissions/",
            {
                "event": "Champions 2024",
                "match_label": "FNC vs SEN",
                "map_name": "Sunset",
                "round_number": "12",
                "player": "TenZ",
                "scenario": "1v4",
                "outcome": "positive",
                "clip_url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                "notes": "Insane clutch on A site",
            },
            format="json",
        )
        self.assertEqual(guest_res.status_code, 201, guest_res.data)
        self.assertEqual(ClipSubmission.objects.count(), 1)
        self.assertIsNone(ClipSubmission.objects.first().submitted_by)

        user = User.objects.create_user(username="clip_hunter", password="StrongPass!234")
        token, _ = Token.objects.get_or_create(user=user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
        user_res = self.client.post(
            "/api/submissions/",
            {
                "event": "Masters Madrid 2024",
                "match_label": "PRX vs LOUD",
                "player": "f0rsakeN",
                "outcome": "negative",
            },
            format="json",
        )
        self.assertEqual(user_res.status_code, 201, user_res.data)
        latest = ClipSubmission.objects.get(pk=user_res.data["id"])
        self.assertEqual(latest.submitted_by, user)

    def test_submission_rejects_bad_url_scheme_and_protects_admin_endpoint(self):
        bad = self.client.post(
            "/api/submissions/",
            {
                "event": "Champions 2024",
                "match_label": "FNC vs SEN",
                "player": "TenZ",
                "outcome": "positive",
                "clip_url": "javascript:alert(1)",
            },
            format="json",
        )
        self.assertEqual(bad.status_code, 400)

        denied = self.client.get("/api/admin/submissions/")
        self.assertIn(denied.status_code, {401, 403})

        staff = User.objects.create_user(
            username="sub_admin", password="StrongPass!234", is_staff=True
        )
        token, _ = Token.objects.get_or_create(user=staff)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
        created = self.client.post(
            "/api/submissions/",
            {
                "event": "Masters Tokyo 2023",
                "match_label": "EG vs FNC",
                "player": "Derke",
                "outcome": "positive",
            },
            format="json",
        )
        sub_id = created.data["id"]

        listed = self.client.get("/api/admin/submissions/?status=pending")
        self.assertEqual(listed.status_code, 200)
        self.assertEqual(len(listed.data), 1)

        patched = self.client.patch(
            f"/api/admin/submissions/{sub_id}/",
            {"status": "added"},
            format="json",
        )
        self.assertEqual(patched.status_code, 200)
        self.assertEqual(patched.data["status"], "added")







