from rest_framework import serializers

from apps.clips.models import Clip
from apps.common.serializers import absolute_file_url
from apps.games.models import GameMode


class ClipPublicSerializer(serializers.ModelSerializer):
    game_mode = serializers.SlugRelatedField(slug_field="slug", read_only=True)
    video_url = serializers.SerializerMethodField()
    poster_url = serializers.SerializerMethodField()
    difficulty_label = serializers.CharField(source="get_difficulty_display", read_only=True)

    class Meta:
        model = Clip
        fields = [
            "id",
            "title",
            "description",
            "game_mode",
            "video_url",
            "poster_url",
            "start_timestamp",
            "prediction_timestamp",
            "end_timestamp",
            "difficulty",
            "difficulty_label",
            "context",
            "is_featured",
            "created_at",
        ]

    def get_video_url(self, obj):
        return absolute_file_url(self, obj.video_asset)

    def get_poster_url(self, obj):
        return absolute_file_url(self, obj.poster)


class ClipGameplaySerializer(ClipPublicSerializer):
    """Public clip payload used before a prediction is locked.

    Omits title, description, and outcome-hinting context fields such as
    "type", "category" and "situation" so the browser cannot leak the answer
    from metadata while the prediction is still open.
    """

    context = serializers.SerializerMethodField()

    class Meta(ClipPublicSerializer.Meta):
        fields = [
            field
            for field in ClipPublicSerializer.Meta.fields
            if field not in {"title", "description"}
        ]

    def get_context(self, obj):
        context = obj.context or {}
        return {
            key: context[key]
            for key in ("agent", "map", "site", "players", "score", "round")
            if context.get(key)
        }


class ClipAdminSerializer(serializers.ModelSerializer):
    game_mode = serializers.SlugRelatedField(
        slug_field="slug", queryset=GameMode.objects.all()
    )
    video_url = serializers.SerializerMethodField()
    poster_url = serializers.SerializerMethodField()
    game_mode_title = serializers.CharField(source="game_mode.title", read_only=True)
    difficulty_label = serializers.CharField(source="get_difficulty_display", read_only=True)
    session_count = serializers.SerializerMethodField()
    prediction_count = serializers.SerializerMethodField()

    class Meta:
        model = Clip
        fields = [
            "id",
            "title",
            "description",
            "game_mode",
            "game_mode_title",
            "video_asset",
            "video_url",
            "poster",
            "poster_url",
            "start_timestamp",
            "prediction_timestamp",
            "end_timestamp",
            "correct_answer",
            "difficulty",
            "difficulty_label",
            "context",
            "is_published",
            "is_featured",
            "annotation_status",
            "session_count",
            "prediction_count",
            "created_by",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_by", "created_at", "updated_at"]
        extra_kwargs = {"video_asset": {"write_only": True, "required": False}}

    def get_video_url(self, obj):
        return absolute_file_url(self, obj.video_asset)

    def get_poster_url(self, obj):
        return absolute_file_url(self, obj.poster)

    def get_session_count(self, obj):
        annotated = getattr(obj, "admin_session_count", None)
        return annotated if annotated is not None else obj.session_clips.count()

    def get_prediction_count(self, obj):
        annotated = getattr(obj, "admin_prediction_count", None)
        return annotated if annotated is not None else obj.predictions.count()

    def validate_video_asset(self, value):
        if not value:
            return value
        if value.size > 200 * 1024 * 1024:
            raise serializers.ValidationError("Video must be smaller than 200 MB.")
        extension = str(value.name).lower().rsplit(".", 1)[-1]
        if extension not in {"mp4", "webm"}:
            raise serializers.ValidationError("Upload an MP4 or WebM video.")
        return value

    def validate_poster(self, value):
        if not value:
            return value
        if value.size > 8 * 1024 * 1024:
            raise serializers.ValidationError("Poster must be smaller than 8 MB.")
        return value

    def validate(self, attrs):
        instance = getattr(self, "instance", None)
        start = attrs.get("start_timestamp", getattr(instance, "start_timestamp", None))
        prediction = attrs.get(
            "prediction_timestamp", getattr(instance, "prediction_timestamp", None)
        )
        end = attrs.get("end_timestamp", getattr(instance, "end_timestamp", None))
        context = attrs.get("context", getattr(instance, "context", {}))
        if isinstance(context, str):
            import json

            try:
                context = json.loads(context)
                attrs["context"] = context
            except json.JSONDecodeError:
                raise serializers.ValidationError({"context": "Context must be valid JSON."})
        if start is None or prediction is None or end is None:
            raise serializers.ValidationError("All three timestamps are required.")
        try:
            start = float(start)
            prediction = float(prediction)
            end = float(end)
        except (TypeError, ValueError):
            raise serializers.ValidationError("Timestamps must be numbers.")
        if start < 0 or start >= prediction:
            raise serializers.ValidationError(
                {"prediction_timestamp": "Start must be before prediction and not negative."}
            )
        if end <= prediction:
            raise serializers.ValidationError(
                {"end_timestamp": "End must be after the prediction timestamp."}
            )
        if not instance and not attrs.get("video_asset"):
            raise serializers.ValidationError({"video_asset": "A video file is required."})
        if context is not None and not isinstance(context, dict):
            raise serializers.ValidationError({"context": "Context must be an object."})
        return attrs
