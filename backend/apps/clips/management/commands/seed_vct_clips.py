"""Import the VCT clutch / failed-clutch archive into the clip library.

Videos stay in the two folders next to the project (``Clutches`` and
``Failed_Clutches``); ``backend/media`` links to them so the dev server can
stream them without duplicating ~1 GB of footage.

Every imported clip gets a sensible default stop point. Admins can fine-tune
each one in the Control Room (Clips -> edit -> scrub the preview and press
"Set pause").
"""

import csv
import json
import os
import re
import subprocess
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand

from apps.clips.models import Clip
from apps.games.models import GameMode


SOURCE_ROOT = Path(settings.BASE_DIR).parent
CSV_NAME = "vct_masters_champions_failed_clutches.csv"
DURATION_CACHE = Path(settings.BASE_DIR) / "clip_durations.json"

FAILED_FOLDER = "Failed_Clutches"
CLUTCH_FOLDER = "Clutches"

CLUTCH_PATTERNS = (
    (r"^(\d+)\s*-\s*", ""),
    (r"\s*\[[^\]]*\]", ""),
    (r"\s*\(\d+\)\s*$", ""),
)


def _clean(value):
    return re.sub(r"\s+", " ", str(value or "")).strip()


def _normalize(value):
    return re.sub(r"[^a-z0-9]", "", str(value or "").lower())


def _probe_duration(path, cache):
    key = str(path)
    if key in cache:
        return cache[key]
    duration = None
    try:
        result = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=nw=1:nk=1",
                key,
            ],
            capture_output=True,
            text=True,
            timeout=60,
        )
        duration = float(result.stdout.strip())
    except (OSError, ValueError, subprocess.SubprocessError):
        duration = None
    cache[key] = duration
    return duration


def _parse_clock(value):
    match = re.match(r"^(\d+):(\d+)$", _clean(value))
    if not match:
        return None
    return int(match.group(1)) * 60 + int(match.group(2))


def _failed_lookup():
    path = SOURCE_ROOT / CSV_NAME
    lookup = {}
    if not path.exists():
        return lookup
    with path.open(encoding="utf-8-sig", errors="replace") as handle:
        for row in csv.DictReader(handle):
            try:
                key = (
                    _clean(row.get("map")).lower(),
                    int(row.get("round") or 0),
                    _clean(row.get("clutcher")).lower(),
                )
            except (TypeError, ValueError):
                continue
            lookup[key] = row
    return lookup


def _failed_context(filename, lookup):
    stem = Path(filename).stem
    parts = stem.split("_")
    map_name = round_no = clutcher = ""
    players = ""
    if len(parts) >= 6:
        map_name = parts[2]
        round_no = parts[3].lstrip("Rr")
        clutcher = parts[4]
        players = parts[5]
    row = None
    try:
        row = lookup.get((map_name.lower(), int(round_no), clutcher.lower()))
    except (TypeError, ValueError):
        row = None
    if row is None:
        try:
            row = next(
                value
                for (m, r, c), value in lookup.items()
                if m == map_name.lower() and r == int(round_no)
            )
        except (StopIteration, TypeError, ValueError):
            row = None

    context = {
        "map": _clean(row.get("map")).title() if row else map_name.title(),
        "players": players or (f"1v{row.get('opponents_left')}" if row else ""),
        "round": round_no,
    }
    if row:
        context.update(
            {
                "event": _clean(row.get("event")),
                "agent": _clean(row.get("agent")).title(),
                "score": _clean(row.get("map_score")).replace("\ufffd", "-"),
                "situation": _clean(row.get("clutch_performance")),
            }
        )
        title = f"{clutcher} {context['players']} · {context['event']}"
        if context["map"]:
            title = f"{title} {context['map']} R{round_no}"
    else:
        title = f"{clutcher} {players} · {map_name.title()} R{round_no}".strip(" ·")
    clutch_seconds = _parse_clock(row.get("clutch_started_at")) if row else None
    return _clean(title)[:120], context, clutch_seconds


def _clutch_context(filename):
    stem = Path(filename).stem
    title = stem
    for pattern, replacement in CLUTCH_PATTERNS:
        title = re.sub(pattern, replacement, title)
    title = _clean(title)
    players = ""
    match = re.search(r"1\s*v\s*(\d)", title, re.IGNORECASE)
    if match:
        players = f"1v{match.group(1)}"
    context = {"players": players} if players else {}
    map_match = re.search(r"\bat\s+([A-Z][a-z]+)\b", title)
    if map_match:
        context["map"] = map_match.group(1)
    return title[:120], context


def _difficulty(players):
    try:
        count = int(str(players).lower().split("v")[-1])
    except (TypeError, ValueError):
        return "medium"
    if count >= 4:
        return "insane"
    if count == 3:
        return "hard"
    if count == 2:
        return "medium"
    return "medium"


def _timestamps(duration, positive, clutch_seconds=None):
    if not duration or duration <= 1:
        duration = 20.0
    end = max(3.0, round(duration - 0.08, 2))
    # Failed-clutch footage often starts at the top of the round, so the CSV's
    # "time remaining when the clutch began" tells us roughly where to pause.
    # Positive clips have no such marker: half the clip is a solid default.
    fraction = 0.55
    if not positive and clutch_seconds is not None:
        fraction = (100 - clutch_seconds) / 100
    fraction = min(0.8, max(0.2, fraction))
    prediction = max(4.0, min(round(duration * fraction, 2), end - 3.0))
    return 0.0, prediction, end


def _poster_name(rel_name):
    stem = Path(rel_name).stem
    folder = Path(rel_name).parent.name[:2].lower()
    safe = re.sub(r"[^A-Za-z0-9]+", "-", stem).strip("-")[:70] or "clip"
    return f"posters/{folder}-{safe}.jpg"


def _make_poster(path, rel_name, at):
    name = _poster_name(rel_name)
    out = Path(settings.MEDIA_ROOT) / name
    if out.exists() and out.stat().st_size > 0:
        return name
    out.parent.mkdir(parents=True, exist_ok=True)
    try:
        result = subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-v",
                "error",
                "-ss",
                f"{max(0.0, at):.2f}",
                "-i",
                str(path),
                "-frames:v",
                "1",
                "-vf",
                "scale=640:-2",
                "-q:v",
                "4",
                str(out),
            ],
            capture_output=True,
            text=True,
            timeout=90,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    if result.returncode != 0 or not out.exists():
        return None
    return name


class Command(BaseCommand):
    help = "Seed the Clutch or Choke game mode, achievements, and VCT clip archive."

    def add_arguments(self, parser):
        parser.add_argument(
            "--refresh-timestamps",
            action="store_true",
            help="Recompute stop points for clips that already exist.",
        )
        parser.add_argument(
            "--posters",
            action="store_true",
            help="Generate a poster frame for every clip (requires ffmpeg).",
        )

    def handle(self, *args, **options):
        mode, _ = GameMode.objects.update_or_create(
            slug="clutch-or-choke",
            defaults={
                "title": "Clutch or Choke?",
                "short_title": "CLUTCH OR CHOKE",
                "description": (
                    "Watch a VCT round unfold, then call it before the decisive "
                    "moment: does the player close it out, or throw it away?"
                ),
                "question": "CLUTCH OR CHOKE?",
                "positive_label": "CLUTCH",
                "negative_label": "CHOKE",
                "positive_hint": "The player converts the round.",
                "negative_hint": "The player fails to close it out.",
                "difficulty": "hard",
                "mechanic": "binary",
                "accent": "#37f3a1",
                "is_active": True,
                "is_coming_soon": False,
                "sort_order": 1,
                "default_rounds": 5,
            },
        )

        cache = {}
        if DURATION_CACHE.exists():
            try:
                cache = json.loads(DURATION_CACHE.read_text(encoding="utf-8"))
            except (json.JSONDecodeError, OSError):
                cache = {}

        lookup = _failed_lookup()
        created = 0
        updated = 0
        skipped = 0
        missing = 0
        featured = 0

        jobs = []
        for folder, positive in ((CLUTCH_FOLDER, True), (FAILED_FOLDER, False)):
            directory = SOURCE_ROOT / folder
            if not directory.exists():
                self.stderr.write(f"Missing folder: {directory}")
                continue
            for path in sorted(directory.glob("*.mp4")):
                jobs.append((folder, positive, path))

        for folder, positive, path in jobs:
            rel_name = f"{folder}/{path.name}"
            duration = _probe_duration(path, cache)
            if duration is None:
                missing += 1
                self.stderr.write(f"Could not read duration: {rel_name}")
            if positive:
                title, context = _clutch_context(path.name)
                clutch_seconds = None
            else:
                title, context, clutch_seconds = _failed_context(path.name, lookup)
            start, prediction, end = _timestamps(duration, positive, clutch_seconds)
            poster_name = None
            if options["posters"]:
                poster_name = _make_poster(path, rel_name, max(0.0, prediction - 1.0))
            context = {key: value for key, value in context.items() if value not in ("", None)}

            clip = Clip.objects.filter(video_asset=rel_name).first()
            if clip:
                # Never overwrite existing clips by default. Only an explicit
                # --refresh-timestamps on an unprotected "seeded" clip is allowed.
                if (
                    options["refresh_timestamps"]
                    and clip.annotation_status == Clip.AnnotationStatus.SEEDED
                    and clip.deleted_at is None
                ):
                    clip.start_timestamp = start
                    clip.prediction_timestamp = prediction
                    clip.end_timestamp = end
                    clip.save(
                        update_fields=[
                            "start_timestamp",
                            "prediction_timestamp",
                            "end_timestamp",
                            "updated_at",
                        ]
                    )
                    updated += 1
                else:
                    skipped += 1
                continue

            Clip.objects.create(
                title=title,
                description="VCT archive · " + (context.get("event") or "Clutch or Choke"),
                game_mode=mode,
                video_asset=rel_name,
                start_timestamp=start,
                prediction_timestamp=prediction,
                end_timestamp=end,
                correct_answer=(
                    Clip.Outcome.POSITIVE if positive else Clip.Outcome.NEGATIVE
                ),
                difficulty=_difficulty(context.get("players")),
                context=context,
                is_published=True,
                is_featured=featured < 4,
                poster=poster_name or None,
            )
            featured += 1
            created += 1

        try:
            DURATION_CACHE.write_text(
                json.dumps(cache, indent=2, ensure_ascii=False), encoding="utf-8"
            )
        except OSError:
            pass

        self.stdout.write(
            self.style.SUCCESS(
                f"Clip archive ready: {created} created, {updated} updated, "
                f"{skipped} skipped (existing), "
                f"{Clip.objects.filter(deleted_at__isnull=True).count()} total."
            )
        )
        if missing:
            self.stdout.write(self.style.WARNING(f"{missing} video(s) could not be probed."))
