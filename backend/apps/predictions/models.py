import uuid

from django.conf import settings
from django.db import models

from apps.clips.models import Clip
from apps.sessions.models import GameSession


class Prediction(models.Model):
    class Answer(models.TextChoices):
        POSITIVE = "positive", "Positive / Clutch"
        NEGATIVE = "negative", "Negative / Choke"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="predictions",
    )
    game_session = models.ForeignKey(
        GameSession, on_delete=models.CASCADE, related_name="predictions"
    )
    clip = models.ForeignKey(Clip, on_delete=models.PROTECT, related_name="predictions")
    selected_answer = models.CharField(max_length=12, choices=Answer.choices)
    is_correct = models.BooleanField()
    points_awarded = models.PositiveIntegerField(default=0)
    bonus_points = models.PositiveIntegerField(default=0)
    submitted_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["submitted_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["game_session", "clip"], name="unique_prediction_per_clip"
            )
        ]
        indexes = [
            models.Index(fields=["clip", "-submitted_at"]),
            models.Index(fields=["user", "-submitted_at"]),
        ]

    def __str__(self):
        return f"{self.game_session_id} / {self.selected_answer}"

    def save(self, *args, **kwargs):
        if self.pk and Prediction.objects.filter(pk=self.pk).exists():
            raise ValueError("Predictions are immutable once submitted.")
        super().save(*args, **kwargs)
