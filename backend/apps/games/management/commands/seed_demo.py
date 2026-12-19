"""Seed the demo league: modes, clips, challenges, players, achievements."""

from __future__ import annotations

import json
import random
import subprocess
import sys
from datetime import timedelta
from pathlib import Path

from django.conf import settings
from django.contrib.auth.models import User
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone
from PIL import Image, ImageDraw, ImageFont

from apps.accounts.models import UserProgress
from apps.achievements.models import Achievement
from apps.clips.models import Clip
from apps.games.models import GameMode
from apps.predictions.services import submit_prediction
from apps.sessions.models import Challenge, ChallengeClip, GameSession
from apps.sessions.services import create_session

DEMO_PASSWORD = "DemoPass!2026"
ADMIN_PASSWORD = "ClutchAdmin!2026"

MODES = [
    {
        "slug": "clutch-or-choke",
        "title": "Clutch or Choke?",
        "short_title": "CLUTCH OR CHOKE",
        "description": (
            "One player left. The round hangs on a single read. Watch the setup, "
            "call CLUTCH or CHOKE, then live with the reveal."
        ),
        "question": "WHAT HAPPENS NEXT?",
        "positive_label": "CLUTCH",
        "negative_label": "CHOKE",
        "positive_hint": "She wins the round or completes the play.",
        "negative_hint": "She loses the round or falls short.",
        "difficulty": "medium",
        "accent": "#2dffa3",
        "is_active": True,
        "is_coming_soon": False,
        "sort_order": 1,
        "default_rounds": 5,
    },
    {
        "slug": "will-she-ace",
        "title": "Will She Ace?",
        "short_title": "WILL SHE ACE",
        "description": (
            "Five enemies. One round. Call the ace before the final duel and see "
            "if the spray transfer holds."
        ),
        "question": "WILL SHE ACE?",
        "positive_label": "ACE",
        "negative_label": "NO ACE",
        "positive_hint": "All five eliminated in one round.",
        "negative_hint": "At least one enemy survives.",
        "difficulty": "hard",
        "accent": "#ffd84d",
        "is_active": True,
        "is_coming_soon": True,
        "sort_order": 2,
        "default_rounds": 10,
    },
    {
        "slug": "will-she-hit-the-shot",
        "title": "Will She Hit the Shot?",
        "short_title": "HIT THE SHOT",
        "description": (
            "One bullet, one window, one read. Predict whether the shot lands "
            "before the smoke closes."
        ),
        "question": "DOES THE SHOT LAND?",
        "positive_label": "HIT",
        "negative_label": "MISS",
        "positive_hint": "The shot connects.",
        "negative_hint": "The shot misses or is blocked.",
        "difficulty": "easy",
        "accent": "#69d9ff",
        "is_active": True,
        "is_coming_soon": True,
        "sort_order": 3,
        "default_rounds": 10,
    },
    {
        "slug": "can-she-defuse",
        "title": "Can She Defuse?",
        "short_title": "CAN SHE DEFUSE",
        "description": (
            "The spike is down. The clock is shorter than the defuse. Call it "
            "before the last tap."
        ),
        "question": "CAN SHE DEFUSE?",
        "positive_label": "DEFUSE",
        "negative_label": "FAIL",
        "positive_hint": "The spike is defused in time.",
        "negative_hint": "The spike detonates or the attempt fails.",
        "difficulty": "hard",
        "accent": "#a78bfa",
        "is_active": True,
        "is_coming_soon": True,
        "sort_order": 4,
        "default_rounds": 10,
    },
    {
        "slug": "clutch-or-throw",
        "title": "Clutch or Throw?",
        "short_title": "CLUTCH OR THROW",
        "description": (
            "High-risk plays only. Did she create a highlight or hand the round "
            "to the other team?"
        ),
        "question": "CLUTCH OR THROW?",
        "positive_label": "PLAY",
        "negative_label": "THROW",
        "positive_hint": "The difficult play works.",
        "negative_hint": "A disastrous mistake decides it.",
        "difficulty": "insane",
        "accent": "#ff9f43",
        "is_active": True,
        "is_coming_soon": True,
        "sort_order": 5,
        "default_rounds": 10,
    },
]

# Only Clutch or Choke is part of the current product. The remaining mode
# definitions above stay as design references but are not seeded.
MODES = MODES[:1]

ACHIEVEMENTS = [    {
        "code": "first-blood",
        "name": "First Blood",
        "description": "Lock your first correct prediction.",
        "icon": "crosshair",
        "criteria_type": "correct_predictions",
        "threshold": 1,
        "sort_order": 1,
    },
    {
        "code": "triple-read",
        "name": "Triple Read",
        "description": "Build a three-prediction correct streak.",
        "icon": "flame",
        "criteria_type": "best_streak",
        "threshold": 3,
        "sort_order": 2,
    },
    {
        "code": "on-fire",
        "name": "On Fire",
        "description": "Reach a five-prediction correct streak.",
        "icon": "zap",
        "criteria_type": "best_streak",
        "threshold": 5,
        "sort_order": 3,
    },
    {
        "code": "flawless",
        "name": "Flawless Run",
        "description": "Go 5-for-5 in a single session.",
        "icon": "crown",
        "criteria_type": "perfect_sessions",
        "threshold": 1,
        "sort_order": 4,
    },
    {
        "code": "veteran",
        "name": "Veteran",
        "description": "Complete five full sessions.",
        "icon": "medal",
        "criteria_type": "games_played",
        "threshold": 5,
        "sort_order": 5,
    },
    {
        "code": "sharpshooter",
        "name": "Sharpshooter",
        "description": "Hold 80% accuracy across at least 20 predictions.",
        "icon": "target",
        "criteria_type": "accuracy",
        "threshold": 80,
        "sort_order": 6,
    },
    {
        "code": "untouchable",
        "name": "Untouchable",
        "description": "Score 900 or higher in a session.",
        "icon": "shield",
        "criteria_type": "best_score",
        "threshold": 900,
        "sort_order": 7,
    },
    {
        "code": "high-roller",
        "name": "High Roller",
        "description": "Earn 10,000 lifetime XP.",
        "icon": "gem",
        "criteria_type": "total_xp",
        "threshold": 10000,
        "sort_order": 8,
    },
    {
        "code": "obsessed",
        "name": "Terminally Online",
        "description": "Complete 25 full sessions.",
        "icon": "radio",
        "criteria_type": "games_played",
        "threshold": 25,
        "sort_order": 9,
    },
]

DEMO_USERS = [
    ("ghostpeek", "Ghostpeek", "Reads the spike, not the scoreboard.", "#2dffa3"),
    ("acehunter", "AceHunter", "Five bullets, five problems.", "#ffd84d"),
    ("neonmain", "NeonMain", "Goes fast. Regrets faster.", "#69d9ff"),
    ("spikechef", "SpikeChef", "Cooks retakes on a closed timer.", "#ff9f43"),
    ("onehp", "OneHP", "Lives on 1 HP and bad decisions.", "#ff455c"),
    ("whiffgod", "WhiffGod", "The crosshair is a suggestion.", "#a78bfa"),
    ("siteanchor", "SiteAnchor", "Holds the site, not the L.", "#7fe7ff"),
    ("clutchqueen", "ClutchQueen", "Built for the 1vX.", "#f472b6"),
]


def _avatar(username, initials, color, font_paths):
    path = Path(settings.MEDIA_ROOT) / "demo" / "avatars" / f"{username}.jpg"
    if path.exists():
        return f"demo/avatars/{username}.jpg"
    path.parent.mkdir(parents=True, exist_ok=True)
    size = 256
    image = Image.new("RGB", (size, size), (8, 12, 14))
    draw = ImageDraw.Draw(image)
    rgb = tuple(int(color.lstrip("#")[i : i + 2], 16) for i in (0, 2, 4))
    for y in range(size):
        ratio = y / size
        blend = tuple(int(8 * (1 - ratio) + rgb[i] * 0.32 * ratio) for i in range(3))
        draw.line((0, y, size, y), fill=blend)
    draw.ellipse((18, 18, size - 18, size - 18), outline=(*rgb, 255), width=4)
    font = None
    for candidate in font_paths:
        try:
            font = ImageFont.truetype(candidate, 96)
            break
        except OSError:
            continue
    if font is None:
        font = ImageFont.load_default()
    draw.text((size / 2, size / 2 + 2), initials, font=font, fill=(245, 247, 242), anchor="mm")
    image.save(path, quality=88)
    return f"demo/avatars/{username}.jpg"


class Command(BaseCommand):
    help = "Create demo game modes, clips, challenges, players, and leaderboard data."

    def add_arguments(self, parser):
        parser.add_argument("--skip-media", action="store_true")
        parser.add_argument("--reset-demo", action="store_true")

    @transaction.atomic
    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("Demo seed data is disabled outside development.")
        self.stdout.write(self.style.MIGRATE_HEADING("Seeding CLUTCH OR CHOKE?"))
        self._seed_media(skip=options["skip_media"])
        admin = self._seed_admin()
        modes = self._seed_modes()
        clips = self._seed_clips(modes["clutch-or-choke"])
        self._seed_achievements()
        challenge = self._seed_challenges(modes["clutch-or-choke"], clips)
        self._seed_players(challenge, reset=options["reset_demo"])
        self.stdout.write("")
        self.stdout.write(self.style.SUCCESS("Seed complete."))
        self.stdout.write(f"Admin: admin / {ADMIN_PASSWORD}")
        self.stdout.write(f"Demo players: ghostpeek (and 7 more) / {DEMO_PASSWORD}")
        self.stdout.write(f"Clips: {Clip.objects.count()} total, {Clip.objects.filter(is_published=True).count()} published")
        self.stdout.write(f"Completed sessions: {GameSession.objects.filter(status='completed').count()}")

    def _seed_media(self, skip=False):
        script = Path(settings.BASE_DIR) / "scripts" / "generate_demo_media.py"
        data = json.loads(
            (Path(settings.BASE_DIR) / "scripts" / "demo_clips.json").read_text(encoding="utf-8")
        )
        output = Path(settings.MEDIA_ROOT) / "demo" / "clips"
        missing = [
            clip["slug"]
            for clip in data
            if not (output / f"{clip['slug']}.mp4").exists()
            or not (output / f"{clip['slug']}.jpg").exists()
        ]
        if skip or not missing:
            self.stdout.write(f"  Demo media ready ({len(data) - len(missing)}/{len(data)} clips).")
            return
        self.stdout.write(f"  Generating {len(missing)} demo clips with ffmpeg...")
        subprocess.run(
            [sys.executable, str(script)],
            check=True,
            cwd=str(settings.BASE_DIR),
        )

    def _seed_modes(self):
        modes = {}
        for data in MODES:
            mode, created = GameMode.objects.update_or_create(
                slug=data["slug"], defaults=data
            )
            modes[data["slug"]] = mode
            self.stdout.write(f"  {'+' if created else '='} mode: {mode.title}")
        return modes

    def _seed_clips(self, mode):
        data_path = Path(settings.BASE_DIR) / "scripts" / "demo_clips.json"
        blueprints = json.loads(data_path.read_text(encoding="utf-8"))
        admin = User.objects.filter(is_superuser=True).first()
        clips = []
        for index, item in enumerate(blueprints):
            context = {
                "agent": item["agent"],
                "map": item["map"],
                "site": item["site"],
                "round": item["round"],
                "score": item["score"],
                "players": item["players"],
                "situation": item["situation"],
            }
            clip, created = Clip.objects.update_or_create(
                title=item["title"],
                defaults={
                    "description": item["description"],
                    "game_mode": mode,
                    "video_asset": f"demo/clips/{item['slug']}.mp4",
                    "poster": f"demo/clips/{item['slug']}.jpg",
                    "start_timestamp": item["start"],
                    "prediction_timestamp": item["prediction"],
                    "end_timestamp": item["end"],
                    "correct_answer": item["outcome"],
                    "difficulty": item["difficulty"],
                    "context": context,
                    "is_published": True,
                    "is_featured": index < 3,
                    "created_by": admin,
                },
            )
            clips.append(clip)
            self.stdout.write(f"  {'+' if created else '='} clip: {clip.title}")
        return clips

    def _seed_achievements(self):
        for data in ACHIEVEMENTS:
            achievement, created = Achievement.objects.update_or_create(
                code=data["code"], defaults=data
            )
            self.stdout.write(f"  {'+' if created else '='} achievement: {achievement.name}")

    def _seed_challenges(self, mode, clips):
        challenge, created = Challenge.objects.update_or_create(
            slug="daily-instinct-gauntlet",
            defaults={
                "name": "Daily Instinct Gauntlet",
                "description": (
                    "Five rounds of pure instinct. One featured playlist, refreshed by "
                    "the control room. No retries, no excuses."
                ),
                "game_mode": mode,
                "rounds": 5,
                "is_featured": True,
                "is_active": True,
                "starts_at": None,
                "ends_at": None,
                "scoring_config": {},
            },
        )
        ChallengeClip.objects.filter(challenge=challenge).delete()
        ChallengeClip.objects.bulk_create(
            [
                ChallengeClip(challenge=challenge, clip=clip, order=index + 1)
                for index, clip in enumerate(clips[:10])
            ]
        )
        self.stdout.write(f"  {'+' if created else '='} challenge: {challenge.name}")

        warmup, created = Challenge.objects.update_or_create(
            slug="warmup-five",
            defaults={
                "name": "Warm-Up Ladder",
                "description": "A five-round ladder to find your read before the gauntlet.",
                "game_mode": mode,
                "rounds": 5,
                "is_featured": False,
                "is_active": True,
                "starts_at": None,
                "ends_at": None,
                "scoring_config": {},
            },
        )
        ChallengeClip.objects.filter(challenge=warmup).delete()
        ChallengeClip.objects.bulk_create(
            [
                ChallengeClip(challenge=warmup, clip=clip, order=index + 1)
                for index, clip in enumerate(clips[:5])
            ]
        )
        self.stdout.write(f"  {'+' if created else '='} challenge: {warmup.name}")
        return challenge

    def _seed_admin(self):
        admin, created = User.objects.get_or_create(
            username="admin",
            defaults={"email": "admin@localhost", "is_staff": True, "is_superuser": True},
        )
        if created:
            admin.set_password(ADMIN_PASSWORD)
            admin.is_staff = True
            admin.is_superuser = True
            admin.save()
        admin.profile.display_name = "Control Room"
        admin.profile.bio = "League operator."
        admin.profile.save()
        self.stdout.write(f"  {'+' if created else '='} admin account")
        return admin

    def _seed_players(self, challenge, reset=False):
        font_paths = [
            "C:/Windows/Fonts/arialbd.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "/Library/Fonts/Arial Bold.ttf",
        ]
        for index, (username, display_name, bio, color) in enumerate(DEMO_USERS):
            user, created = User.objects.get_or_create(
                username=username, defaults={"email": f"{username}@example.invalid"}
            )
            if created:
                user.set_password(DEMO_PASSWORD)
                user.save()
            profile = user.profile
            profile.display_name = display_name
            profile.bio = bio
            avatar_name = _avatar(username, display_name[:2].upper(), color, font_paths)
            profile.avatar = avatar_name
            profile.save()
            self.stdout.write(f"  {'+' if created else '='} player: {display_name}")

            if reset:
                GameSession.objects.filter(user=user).delete()
                UserProgress.objects.filter(user=user).delete()
                profile.total_xp = 0
                profile.games_played = 0
                profile.predictions_made = 0
                profile.correct_predictions = 0
                profile.best_score = 0
                profile.best_streak = 0
                profile.perfect_sessions = 0
                profile.save()

            if GameSession.objects.filter(
                user=user, status=GameSession.Status.COMPLETED
            ).exists():
                continue
            self._simulate_sessions(user, challenge, seed_index=index)

    def _simulate_sessions(self, user, challenge, seed_index):
        now = timezone.now()
        day_zero = [5, 4, 3, 5, 2, 4, 3, 4][seed_index % 8]
        day_zero_second = [3, 4, 2, 3, 1, 4, 2, 3][seed_index % 8]
        plans = [
            (0, day_zero, 35 + seed_index * 3),
            (0, day_zero_second, 125 + seed_index * 4),
            (1, 4, 75),
            (2, 5, 130),
            (4, 3, 95),
            (6, 2, 160),
        ]
        for day_offset, correct_target, minutes_ago_today in plans:
            rng = random.Random(f"{user.username}-{day_offset}-{correct_target}")
            session, _ = create_session(
                mode=challenge.game_mode, challenge=challenge, user=user
            )
            rounds = list(session.session_clips.select_related("clip").order_by("order"))
            flags = [True] * correct_target + [False] * (len(rounds) - correct_target)
            rng.shuffle(flags)
            for session_clip, wants_correct in zip(rounds, flags):
                clip = session_clip.clip
                if wants_correct:
                    answer = clip.correct_answer
                else:
                    answer = (
                        "negative"
                        if clip.correct_answer == "positive"
                        else "positive"
                    )
                submit_prediction(
                    session_id=session.id,
                    clip_id=clip.id,
                    selected_answer=answer,
                    enforce_timing=False,
                )
            if day_offset == 0:
                completed_at = now - timedelta(minutes=minutes_ago_today)
            else:
                completed_at = (now - timedelta(days=day_offset)).replace(
                    hour=18 + (seed_index % 4),
                    minute=rng.randint(0, 55),
                    second=rng.randint(0, 59),
                )
            started_at = completed_at - timedelta(minutes=rng.randint(3, 7))
            GameSession.objects.filter(pk=session.pk).update(
                started_at=started_at,
                completed_at=completed_at,
                last_activity_at=completed_at,
            )
            # Backdate predictions so engagement analytics are historically consistent.
            session.predictions.update(submitted_at=completed_at - timedelta(seconds=20))
        self.stdout.write(f"    simulated {len(plans)} completed sessions")
