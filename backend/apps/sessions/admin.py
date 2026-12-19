from django.contrib import admin

from apps.sessions.models import Challenge, ChallengeClip, GameSession, SessionClip


class ChallengeClipInline(admin.TabularInline):
    model = ChallengeClip
    extra = 0
    autocomplete_fields = ["clip"]


@admin.register(Challenge)
class ChallengeAdmin(admin.ModelAdmin):
    list_display = ("name", "game_mode", "rounds", "is_featured", "is_active", "starts_at", "ends_at")
    list_filter = ("game_mode", "is_featured", "is_active")
    search_fields = ("name", "slug")
    inlines = [ChallengeClipInline]


class SessionClipInline(admin.TabularInline):
    model = SessionClip
    extra = 0
    readonly_fields = ("clip", "order")
    can_delete = False

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(GameSession)
class GameSessionAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "user",
        "game_mode",
        "status",
        "total_score",
        "correct_predictions",
        "total_rounds",
        "started_at",
        "completed_at",
    )
    list_filter = ("status", "game_mode", "session_type")
    search_fields = ("id", "user__username")
    readonly_fields = [field.name for field in GameSession._meta.fields]
    inlines = [SessionClipInline]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False
