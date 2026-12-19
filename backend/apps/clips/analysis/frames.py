"""Frame extraction and preparation for vision analysis.

Uses ``ffmpeg`` for grabbing frames and Pillow (already a dependency) to resize,
burn the exact timestamp into each frame (so the model can cite real seconds),
optionally crop HUD regions, and persist a manifest for admin inspection.
"""

from __future__ import annotations

import base64
import json
import os
import subprocess
from pathlib import Path

from django.conf import settings

from .base import AnalyzerError, AnalyzerUnavailable

try:  # Pillow ships in requirements; degrade gracefully if absent.
    from PIL import Image, ImageDraw, ImageFont
except Exception:  # pragma: no cover - only when Pillow is missing
    Image = ImageDraw = ImageFont = None


def clip_frames_dir(clip_id):
    root = (
        Path(settings.MEDIA_ROOT)
        / getattr(settings, "ANALYSIS_FRAME_ROOT", "analysis")
        / str(clip_id)
    )
    root.mkdir(parents=True, exist_ok=True)
    return root


def sample_evenly(start, end, count, min_interval=2.0):
    """Evenly spaced timestamps across ``[start, end]``."""
    start = float(start)
    end = float(end)
    count = max(1, int(count))
    span = max(0.0, end - start)
    if span <= 0 or count == 1:
        return [round(start, 3)]
    interval = max(float(min_interval), span / (count - 1))
    times = []
    t = start
    while t <= end + 1e-6 and len(times) < count:
        times.append(round(t, 3))
        t += interval
    if times and end - times[-1] > 0.05 and len(times) < count:
        times.append(round(end, 3))
    return times


def sample_interval(start, end, interval, max_frames):
    """Timestamps every ``interval`` seconds in ``[start, end]``, capped."""
    start = float(start)
    end = float(end)
    interval = max(0.1, float(interval))
    max_frames = max(1, int(max_frames))
    span = max(0.0, end - start)
    if span <= 0:
        return [round(start, 3)]
    if span / interval + 1 > max_frames:
        interval = span / (max_frames - 1) if max_frames > 1 else span
    times = []
    t = start
    while t <= end + 1e-6 and len(times) < max_frames:
        times.append(round(t, 3))
        t += interval
    if times and end - times[-1] > 0.05 and len(times) < max_frames:
        times.append(round(end, 3))
    return times


def dedupe_times(times, min_gap=0.35):
    """Drop timestamps closer than ``min_gap`` seconds to the previous kept one."""
    result = []
    for value in sorted({round(float(t), 3) for t in times}):
        if not result or value - result[-1] >= min_gap:
            result.append(value)
    return result


def build_contact_sheets(records, out_dir, *, prefix="sheet", cols=2, rows=2, cell_width=768):
    """Tile frames into 2x2 contact sheets to cut image count and read calls.

    Returns montage records (with a ``timestamps`` list per sheet). Falls back to
    the original records if Pillow is unavailable or compositing fails.
    """
    if Image is None or len(records) <= 1:
        return list(records)
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    per_sheet = max(1, int(cols) * int(rows))
    sheets = []
    try:
        for start in range(0, len(records), per_sheet):
            group = records[start : start + per_sheet]
            cells = []
            for record in group:
                image = Image.open(record["path"]).convert("RGB")
                height = max(1, int(image.height * cell_width / image.width))
                cells.append(image.resize((cell_width, height)))
            if not cells:
                continue
            cell_h = max(cell.height for cell in cells)
            sheet = Image.new(
                "RGB", (cols * cell_width, rows * cell_h), (0, 0, 0)
            )
            draw = ImageDraw.Draw(sheet)
            font = _font(cell_width)
            for index, (record, cell) in enumerate(zip(group, cells)):
                x = (index % cols) * cell_width
                y = (index // cols) * cell_h
                sheet.paste(cell, (x, y))
                label = f"t={record['timestamp']:.2f}s"
                bbox = draw.textbbox((0, 0), label, font=font)
                pad = 4
                draw.rectangle(
                    [
                        x + 4,
                        y + 4,
                        x + 4 + (bbox[2] - bbox[0]) + 2 * pad,
                        y + 4 + (bbox[3] - bbox[1]) + 2 * pad,
                    ],
                    fill=(0, 0, 0),
                )
                draw.text((x + 4 + pad, y + 4 + pad), label, fill=(45, 255, 163), font=font)
            filename = f"{prefix}-{start // per_sheet:02d}.jpg"
            out_path = out_dir / filename
            sheet.save(out_path, "JPEG", quality=85)
            sheets.append(
                {
                    "timestamp": group[0]["timestamp"],
                    "path": str(out_path),
                    "filename": filename,
                    "timestamps": [record["timestamp"] for record in group],
                    "kind": "montage",
                }
            )
    except Exception:  # noqa: BLE001 - montage is an optional optimization
        return list(records)
    return sheets or list(records)


def _font(width):
    size = max(14, width // 42)
    for name in ("arial.ttf", "DejaVuSans.ttf", "LiberationSans-Regular.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except (OSError, IOError):
            continue
    return ImageFont.load_default()


def _annotate(path, timestamp):
    if Image is None:
        return
    try:
        image = Image.open(path).convert("RGB")
        draw = ImageDraw.Draw(image)
        text = f"t={timestamp:.2f}s"
        font = _font(image.width)
        bbox = draw.textbbox((0, 0), text, font=font)
        pad = 6
        box = [8, 8, 8 + (bbox[2] - bbox[0]) + 2 * pad, 8 + (bbox[3] - bbox[1]) + 2 * pad]
        draw.rectangle(box, fill=(0, 0, 0))
        draw.text((8 + pad, 8 + pad), text, fill=(45, 255, 163), font=font)
        image.save(path, "JPEG", quality=90)
    except Exception:  # noqa: BLE001 - annotation is best effort
        pass


def extract_frame(path, at, out_path, *, width, quality, timeout):
    cmd = [
        "ffmpeg", "-hide_banner", "-nostats", "-y",
        "-ss", f"{max(0.0, at):.3f}", "-i", path,
        "-frames:v", "1", "-vf", f"scale={int(width)}:-2",
        "-q:v", str(int(quality)), str(out_path),
    ]
    try:
        subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    except (OSError, subprocess.SubprocessError) as exc:
        raise AnalyzerError(f"Frame extraction failed: {exc.__class__.__name__}") from None
    if not os.path.exists(out_path) or os.path.getsize(out_path) == 0:
        raise AnalyzerError("Frame extraction produced no image.")
    _annotate(out_path, at)


def extract_timeline(path, timestamps, out_dir, *, prefix, width, quality, timeout):
    """Extract labelled frames for a list of timestamps. Returns records."""
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    records = []
    failures = 0
    for index, at in enumerate(timestamps):
        filename = f"{prefix}-{index:03d}-{int(round(max(0.0, at) * 100)):05d}.jpg"
        out_path = out_dir / filename
        try:
            extract_frame(
                path, at, out_path, width=width, quality=quality, timeout=timeout
            )
        except AnalyzerError:
            failures += 1
            continue
        records.append(
            {"timestamp": round(float(at), 3), "path": str(out_path), "filename": filename}
        )
    if not records:
        raise AnalyzerError("Could not extract any frames from the clip.")
    return records


def make_hud_crops(record, out_dir, *, timeout):
    """Optional high-resolution HUD crops (kill feed + timer/score) for OCR."""
    if Image is None:
        return []
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    try:
        image = Image.open(record["path"]).convert("RGB")
    except Exception:  # noqa: BLE001
        return []
    w, h = image.size
    regions = {
        "killfeed": (int(w * 0.60), 0, w, int(h * 0.24)),
        "timer": (int(w * 0.33), 0, int(w * 0.67), int(h * 0.12)),
    }
    records = []
    for name, box in regions.items():
        try:
            crop = image.crop(box)
            crop = crop.resize((crop.width * 2, crop.height * 2))
            filename = f"{Path(record['filename']).stem}-{name}.jpg"
            out_path = out_dir / filename
            crop.save(out_path, "JPEG", quality=92)
        except Exception:  # noqa: BLE001
            continue
        records.append(
            {
                "timestamp": record["timestamp"],
                "path": str(out_path),
                "filename": filename,
                "kind": f"hud-{name}",
            }
        )
    return records


def encode_image(path):
    with open(path, "rb") as handle:
        return base64.b64encode(handle.read()).decode("ascii")


def write_manifest(out_dir, data):
    try:
        (Path(out_dir) / "manifest.json").write_text(
            json.dumps(data, indent=2), encoding="utf-8"
        )
    except OSError:
        pass


def estimate_frame_counts(duration, *, coarse_max, fine_max):
    """Rough frame budget for a clip, used by the cost estimator."""
    duration = max(1.0, float(duration))
    coarse = max(2, min(int(coarse_max), int(duration / 2) + 1))
    fine = max(2, min(int(fine_max), int(duration) + 1))
    return coarse, fine
