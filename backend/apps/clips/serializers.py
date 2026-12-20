from rest_framework import serializers

from apps.clips.models import Clip, ClipSubmission
from apps.common.serializers import absolute_file_url
from apps.games.models import GameMode


class ClipPublicSerializer(serializers.ModelSerializer):
    """Completed-session/result clip payload (never used pre-lock)."""

    game_mode = serializers.SlugRelatedField(slug_field="slug", read_only=True)
    setup_url = serializers.SerializerMethodField()
    reveal_url = serializers.SerializerMethodField()
    poster_url = serializers.SerializerMethodField()
    setup_duration = serializers.SerializerMethodField()
    reveal_duration = serializers.SerializerMethodField()
    difficulty_label = serializers.CharField(source="get_difficulty_display", read_only=True)

    class Meta:
        model = Clip
        fields = [
            "id",
            "title",
            "description",
            "game_mode",
            "setup_url",
            "reveal_url",
            "poster_url",
            "setup_duration",
            "reveal_duration",
            "difficulty",
            "difficulty_label",
            "context",
            "is_featured",
            "created_at",
        ]

    def get_setup_url(self, obj):
        asset = obj.setup_asset if obj.setup_asset else obj.video_asset
        return absolute_file_url(self, asset)

    def get_reveal_url(self, obj):
        asset = obj.reveal_asset if obj.reveal_asset else obj.video_asset
        return absolute_file_url(self, asset)

    def get_poster_url(self, obj):
        return absolute_file_url(self, obj.poster)

    def get_setup_duration(self, obj):
        return round(float(obj.setup_seconds), 2)

    def get_reveal_duration(self, obj):
        return round(float(obj.reveal_seconds), 2)


class ClipRevealSerializer(serializers.ModelSerializer):
    """Post-lock reveal payload returned only after a prediction is locked."""

    reveal_url = serializers.SerializerMethodField()
    reveal_duration = serializers.SerializerMethodField()

    class Meta:
        model = Clip
        fields = ["reveal_url", "reveal_duration", "title", "description"]

    def get_reveal_url(self, obj):
        asset = obj.reveal_asset if obj.reveal_asset else obj.video_asset
        return absolute_file_url(self, asset)

    def get_reveal_duration(self, obj):
        return round(float(obj.reveal_seconds), 2)


class ClipGameplaySerializer(serializers.ModelSerializer):
    """Strict pre-lock clip payload used before a prediction is locked.

    Exposes only opaque setup_url, poster_url, setup_duration, and safe context.
    Never exposes video_url, reveal_url, timestamps, title, description, or outcome.
    """

    game_mode = serializers.SlugRelatedField(slug_field="slug", read_only=True)
    setup_url = serializers.SerializerMethodField()
    poster_url = serializers.SerializerMethodField()
    setup_duration = serializers.SerializerMethodField()
    difficulty_label = serializers.CharField(source="get_difficulty_display", read_only=True)
    context = serializers.SerializerMethodField()

    class Meta:
        model = Clip
        fields = [
            "id",
            "game_mode",
            "setup_url",
            "poster_url",
            "setup_duration",
            "difficulty",
            "difficulty_label",
            "context",
            "is_featured",
            "created_at",
        ]

    def get_setup_url(self, obj):
        asset = obj.setup_asset if obj.setup_asset else obj.video_asset
        return absolute_file_url(self, asset)

    def get_poster_url(self, obj):
        return absolute_file_url(self, obj.poster)

    def get_setup_duration(self, obj):
        return round(float(obj.setup_seconds), 2)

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
    setup_url = serializers.SerializerMethodField()
    reveal_url = serializers.SerializerMethodField()
    has_split_assets = serializers.SerializerMethodField()
    poster_url = serializers.SerializerMethodField()
    game_mode_title = serializers.CharField(source="game_mode.title", read_only=True)
    difficulty_label = serializers.CharField(source="get_difficulty_display", read_only=True)
    setup_seconds = serializers.FloatField(read_only=True)
    reveal_seconds = serializers.FloatField(read_only=True)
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
            "setup_url",
            "reveal_url",
            "has_split_assets",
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
            "setup_seconds",
            "reveal_seconds",
            "audio_offset_ms",
            "audio_desync_flagged",
            "analysis_confidence",
            "analysis_reasoning",
            "needs_review",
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

    def get_setup_url(self, obj):
        return absolute_file_url(self, obj.setup_asset)

    def get_reveal_url(self, obj):
        return absolute_file_url(self, obj.reveal_asset)

    def get_has_split_assets(self, obj):
        return bool(obj.setup_asset and obj.reveal_asset)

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
        is_publishing = attrs.get("is_published", getattr(instance, "is_published", False))
        was_published = bool(getattr(instance, "is_published", False)) if instance else False
        if is_publishing and not was_published and (prediction - start) < 5.0:
            raise serializers.ValidationError(
                {
                    "prediction_timestamp": (
                        "Setup duration must be at least 5.0 seconds before publishing."
                    )
                }
            )
        if not instance and not attrs.get("video_asset"):
            raise serializers.ValidationError({"video_asset": "A video file is required."})
        if context is not None and not isinstance(context, dict):
            raise serializers.ValidationError({"context": "Context must be an object."})
        return attrs


class ClipSubmissionCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = ClipSubmission
        fields = [
            "id",
            "event",
            "match_label",
            "map_name",
            "round_number",
            "player",
            "scenario",
            "outcome",
            "clip_url",
            "notes",
            "created_at",
        ]
        read_only_fields = ["id", "created_at"]

    def validate_clip_url(self, value):
        url = (value or "").strip()
        if not url:
            return ""
        lowered = url.lower()
        if not (lowered.startswith("https://") or lowered.startswith("http://")):
            raise serializers.ValidationError("Enter a valid http:// or https:// link.")
        return url


class ClipSubmissionAdminSerializer(serializers.ModelSerializer):
    submitted_by_username = serializers.CharField(
        source="submitted_by.username", read_only=True, default=None
    )

    class Meta:
        model = ClipSubmission
        fields = [
            "id",
            "submitted_by_username",
            "event",
            "match_label",
            "map_name",
            "round_number",
            "player",
            "scenario",
            "outcome",
            "clip_url",
            "notes",
            "status",
            "admin_notes",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "submitted_by_username", "created_at", "updated_at"]
