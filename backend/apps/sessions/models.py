import secrets
import uuid
from hashlib import sha256

from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.clips.models import Clip
from apps.games.models import GameMode, DEFAULT_SCORING


class Challenge(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    slug = models.SlugField(max_length=80, unique=True)
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True)
    game_mode = models.ForeignKey(
        GameMode, on_delete=models.PROTECT, related_name="challenges"
    )
    rounds = models.PositiveSmallIntegerField(default=10)
    clips = models.ManyToManyField(Clip, through="ChallengeClip", related_name="challenges")
    scoring_config = models.JSONField(default=dict, blank=True)
    is_featured = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    starts_at = models.DateTimeField(null=True, blank=True)
    ends_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-is_featured", "-created_at"]

    def __str__(self):
        return self.name

    @property
    def is_live(self):
        now = timezone.now()
        if not self.is_active:
            return False
        if self.starts_at and self.starts_at > now:
            return False
        if self.ends_at and self.ends_at < now:
            return False
        return True

    def selected_clips(self):
        return (
            self.clips.filter(is_published=True, deleted_at__isnull=True)
            .order_by("challengeclip__order")
        )


class ChallengeClip(models.Model):
    challenge = models.ForeignKey(
        Challenge, on_delete=models.CASCADE, related_name="challenge_clips"
    )
    clip = models.ForeignKey(Clip, on_delete=models.CASCADE)
    order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["order"]
        constraints = [
            models.UniqueConstraint(
                fields=["challenge", "order"], name="unique_challenge_clip_order"
            ),
            models.UniqueConstraint(
                fields=["challenge", "clip"], name="unique_challenge_clip"
            ),
        ]


class GameSession(models.Model):
    class Status(models.TextChoices):
        IN_PROGRESS = "in_progress", "In progress"
        COMPLETED = "completed", "Completed"
        ABANDONED = "abandoned", "Abandoned"

    class SessionType(models.TextChoices):
        SOLO = "solo", "Solo"
        CHALLENGE = "challenge", "Challenge"
        DAILY = "daily", "Daily"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="game_sessions",
    )
    guest_token_hash = models.CharField(
        max_length=64, unique=True, null=True, blank=True
    )
    game_mode = models.ForeignKey(
        GameMode, on_delete=models.PROTECT, related_name="sessions"
    )
    challenge = models.ForeignKey(
        Challenge,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="sessions",
    )
    session_type = models.CharField(
        max_length=16, choices=SessionType.choices, default=SessionType.SOLO
    )
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.IN_PROGRESS
    )
    total_score = models.PositiveIntegerField(default=0)
    total_rounds = models.PositiveSmallIntegerField(default=10)
    correct_predictions = models.PositiveSmallIntegerField(default=0)
    current_streak = models.PositiveSmallIntegerField(default=0)
    best_streak = models.PositiveSmallIntegerField(default=0)
    highest_round_score = models.PositiveIntegerField(default=0)
    base_points_total = models.PositiveIntegerField(default=0)
    streak_bonus_total = models.PositiveIntegerField(default=0)
    perfect_bonus = models.PositiveIntegerField(default=0)
    scoring_config = models.JSONField(default=dict, blank=True)
    started_at = models.DateTimeField(auto_now_add=True)
    last_activity_at = models.DateTimeField(auto_now=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-started_at"]
        indexes = [
            models.Index(fields=["user", "status", "-started_at"]),
            models.Index(fields=["status", "-completed_at"]),
        ]

    def __str__(self):
        owner = self.user.username if self.user else "guest"
        return f"{owner} / {self.game_mode.slug} / {self.id}"

    @staticmethod
    def hash_guest_token(token: str) -> str:
        return sha256(token.encode("utf-8")).hexdigest()

    @staticmethod
    def create_guest_token():
        token = secrets.token_urlsafe(36)
        return token, GameSession.hash_guest_token(token)

    @property
    def answered_count(self):
        return self.predictions.count()

    @property
    def accuracy(self):
        answered = self.answered_count
        if not answered:
            return 0.0
        return round((self.correct_predictions / answered) * 100, 1)

    @property
    def rating(self):
        score = self.total_score
        if score >= 900:
            return "Absolute Prediction Machine"
        if score >= 700:
            return "Clutch Expert"
        if score >= 500:
            return "Certified Gamer"
        if score >= 300:
            return "Average Chat Member"
        return "Spectator"

    def scoring(self):
        scoring = {
            "difficulty_points": dict(DEFAULT_SCORING["difficulty_points"]),
            "streak_bonus": dict(DEFAULT_SCORING["streak_bonus"]),
            "perfect_bonus": DEFAULT_SCORING["perfect_bonus"],
        }
        scoring.update(self.scoring_config or {})
        return scoring


class SessionClip(models.Model):
    session = models.ForeignKey(
        GameSession, on_delete=models.CASCADE, related_name="session_clips"
    )
    clip = models.ForeignKey(Clip, on_delete=models.PROTECT, related_name="session_clips")
    order = models.PositiveSmallIntegerField()

    class Meta:
        ordering = ["order"]
        constraints = [
            models.UniqueConstraint(
                fields=["session", "order"], name="unique_session_clip_order"
            ),
            models.UniqueConstraint(
                fields=["session", "clip"], name="unique_session_clip"
            ),
        ]

    def __str__(self):
        return f"{self.session_id} #{self.order}"
