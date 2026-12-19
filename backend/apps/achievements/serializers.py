from rest_framework import serializers

from apps.achievements.models import Achievement, UserAchievement


class AchievementSerializer(serializers.ModelSerializer):
    unlocked = serializers.SerializerMethodField()
    unlocked_at = serializers.SerializerMethodField()

    class Meta:
        model = Achievement
        fields = [
            "code",
            "name",
            "description",
            "icon",
            "unlocked",
            "unlocked_at",
        ]

    def _unlocked_map(self):
        return self.context.get("unlocked_map", {})

    def get_unlocked(self, obj):
        return obj.code in self._unlocked_map()

    def get_unlocked_at(self, obj):
        return self._unlocked_map().get(obj.code)


class UserAchievementSerializer(serializers.ModelSerializer):
    code = serializers.CharField(source="achievement.code")
    name = serializers.CharField(source="achievement.name")
    description = serializers.CharField(source="achievement.description")
    icon = serializers.CharField(source="achievement.icon")

    class Meta:
        model = UserAchievement
        fields = ["code", "name", "description", "icon", "unlocked_at"]
