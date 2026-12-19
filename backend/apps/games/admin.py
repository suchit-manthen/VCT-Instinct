from django.contrib import admin

from apps.games.models import GameMode


@admin.register(GameMode)
class GameModeAdmin(admin.ModelAdmin):
    list_display = ("title", "slug", "difficulty", "is_active", "is_coming_soon", "sort_order")
    list_editable = ("is_active", "is_coming_soon", "sort_order")
    prepopulated_fields = {"slug": ("title",)}
    search_fields = ("title", "slug")
