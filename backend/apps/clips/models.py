import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models

from apps.games.models import GameMode


class Clip(models.Model):
    class Outcome(models.TextChoices):
        POSITIVE = "positive", "Positive play (Clutch / success)"
        NEGATIVE = "negative", "Negative play (Choke / failure)"

    class AnalysisStatus(models.TextChoices):
        NONE = "none", "Not analyzed"
        PENDING = "pending", "Pending"
        PROCESSING = "processing", "Processing"
        COMPLETED = "completed", "Completed"
        FAILED = "failed", "Failed"
        NEEDS_REVIEW = "needs_review", "Needs review"

    class RecommendationStatus(models.TextChoices):
        NONE = "none", "No recommendation"
        PENDING = "pending", "Awaiting review"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    class AnnotationStatus(models.TextChoices):
        SEEDED = "seeded", "Seeded (default)"
        AI_SUGGESTED = "ai_suggested", "AI suggested"
        HUMAN_REVIEWED = "human_reviewed", "Human reviewed"
        LOCKED = "locked", "Locked (protected)"

    class SourceType(models.TextChoices):
        BROADCAST = "broadcast", "Official broadcast"
        POV = "pov", "Player POV"
        HIGHLIGHT = "highlight", "Highlight edit"

    PROTECTED_ANNOTATION_STATUSES = (
        AnnotationStatus.HUMAN_REVIEWED,
        AnnotationStatus.LOCKED,
    )

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=120)
    description = models.TextField(blank=True)
    game_mode = models.ForeignKey(
        GameMode, on_delete=models.PROTECT, related_name="clips"
    )
    video_asset = models.FileField(upload_to="clips/%Y/%m/")
    poster = models.ImageField(upload_to="clips/posters/%Y/%m/", blank=True, null=True)
    setup_asset = models.FileField(upload_to="clips/", blank=True, null=True)
    reveal_asset = models.FileField(upload_to="clips/", blank=True, null=True)
    asset_version = models.PositiveIntegerField(default=0)
    start_timestamp = models.FloatField(default=0)
    prediction_timestamp = models.FloatField()
    end_timestamp = models.FloatField()
    correct_answer = models.CharField(max_length=12, choices=Outcome.choices)
    difficulty = models.CharField(
        max_length=12,
        choices=GameMode.Difficulty.choices,
        default=GameMode.Difficulty.MEDIUM,
    )
    context = models.JSONField(default=dict, blank=True)
    is_published = models.BooleanField(default=False)
    is_featured = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True, db_index=True)

    # --- annotation protection ---
    annotation_status = models.CharField(
        max_length=16,
        choices=AnnotationStatus.choices,
        default=AnnotationStatus.SEEDED,
        db_index=True,
    )
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reviewed_clips",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)

    # --- structured VCT ingest metadata & audio sync ---
    source_type = models.CharField(
        max_length=16, choices=SourceType.choices, blank=True, default=""
    )
    source_url = models.URLField(max_length=500, blank=True, default="")
    source_vod_seconds = models.FloatField(null=True, blank=True)
    event = models.CharField(max_length=120, blank=True, default="")
    year = models.PositiveSmallIntegerField(null=True, blank=True)
    map_name = models.CharField(max_length=40, blank=True, default="")
    round_number = models.PositiveSmallIntegerField(null=True, blank=True)
    clutcher = models.CharField(max_length=60, blank=True, default="")
    enemy_count = models.PositiveSmallIntegerField(null=True, blank=True)
    audio_offset_ms = models.IntegerField(default=0)
    audio_desync_flagged = models.BooleanField(default=False, db_index=True)

    # --- AI trim analysis (recommendations are never applied automatically) ---
    analysis_status = models.CharField(
        max_length=16,
        choices=AnalysisStatus.choices,
        default=AnalysisStatus.NONE,
        db_index=True,
    )
    recommendation_status = models.CharField(
        max_length=16,
        choices=RecommendationStatus.choices,
        default=RecommendationStatus.NONE,
    )
    analysis_provider = models.CharField(max_length=48, blank=True, default="")
    analysis_version = models.CharField(max_length=24, blank=True, default="")
    recommended_start_timestamp = models.FloatField(null=True, blank=True)
    recommended_end_timestamp = models.FloatField(null=True, blank=True)
    analysis_confidence = models.FloatField(null=True, blank=True)
    analysis_reasoning = models.TextField(blank=True, default="")
    analysis_error = models.TextField(blank=True, default="")
    analysis_completed_at = models.DateTimeField(null=True, blank=True)
    # Snapshots of the live timestamps before the first approved trim so any
    # applied recommendation can be reverted without touching the media.
    original_start_timestamp = models.FloatField(null=True, blank=True)
    original_end_timestamp = models.FloatField(null=True, blank=True)
    analysis_applied_at = models.DateTimeField(null=True, blank=True)

    # --- vision analysis detail (VLM) ---
    analysis_model = models.CharField(max_length=64, blank=True, default="")
    analysis_cost_usd = models.DecimalField(
        max_digits=8, decimal_places=4, null=True, blank=True
    )
    analysis_frames_dir = models.CharField(max_length=200, blank=True, default="")
    clutch_start_timestamp = models.FloatField(null=True, blank=True)
    clutch_player = models.CharField(max_length=60, blank=True, default="")
    opponent_count = models.PositiveSmallIntegerField(null=True, blank=True)
    clutch_kills = models.PositiveSmallIntegerField(null=True, blank=True)
    clutch_failed = models.BooleanField(null=True, blank=True)
    suggested_pause_timestamp = models.FloatField(null=True, blank=True)
    analysis_events = models.JSONField(default=list, blank=True)
    analysis_evidence = models.JSONField(default=list, blank=True)
    analysis_details = models.JSONField(default=dict, blank=True)
    needs_review = models.BooleanField(default=False, db_index=True)

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_clips",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-is_featured", "created_at"]
        indexes = [
            models.Index(fields=["game_mode", "is_published"]),
            models.Index(fields=["-created_at"]),
        ]

    def __str__(self):
        return self.title

    def clean(self):
        errors = {}
        if self.prediction_timestamp is None or self.start_timestamp is None:
            errors["prediction_timestamp"] = "A start and prediction timestamp are required."
        elif not (0 <= self.start_timestamp < self.prediction_timestamp):
            errors["prediction_timestamp"] = (
                "Start timestamp must be before the prediction timestamp."
            )
        if self.end_timestamp is None or (
            self.prediction_timestamp is not None
            and self.end_timestamp <= self.prediction_timestamp
        ):
            errors["end_timestamp"] = (
                "End timestamp must be after the prediction timestamp."
            )
        if errors:
            raise ValidationError(errors)

    @property
    def setup_seconds(self):
        return max(0, self.prediction_timestamp - self.start_timestamp)

    @property
    def reveal_seconds(self):
        return max(0, self.end_timestamp - self.prediction_timestamp)

    @property
    def duration(self):
        return round(max(0.0, self.end_timestamp - self.start_timestamp), 2)

    @property
    def recommended_duration(self):
        if (
            self.recommended_start_timestamp is None
            or self.recommended_end_timestamp is None
        ):
            return None
        return round(
            max(0.0, self.recommended_end_timestamp - self.recommended_start_timestamp), 2
        )

    @property
    def time_saved(self):
        recommended = self.recommended_duration
        if recommended is None:
            return None
        return round(max(0.0, self.duration - recommended), 2)

    @property
    def has_pending_recommendation(self):
        return (
            self.recommendation_status == self.RecommendationStatus.PENDING
            and self.recommended_start_timestamp is not None
            and self.recommended_end_timestamp is not None
        )

    @property
    def can_revert(self):
        return (
            self.original_start_timestamp is not None
            and self.original_end_timestamp is not None
        )

    @property
    def is_annotation_protected(self):
        return self.annotation_status in self.PROTECTED_ANNOTATION_STATUSES

    def public_context(self):
        """Context is explicitly authored by admins and must never contain the outcome."""
        return self.context or {}


class ClipSubmission(models.Model):
    """Community-submitted round suggestion awaiting manual review and trimming."""

    class Status(models.TextChoices):
        PENDING = "pending", "Pending review"
        APPROVED = "approved", "Approved"
        ADDED = "added", "Added to library"
        REJECTED = "rejected", "Rejected"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    submitted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="clip_submissions",
    )
    event = models.CharField(max_length=120)
    match_label = models.CharField(max_length=120)
    map_name = models.CharField(max_length=60, blank=True)
    round_number = models.CharField(max_length=20, blank=True)
    player = models.CharField(max_length=80)
    scenario = models.CharField(max_length=20, blank=True)
    outcome = models.CharField(
        max_length=16, choices=Clip.Outcome.choices, default=Clip.Outcome.POSITIVE
    )
    clip_url = models.URLField(max_length=500, blank=True)
    notes = models.TextField(max_length=600, blank=True)
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.PENDING, db_index=True
    )
    admin_notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "-created_at"]),
        ]

    def __str__(self):
        return f"{self.event} · {self.match_label} · {self.player} ({self.get_outcome_display()})"
