from apps.achievements.models import Achievement, UserAchievement


def _criterion_met(profile, achievement):
    value = 0
    if achievement.criteria_type == "correct_predictions":
        value = profile.correct_predictions
    elif achievement.criteria_type == "games_played":
        value = profile.games_played
    elif achievement.criteria_type == "perfect_sessions":
        value = profile.perfect_sessions
    elif achievement.criteria_type == "best_streak":
        value = profile.best_streak
    elif achievement.criteria_type == "best_score":
        value = profile.best_score
    elif achievement.criteria_type == "total_xp":
        value = profile.total_xp
    elif achievement.criteria_type == "accuracy":
        if profile.predictions_made < 20:
            return False
        value = profile.accuracy
    else:
        return False
    return value >= achievement.threshold


def evaluate_achievements(user):
    """Unlock any achievements earned by the user's completed-session stats."""
    if not user or not user.is_authenticated:
        return []
    profile = user.profile
    existing = set(
        UserAchievement.objects.filter(user=user).values_list("achievement__code", flat=True)
    )
    newly_unlocked = []
    for achievement in Achievement.objects.all():
        if achievement.code in existing:
            continue
        if _criterion_met(profile, achievement):
            unlocked, created = UserAchievement.objects.get_or_create(
                user=user, achievement=achievement
            )
            if created:
                newly_unlocked.append(unlocked)
    return newly_unlocked
