from django.db import models
from django.utils.text import slugify


DEFAULT_SCORING = {
    "difficulty_points": {"easy": 100, "medium": 125, "hard": 150, "insane": 200},
    "streak_bonus": {"3": 25, "5": 75},
    "perfect_bonus": 250,
}


class GameMode(models.Model):
    class Difficulty(models.TextChoices):
        EASY = "easy", "Easy"
        MEDIUM = "medium", "Medium"
        HARD = "hard", "Hard"
        INSANE = "insane", "Insane"

    slug = models.SlugField(max_length=60, unique=True)
    title = models.CharField(max_length=80)
    short_title = models.CharField(max_length=32, blank=True)
    description = models.TextField()
    question = models.CharField(max_length=80, default="WHAT HAPPENS NEXT?")
    positive_label = models.CharField(max_length=32, default="CLUTCH")
    negative_label = models.CharField(max_length=32, default="CHOKE")
    positive_hint = models.CharField(max_length=120, blank=True)
    negative_hint = models.CharField(max_length=120, blank=True)
    difficulty = models.CharField(
        max_length=12, choices=Difficulty.choices, default=Difficulty.MEDIUM
    )
    mechanic = models.CharField(max_length=24, default="binary")
    accent = models.CharField(max_length=16, default="#2dffa3")
    cover_image = models.ImageField(upload_to="games/", blank=True, null=True)
    is_active = models.BooleanField(default=True)
    is_coming_soon = models.BooleanField(default=False)
    sort_order = models.PositiveSmallIntegerField(default=0)
    default_rounds = models.PositiveSmallIntegerField(default=10)
    scoring_config = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["sort_order", "title"]

    def __str__(self):
        return self.title

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = slugify(self.title)
        super().save(*args, **kwargs)

    def resolved_scoring(self):
        scoring = {
            "difficulty_points": dict(DEFAULT_SCORING["difficulty_points"]),
            "streak_bonus": dict(DEFAULT_SCORING["streak_bonus"]),
            "perfect_bonus": DEFAULT_SCORING["perfect_bonus"],
        }
        scoring.update(self.scoring_config or {})
        return scoring
