from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from apps.common.serializers import absolute_file_url
from apps.accounts.models import UserProfile, UserProgress


class UserProfilePublicSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="user.username", read_only=True)
    display_name = serializers.CharField(source="name", read_only=True)
    avatar_url = serializers.SerializerMethodField()
    joined_at = serializers.DateTimeField(source="created_at", read_only=True)
    accuracy = serializers.FloatField(read_only=True)

    class Meta:
        model = UserProfile
        fields = [
            "username",
            "display_name",
            "avatar_url",
            "bio",
            "total_xp",
            "games_played",
            "predictions_made",
            "correct_predictions",
            "accuracy",
            "best_score",
            "best_streak",
            "joined_at",
        ]

    def get_avatar_url(self, obj):
        return absolute_file_url(self, obj.avatar)


class MeSerializer(serializers.ModelSerializer):
    username = serializers.CharField(read_only=True)
    email = serializers.EmailField(read_only=True)
    is_staff = serializers.BooleanField(read_only=True)
    is_superuser = serializers.BooleanField(read_only=True)
    profile = UserProfilePublicSerializer(read_only=True)

    class Meta:
        model = User
        fields = ["id", "username", "email", "is_staff", "is_superuser", "profile"]


class RegisterSerializer(serializers.Serializer):
    username = serializers.RegexField(
        r"^[\w.@+-]{3,30}$",
        error_messages={
            "invalid": "Use 3–30 letters, numbers, or @/./+/-/_ characters."
        },
    )
    email = serializers.EmailField(required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    password_confirm = serializers.CharField(write_only=True, trim_whitespace=False)
    display_name = serializers.CharField(max_length=40, required=False, allow_blank=True)

    def validate_username(self, value):
        if User.objects.filter(username__iexact=value).exists():
            raise serializers.ValidationError("That username is already taken.")
        return value

    def validate(self, attrs):
        if attrs["password"] != attrs["password_confirm"]:
            raise serializers.ValidationError({"password_confirm": "Passwords do not match."})
        validate_password(attrs["password"])
        return attrs

    def create(self, validated_data):
        validated_data.pop("password_confirm")
        password = validated_data.pop("password")
        display_name = validated_data.pop("display_name", "")
        user = User.objects.create_user(password=password, **validated_data)
        user.profile.display_name = display_name
        user.profile.save(update_fields=["display_name"])
        return user


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)


class ProfileUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserProfile
        fields = ["display_name", "bio", "avatar"]

    def validate_avatar(self, value):
        if value and value.size > 4 * 1024 * 1024:
            raise serializers.ValidationError("Avatar must be smaller than 4 MB.")
        return value


class UserProgressSerializer(serializers.ModelSerializer):
    mode_slug = serializers.CharField(source="game_mode.slug", read_only=True)
    mode_title = serializers.CharField(source="game_mode.title", read_only=True)
    accuracy = serializers.FloatField(read_only=True)

    class Meta:
        model = UserProgress
        fields = [
            "mode_slug",
            "mode_title",
            "games_played",
            "predictions_made",
            "correct_predictions",
            "accuracy",
            "best_score",
            "best_streak",
            "total_xp",
        ]
