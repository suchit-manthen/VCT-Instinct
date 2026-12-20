from rest_framework import serializers

from apps.achievements.serializers import UserAchievementSerializer
from apps.clips.models import Clip
from apps.clips.serializers import (
    ClipGameplaySerializer,
    ClipPublicSerializer,
    ClipRevealSerializer,
)
from apps.games.models import GameMode
from apps.games.serializers import GameModeSessionSerializer
from apps.sessions.models import Challenge, GameSession, SessionClip


class PredictionLockedSerializer(serializers.Serializer):
    selected_answer = serializers.CharField()
    is_correct = serializers.BooleanField()
    points_awarded = serializers.IntegerField()
    bonus_points = serializers.IntegerField()
    submitted_at = serializers.DateTimeField()


class SessionRoundSerializer(serializers.ModelSerializer):
    clip = ClipGameplaySerializer(read_only=True)
    prediction = serializers.SerializerMethodField()
    reveal = serializers.SerializerMethodField()

    class Meta:
        model = SessionClip
        fields = ["order", "clip", "prediction", "reveal"]

    def get_prediction(self, obj):
        prediction_map = self.context.get("prediction_map", {})
        prediction = prediction_map.get(obj.clip_id)
        if not prediction:
            return None
        return PredictionLockedSerializer(prediction).data

    def get_reveal(self, obj):
        prediction_map = self.context.get("prediction_map", {})
        if obj.clip_id not in prediction_map:
            return None
        return ClipRevealSerializer(obj.clip, context=self.context).data


class SessionDetailSerializer(serializers.ModelSerializer):
    mode = GameModeSessionSerializer(source="game_mode", read_only=True)
    rounds = SessionRoundSerializer(source="session_clips", many=True, read_only=True)
    challenge = serializers.SerializerMethodField()
    answered_count = serializers.IntegerField(read_only=True)
    current_round = serializers.SerializerMethodField()
    accuracy = serializers.FloatField(read_only=True)
    rating = serializers.CharField(read_only=True)
    is_guest = serializers.SerializerMethodField()
    scoring = serializers.SerializerMethodField()

    class Meta:
        model = GameSession
        fields = [
            "id",
            "mode",
            "challenge",
            "session_type",
            "status",
            "total_score",
            "total_rounds",
            "correct_predictions",
            "answered_count",
            "current_round",
            "current_streak",
            "best_streak",
            "highest_round_score",
            "perfect_bonus",
            "accuracy",
            "rating",
            "scoring",
            "started_at",
            "completed_at",
            "is_guest",
            "rounds",
        ]

    def get_challenge(self, obj):
        if not obj.challenge:
            return None
        return {
            "slug": obj.challenge.slug,
            "name": obj.challenge.name,
            "is_featured": obj.challenge.is_featured,
        }

    def get_current_round(self, obj):
        answered = obj.answered_count
        return min(answered + 1, obj.total_rounds)

    def get_is_guest(self, obj):
        return obj.user_id is None

    def get_scoring(self, obj):
        return obj.scoring()


class ResultRoundSerializer(serializers.ModelSerializer):
    clip = ClipPublicSerializer(read_only=True)
    prediction = serializers.SerializerMethodField()
    crowd_split = serializers.SerializerMethodField()

    class Meta:
        model = SessionClip
        fields = ["order", "clip", "prediction", "crowd_split"]

    def get_prediction(self, obj):
        prediction_map = self.context.get("prediction_map", {})
        prediction = prediction_map.get(obj.clip_id)
        if not prediction:
            return None
        return {
            "selected_answer": prediction.selected_answer,
            "correct_answer": obj.clip.correct_answer,
            "is_correct": prediction.is_correct,
            "points_awarded": prediction.points_awarded,
            "bonus_points": prediction.bonus_points,
            "submitted_at": prediction.submitted_at,
        }

    def get_crowd_split(self, obj):
        crowd_split_map = self.context.get("crowd_split_map", {})
        return crowd_split_map.get(obj.clip_id)


class SessionResultsSerializer(SessionDetailSerializer):
    rounds = ResultRoundSerializer(source="session_clips", many=True, read_only=True)
    score_breakdown = serializers.SerializerMethodField()
    achievements = serializers.SerializerMethodField()
    player = serializers.SerializerMethodField()

    class Meta(SessionDetailSerializer.Meta):
        fields = SessionDetailSerializer.Meta.fields + [
            "score_breakdown",
            "achievements",
            "player",
        ]

    def get_score_breakdown(self, obj):
        return {
            "base_points": obj.base_points_total,
            "streak_bonus": obj.streak_bonus_total,
            "perfect_bonus": obj.perfect_bonus,
            "total": obj.total_score,
        }

    def get_player(self, obj):
        if not obj.user:
            return {"username": None, "display_name": "Guest", "avatar_url": None}
        profile = getattr(obj.user, "profile", None)
        from apps.common.serializers import absolute_file_url

        return {
            "username": obj.user.username,
            "display_name": profile.name if profile else obj.user.username,
            "avatar_url": absolute_file_url(self, profile.avatar) if profile else None,
        }

    def get_achievements(self, obj):
        if not obj.user:
            return []
        unlocked = obj.user.achievements.select_related("achievement")[:8]
        return UserAchievementSerializer(unlocked, many=True).data


class SessionHistorySerializer(serializers.ModelSerializer):
    mode = GameModeSessionSerializer(source="game_mode", read_only=True)
    answered_count = serializers.IntegerField(read_only=True)
    accuracy = serializers.FloatField(read_only=True)
    rating = serializers.CharField(read_only=True)

    class Meta:
        model = GameSession
        fields = [
            "id",
            "mode",
            "status",
            "total_score",
            "total_rounds",
            "answered_count",
            "correct_predictions",
            "accuracy",
            "best_streak",
            "rating",
            "started_at",
            "completed_at",
        ]


class ChallengePublicSerializer(serializers.ModelSerializer):
    game_mode = serializers.SlugRelatedField(slug_field="slug", read_only=True)
    game_mode_title = serializers.CharField(source="game_mode.title", read_only=True)
    is_live = serializers.BooleanField(read_only=True)
    scoring = serializers.SerializerMethodField()

    class Meta:
        model = Challenge
        fields = [
            "id",
            "slug",
            "name",
            "description",
            "game_mode",
            "game_mode_title",
            "rounds",
            "is_featured",
            "is_live",
            "scoring",
            "starts_at",
            "ends_at",
            "created_at",
        ]

    def get_scoring(self, obj):
        scoring = obj.game_mode.resolved_scoring()
        if obj.scoring_config:
            for key, value in obj.scoring_config.items():
                if isinstance(value, dict) and isinstance(scoring.get(key), dict):
                    scoring[key] = {**scoring[key], **value}
                else:
                    scoring[key] = value
        return scoring


class ChallengeAdminSerializer(ChallengePublicSerializer):
    game_mode = serializers.SlugRelatedField(
        slug_field="slug", queryset=GameMode.objects.all()
    )
    clip_count = serializers.SerializerMethodField()
    clip_ids = serializers.ListField(
        child=serializers.UUIDField(), write_only=True, required=False
    )
    clips = serializers.SerializerMethodField()
    scoring_config = serializers.JSONField(required=False)

    class Meta(ChallengePublicSerializer.Meta):
        fields = ChallengePublicSerializer.Meta.fields + [
            "clip_count",
            "clips",
            "clip_ids",
            "scoring_config",
            "is_active",
        ]

    def get_clip_count(self, obj):
        return obj.clips.filter(is_published=True, deleted_at__isnull=True).count()

    def get_clips(self, obj):
        rows = obj.challenge_clips.select_related("clip").order_by("order")
        return [
            {
                "id": str(row.clip_id),
                "title": row.clip.title,
                "order": row.order,
                "difficulty": row.clip.difficulty,
                "duration": row.clip.end_timestamp - row.clip.start_timestamp,
            }
            for row in rows
        ]

    def validate(self, attrs):
        clip_ids = attrs.pop("clip_ids", None)
        instance = getattr(self, "instance", None)
        unique = None
        if clip_ids is not None:
            unique = list(dict.fromkeys(str(cid) for cid in clip_ids))
            from apps.clips.models import Clip

            found = Clip.objects.filter(
                id__in=unique, deleted_at__isnull=True
            ).count()
            if found != len(unique):
                raise serializers.ValidationError({"clip_ids": "One or more clips were not found."})
            attrs["_clip_ids"] = unique
        elif instance is None:
            raise serializers.ValidationError({"clip_ids": "Choose at least one clip."})
        rounds = attrs.get("rounds", getattr(instance, "rounds", 10))
        if unique is not None and len(unique) < rounds:
            raise serializers.ValidationError(
                {"rounds": f"This challenge has {len(unique)} clips but is configured for {rounds} rounds."}
            )
        scoring = attrs.get("scoring_config", getattr(instance, "scoring_config", {}))
        if isinstance(scoring, str):
            import json

            try:
                scoring = json.loads(scoring)
                attrs["scoring_config"] = scoring
            except json.JSONDecodeError:
                raise serializers.ValidationError({"scoring_config": "Scoring must be valid JSON."})
        if scoring and not isinstance(scoring, dict):
            raise serializers.ValidationError({"scoring_config": "Scoring must be an object."})
        return attrs


class StartSessionSerializer(serializers.Serializer):
    game_mode = serializers.SlugField()
    challenge = serializers.SlugField(required=False, allow_blank=True)

    def validate_game_mode(self, value):
        try:
            return GameMode.objects.get(slug=value, is_active=True)
        except GameMode.DoesNotExist:
            raise serializers.ValidationError("That game mode is unavailable right now.")

    def validate(self, attrs):
        mode = attrs["game_mode"]
        slug = attrs.get("challenge")
        challenge = None
        if slug:
            try:
                challenge = Challenge.objects.get(slug=slug, is_active=True, game_mode=mode)
            except Challenge.DoesNotExist:
                raise serializers.ValidationError({"challenge": "That challenge is unavailable."})
            if not challenge.is_live:
                raise serializers.ValidationError({"challenge": "That challenge is not live."})
        if mode.is_coming_soon:
            raise serializers.ValidationError(
                {"game_mode": "This mode is not playable yet. Clutch or Choke? is live now."}
            )
        if not Clip.objects.filter(
            game_mode=mode, is_published=True, deleted_at__isnull=True
        ).exists():
            raise serializers.ValidationError(
                {"game_mode": "No published clips are available for this mode yet."}
            )
        attrs["mode"] = mode
        attrs["challenge_obj"] = challenge
        return attrs


class PredictionSubmitSerializer(serializers.Serializer):
    clip_id = serializers.UUIDField()
    selected_answer = serializers.ChoiceField(choices=["positive", "negative"])
