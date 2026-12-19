from django.contrib import admin

from apps.accounts.models import UserProfile, UserProgress


@admin.register(UserProfile)
class UserProfileAdmin(admin.ModelAdmin):
    list_display = (
        "user",
        "display_name",
        "total_xp",
        "games_played",
        "accuracy",
        "best_streak",
        "created_at",
    )
    search_fields = ("user__username", "display_name")
    readonly_fields = ("created_at", "updated_at")


@admin.register(UserProgress)
class UserProgressAdmin(admin.ModelAdmin):
    list_display = (
        "user",
        "game_mode",
        "games_played",
        "accuracy",
        "best_score",
        "best_streak",
        "total_xp",
    )
    list_filter = ("game_mode",)
    search_fields = ("user__username",)
    readonly_fields = ("updated_at",)
