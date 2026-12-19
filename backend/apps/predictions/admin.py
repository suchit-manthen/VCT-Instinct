from django.contrib import admin

from apps.predictions.models import Prediction


@admin.register(Prediction)
class PredictionAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "game_session",
        "clip",
        "selected_answer",
        "is_correct",
        "points_awarded",
        "bonus_points",
        "submitted_at",
    )
    list_filter = ("is_correct", "selected_answer")
    search_fields = ("clip__title", "game_session__id", "user__username")
    readonly_fields = [field.name for field in Prediction._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
