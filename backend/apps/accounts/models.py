from django.conf import settings
from django.db import models
from django.db.models.signals import post_save
from django.dispatch import receiver


class UserProfile(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="profile"
    )
    display_name = models.CharField(max_length=40, blank=True)
    bio = models.CharField(max_length=180, blank=True)
    avatar = models.ImageField(upload_to="avatars/", blank=True, null=True)
    total_xp = models.BigIntegerField(default=0)
    games_played = models.PositiveIntegerField(default=0)
    perfect_sessions = models.PositiveIntegerField(default=0)
    predictions_made = models.PositiveIntegerField(default=0)
    correct_predictions = models.PositiveIntegerField(default=0)
    best_score = models.PositiveIntegerField(default=0)
    best_streak = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-total_xp"]

    def __str__(self):
        return self.display_name or self.user.username

    @property
    def accuracy(self):
        if not self.predictions_made:
            return 0.0
        return round((self.correct_predictions / self.predictions_made) * 100, 1)

    @property
    def name(self):
        return self.display_name or self.user.username


@receiver(post_save, sender=settings.AUTH_USER_MODEL)
def ensure_profile(sender, instance, created, **kwargs):
    if created:
        UserProfile.objects.create(user=instance)
    else:
        UserProfile.objects.get_or_create(user=instance)


class UserProgress(models.Model):
    """Aggregated per-mode progress, separate from the public profile identity."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="mode_progress"
    )
    game_mode = models.ForeignKey(
        "games.GameMode", on_delete=models.CASCADE, related_name="user_progress"
    )
    games_played = models.PositiveIntegerField(default=0)
    predictions_made = models.PositiveIntegerField(default=0)
    correct_predictions = models.PositiveIntegerField(default=0)
    best_score = models.PositiveIntegerField(default=0)
    best_streak = models.PositiveIntegerField(default=0)
    total_xp = models.BigIntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-total_xp"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "game_mode"], name="unique_user_mode_progress"
            )
        ]

    def __str__(self):
        return f"{self.user.username} / {self.game_mode.slug}"

    @property
    def accuracy(self):
        if not self.predictions_made:
            return 0.0
        return round((self.correct_predictions / self.predictions_made) * 100, 1)
