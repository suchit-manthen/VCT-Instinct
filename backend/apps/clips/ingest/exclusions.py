"""Exclusion & duplicate-round guard for clip ingestion.

Ensures we never re-download or re-ingest a VCT round that already exists in
the database or appears in any of the project's historical exclusion lists.
"""

from __future__ import annotations

import csv
import re
from pathlib import Path
from typing import Set, Tuple

from django.conf import settings

from apps.clips.models import Clip

EXCLUSION_CSVS = (
    "vct_masters_champions_failed_clutches.csv",
    "vct_masters_champions_top30.csv",
    "vct_clutch_candidates.csv",
)

EXCLUSION_TXTS = (
    "download_commands.txt",
    "yt_dlp_failed_clutch_clips.txt",
)

RoundKey = Tuple[str, int, str]  # (map_lower, round_number, clutcher_lower)


def _norm(val: str | None) -> str:
    return re.sub(r"[^a-z0-9]", "", str(val or "").lower())


def load_exclusion_keys(source_root: Path | None = None) -> Set[RoundKey]:
    """Return normalized (map, round, clutcher) keys from CSVs and DB."""
    root = source_root or Path(settings.BASE_DIR).parent
    keys: Set[RoundKey] = set()

    for csv_name in EXCLUSION_CSVS:
        path = root / csv_name
        if not path.exists():
            continue
        with path.open(encoding="utf-8-sig", errors="replace") as fh:
            for row in csv.DictReader(fh):
                m = _norm(row.get("map"))
                c = _norm(row.get("clutcher") or row.get("player"))
                try:
                    r = int(str(row.get("round") or "").lstrip("Rr") or 0)
                except ValueError:
                    r = 0
                if m and r > 0 and c:
                    keys.add((m, r, c))

    # Parse round filenames referenced inside download txt scripts
    fname_re = re.compile(r"_([A-Za-z]+)_R(\d+)_([A-Za-z0-9]+)_1v\d", re.IGNORECASE)
    for txt_name in EXCLUSION_TXTS:
        path = root / txt_name
        if not path.exists():
            continue
        text = path.read_text(encoding="utf-8", errors="replace")
        for m, r, c in fname_re.findall(text):
            keys.add((_norm(m), int(r), _norm(c)))

    # Existing DB clips (including archived ones so rejected rounds aren't re-added)
    for clip in Clip.objects.all().only("title", "context", "video_asset"):
        ctx = clip.context or {}
        m = _norm(ctx.get("map"))
        c = _norm(ctx.get("clutcher"))
        try:
            r = int(str(ctx.get("round") or "").lstrip("Rr") or 0)
        except ValueError:
            r = 0
        if m and r > 0 and c:
            keys.add((m, r, c))
        if clip.video_asset:
            for fm, fr, fc in fname_re.findall(str(clip.video_asset)):
                keys.add((_norm(fm), int(fr), _norm(fc)))

    return keys


def is_excluded_round(
    *,
    map_name: str,
    round_number: int,
    clutcher: str,
    exclusion_keys: Set[RoundKey] | None = None,
) -> bool:
    keys = exclusion_keys if exclusion_keys is not None else load_exclusion_keys()
    return (_norm(map_name), int(round_number), _norm(clutcher)) in keys
