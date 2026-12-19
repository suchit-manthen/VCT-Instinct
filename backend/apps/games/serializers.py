from rest_framework import serializers

from apps.common.serializers import absolute_file_url
from apps.games.models import GameMode


class GameModePublicSerializer(serializers.ModelSerializer):
    cover_url = serializers.SerializerMethodField()
    clip_count = serializers.SerializerMethodField()
    difficulty_label = serializers.CharField(source="get_difficulty_display", read_only=True)
    scoring = serializers.SerializerMethodField()

    class Meta:
        model = GameMode
        fields = [
            "slug",
            "title",
            "short_title",
            "description",
            "question",
            "positive_label",
            "negative_label",
            "positive_hint",
            "negative_hint",
            "difficulty",
            "difficulty_label",
            "mechanic",
            "accent",
            "cover_url",
            "is_active",
            "is_coming_soon",
            "default_rounds",
            "clip_count",
            "scoring",
            "sort_order",
        ]

    def get_cover_url(self, obj):
        return absolute_file_url(self, obj.cover_image)

    def get_clip_count(self, obj):
        annotated = getattr(obj, "published_clip_count", None)
        if annotated is not None:
            return annotated
        return obj.clips.filter(is_published=True, deleted_at__isnull=True).count()

    def get_scoring(self, obj):
        return obj.resolved_scoring()


class GameModeAdminSerializer(GameModePublicSerializer):
    class Meta(GameModePublicSerializer.Meta):
        fields = GameModePublicSerializer.Meta.fields + [
            "id",
            "scoring_config",
            "created_at",
        ]
        read_only_fields = ["id", "created_at"]

    def validate_scoring_config(self, value):
        if value in (None, ""):
            return {}
        if not isinstance(value, dict):
            raise serializers.ValidationError("Scoring configuration must be an object.")
        allowed = {"difficulty_points", "streak_bonus", "perfect_bonus"}
        unknown = set(value) - allowed
        if unknown:
            raise serializers.ValidationError(
                f"Unknown scoring keys: {', '.join(sorted(unknown))}."
            )
        return value


class GameModeSessionSerializer(serializers.ModelSerializer):
    class Meta:
        model = GameMode
        fields = [
            "slug",
            "title",
            "question",
            "positive_label",
            "negative_label",
            "positive_hint",
            "negative_hint",
            "difficulty",
            "accent",
            "default_rounds",
        ]
