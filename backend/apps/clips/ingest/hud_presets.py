"""Measured VCT broadcast HUD coordinate presets (2022–2026).

Coordinates were calibrated directly against official 1280x720 VCT tournament
broadcasts (Champions 2022, Champions 2023, Masters Madrid 2024, Masters
Toronto 2025, Champions 2026). All boxes are normalized (x1, y1, x2, y2).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Tuple

Box = Tuple[float, float, float, float]


@dataclass(frozen=True)
class HudPreset:
    name: str
    # Full top-center scoreboard strip (contains "ROUND N", left/right scores, clock)
    scoreboard_strip: Box
    # Dedicated "ROUND N" top badge
    round_badge: Box
    # 5 left-side player cards (top to bottom) and 5 right-side player cards
    # Focused on the alive-indicator / HP-bar zone of each card.
    left_slots: Tuple[Box, ...]
    right_slots: Tuple[Box, ...]
    # Full card boxes (useful for secondary alive contrast)
    left_cards: Tuple[Box, ...]
    right_cards: Tuple[Box, ...]
    killfeed_box: Box
    banner_box: Box


def _make_slots(x1: float, x2: float, y_start: float, y_step: float, height: float) -> Tuple[Box, ...]:
    return tuple(
        (x1, y_start + i * y_step, x2, min(0.995, y_start + i * y_step + height))
        for i in range(5)
    )


# VCT 2025–2026 HUD (Toronto 2025, Champions 2025, London/Champions 2026)
# 5 cards start at y≈0.505 with step 0.098. Alive cards show bright HP/armor & vivid bar
# in x=0.005..0.172 (left) and x=0.828..0.995 (right).
PRESET_VCT_2025_2026 = HudPreset(
    name="vct_2025_2026",
    scoreboard_strip=(0.370, 0.000, 0.630, 0.075),
    round_badge=(0.465, 0.002, 0.535, 0.028),
    left_slots=_make_slots(0.125, 0.172, 0.512, 0.098, 0.080),
    right_slots=_make_slots(0.828, 0.875, 0.512, 0.098, 0.080),
    left_cards=_make_slots(0.006, 0.172, 0.505, 0.098, 0.088),
    right_cards=_make_slots(0.828, 0.994, 0.505, 0.098, 0.088),
    killfeed_box=(0.740, 0.070, 0.990, 0.290),
    banner_box=(0.300, 0.150, 0.700, 0.340),
)

# VCT 2022–2024 HUD (Champions 2022, Tokyo/Champions 2023, Madrid/Champions 2024)
# 5 cards sit at y=0.510..0.990 with step 0.098. Alive cards extend to x=0.172 (HP/weapon
# section); dead cards collapse to x≈0.122, leaving x=0.130..0.172 empty!
PRESET_VCT_2022_2024 = HudPreset(
    name="vct_2022_2024",
    scoreboard_strip=(0.320, 0.000, 0.680, 0.075),
    round_badge=(0.465, 0.000, 0.535, 0.026),
    left_slots=_make_slots(0.128, 0.172, 0.515, 0.098, 0.078),
    right_slots=_make_slots(0.828, 0.872, 0.515, 0.098, 0.078),
    left_cards=_make_slots(0.006, 0.172, 0.512, 0.098, 0.082),
    right_cards=_make_slots(0.828, 0.994, 0.512, 0.098, 0.082),
    killfeed_box=(0.740, 0.070, 0.990, 0.290),
    banner_box=(0.300, 0.150, 0.700, 0.340),
)

PRESETS: Dict[str, HudPreset] = {
    PRESET_VCT_2025_2026.name: PRESET_VCT_2025_2026,
    PRESET_VCT_2022_2024.name: PRESET_VCT_2022_2024,
}


def preset_for_year(year: int | None) -> HudPreset:
    if year is not None and year <= 2024:
        return PRESET_VCT_2022_2024
    return PRESET_VCT_2025_2026


def all_scoreboard_presets(year: int | None = None) -> List[HudPreset]:
    primary = preset_for_year(year)
    other = (
        PRESET_VCT_2025_2026
        if primary.name == PRESET_VCT_2022_2024.name
        else PRESET_VCT_2022_2024
    )
    return [primary, other]


def crop_box(frame, box: Box):
    """Crop a normalized (x1, y1, x2, y2) region from a numpy HxWxC frame."""
    h, w = frame.shape[:2]
    x1 = max(0, min(w - 1, int(round(box[0] * w))))
    y1 = max(0, min(h - 1, int(round(box[1] * h))))
    x2 = max(x1 + 1, min(w, int(round(box[2] * w))))
    y2 = max(y1 + 1, min(h, int(round(box[3] * h))))
    return frame[y1:y2, x1:x2]
