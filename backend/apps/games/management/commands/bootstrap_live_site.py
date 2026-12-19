"""Create the production game catalog without demo accounts or demo scores."""

from django.core.management.base import BaseCommand

from apps.achievements.models import Achievement
from apps.games.models import GameMode


MODE = {
    "title": "Clutch or Choke?",
    "short_title": "CLUTCH OR CHOKE",
    "description": "Read a real VALORANT Champions Tour setup. Call CLUTCH or CHOKE before the reveal.",
    "question": "WHAT HAPPENS NEXT?",
    "positive_label": "CLUTCH",
    "negative_label": "CHOKE",
    "positive_hint": "The play succeeds.",
    "negative_hint": "The play falls short.",
    "difficulty": "medium",
    "mechanic": "binary",
    "accent": "#2dffa3",
    "is_active": True,
    "is_coming_soon": False,
    "sort_order": 1,
    "default_rounds": 5,
}

ACHIEVEMENTS = [
    ("first-blood", "First Blood", "Lock your first correct prediction.", "crosshair", "correct_predictions", 1),
    ("triple-read", "Triple Read", "Build a three-prediction correct streak.", "flame", "best_streak", 3),
    ("on-fire", "On Fire", "Reach a five-prediction correct streak.", "zap", "best_streak", 5),
    ("flawless", "Flawless Run", "Go 5-for-5 in a single session.", "crown", "perfect_sessions", 1),
    ("veteran", "Veteran", "Complete five full sessions.", "medal", "games_played", 5),
    ("sharpshooter", "Sharpshooter", "Hold 80% accuracy across at least 20 predictions.", "target", "accuracy", 80),
    ("untouchable", "Untouchable", "Score 900 or higher in a session.", "shield", "best_score", 900),
    ("high-roller", "High Roller", "Earn 10,000 lifetime XP.", "gem", "total_xp", 10000),
    ("obsessed", "Terminally Online", "Complete 25 full sessions.", "radio", "games_played", 25),
]


class Command(BaseCommand):
    help = "Initialize the live game catalog and achievements without demo data."

    def handle(self, *args, **options):
        mode, created = GameMode.objects.get_or_create(slug="clutch-or-choke", defaults=MODE)
        for order, (code, name, description, icon, criteria_type, threshold) in enumerate(ACHIEVEMENTS, 1):
            Achievement.objects.get_or_create(
                code=code,
                defaults={
                    "name": name,
                    "description": description,
                    "icon": icon,
                    "criteria_type": criteria_type,
                    "threshold": threshold,
                    "sort_order": order,
                },
            )
        self.stdout.write(self.style.SUCCESS(
            f"Live catalog ready: {mode.title} ({'created' if created else 'already existed'}); "
            f"{Achievement.objects.count()} achievements. No demo players or scores were created."
        ))
