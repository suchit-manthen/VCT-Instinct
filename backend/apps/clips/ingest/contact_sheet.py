"""Ultra-low-token 1-image contact-sheet VLM tiebreaker for tricky clips.

Only invoked when local HUD confidence < 0.72 AND explicitly enabled.
Packs 8 small numbered frames around the candidate pause window into a SINGLE
JPEG image (~500 tokens total) and asks the configured VLM one JSON question:
which frame is the most suspenseful spoiler-free pause moment?
"""

from __future__ import annotations

import base64
import json
import urllib.request
from pathlib import Path
from typing import List, Optional, Tuple

import cv2
import numpy as np
from django.conf import settings

from .hud_trimmer import TrimProposal


def build_pause_contact_sheet(
    video_path: Path,
    *,
    window_start: float,
    window_end: float,
    out_path: Path,
    num_frames: int = 8,
) -> Tuple[Path, List[float]]:
    """Extract ``num_frames`` evenly spaced tiles and stitch them into 1 numbered JPEG."""
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f"Could not open video for contact sheet: {video_path}")

    timestamps = [
        round(window_start + i * (window_end - window_start) / max(1, num_frames - 1), 2)
        for i in range(num_frames)
    ]
    tile_w, tile_h = 320, 180
    tiles = []
    for idx, t in enumerate(timestamps, start=1):
        cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000.0)
        ok, frame = cap.read()
        if not ok or frame is None:
            tile = np.zeros((tile_h, tile_w, 3), dtype=np.uint8)
        else:
            tile = cv2.resize(frame, (tile_w, tile_h), interpolation=cv2.INTER_AREA)
        # Stamp clear tile number + timestamp in top-left corner
        cv2.rectangle(tile, (4, 4), (118, 30), (0, 0, 0), -1)
        cv2.putText(
            tile,
            f"#{idx} {t:.1f}s",
            (10, 23),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.55,
            (55, 243, 161),
            2,
            cv2.LINE_AA,
        )
        tiles.append(tile)
    cap.release()

    cols = 4
    rows = (len(tiles) + cols - 1) // cols
    while len(tiles) < cols * rows:
        tiles.append(np.zeros((tile_h, tile_w, 3), dtype=np.uint8))

    grid_rows = [np.hstack(tiles[r * cols : (r + 1) * cols]) for r in range(rows)]
    grid = np.vstack(grid_rows)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out_path), grid, [cv2.IMWRITE_JPEG_QUALITY, 80])
    return out_path, timestamps


def refine_pause_with_vlm_sheet(
    video_path: Path,
    proposal: TrimProposal,
    *,
    sheet_path: Path,
) -> Optional[Tuple[float, str]]:
    """Call the configured OpenAI-compatible VLM once with a single 8-tile JPEG.

    Returns ``(refined_pause_seconds, reason)`` or ``None`` if VLM is unconfigured
    or fails. Strictly capped to 1 image request per clip.
    """
    api_key = getattr(settings, "VLM_API_KEY", "") or ""
    api_url = getattr(settings, "VLM_API_URL", "") or ""
    model = getattr(settings, "VLM_MODEL", "gpt-4o-mini") or "gpt-4o-mini"
    if not api_key or not api_url:
        return None

    win_lo = max(proposal.start + 5.0, proposal.pause - 3.5)
    win_hi = min(proposal.end - 3.5, proposal.pause + 3.5)
    if win_hi <= win_lo + 1.0:
        return None

    grid_path, timestamps = build_pause_contact_sheet(
        video_path, window_start=win_lo, window_end=win_hi, out_path=sheet_path, num_frames=8
    )
    b64 = base64.b64encode(grid_path.read_bytes()).decode("ascii")
    timeline = ", ".join(f"{e['t']}s:{e['event']}" for e in proposal.events[:6])

    prompt = (
        "This single grid shows 8 numbered frames (#1..#8) from a Valorant 1vN clutch clip. "
        f"Local events: [{timeline}]. "
        "Pick the ONE frame number right BEFORE the decisive duel/outcome where suspense "
        "peaks and neither the kill feed, HP bar, nor round banner spoils who wins. "
        'Reply ONLY with JSON: {"frame": <1-8>, "reason": "<short reason>"}'
    )
    body = json.dumps(
        {
            "model": model,
            "temperature": 0.1,
            "max_tokens": 80,
            "messages": [
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {
                            "type": "image_url",
                            "image_url": {"url": f"data:image/jpeg;base64,{b64}", "detail": "low"},
                        },
                    ],
                }
            ],
        }
    ).encode("utf-8")

    req = urllib.request.Request(
        api_url,
        data=body,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        text = payload["choices"][0]["message"]["content"]
        # Extract JSON block
        start_idx = text.find("{")
        end_idx = text.rfind("}")
        parsed = json.loads(text[start_idx : end_idx + 1])
        choice = int(parsed["frame"])
        if 1 <= choice <= len(timestamps):
            return timestamps[choice - 1], str(parsed.get("reason", ""))[:180]
    except Exception:  # noqa: BLE001
        return None
    return None
