"""Generate original, synthetic demo gameplay clips for CLUTCH OR CHOKE?

These are deliberately abstract motion-graphic stand-ins, not footage from a
real streamer. The production pipeline accepts real MP4 uploads through the
admin dashboard; this script exists so the prediction/timestamp experience can
be developed and verified without licensed media.
"""

from __future__ import annotations

import argparse
import json
import math
import random
import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

W, H = 960, 540
FPS = 12


def find_font(candidates, size):
    for candidate in candidates:
        try:
            return ImageFont.truetype(candidate, size)
        except OSError:
            continue
    return ImageFont.load_default()


FONT_DIRS = [
    Path("C:/Windows/Fonts"),
    Path("/usr/share/fonts/truetype/dejavu"),
    Path("/Library/Fonts"),
]


def pick_font(names, size):
    candidates = []
    for directory in FONT_DIRS:
        for name in names:
            candidates.append(str(directory / name))
    return find_font(candidates, size)


def fonts():
    return {
        "display": pick_font(["impact.ttf", "Arial Black.ttf", "DejaVuSans-Bold.ttf"], 94),
        "display_sm": pick_font(["impact.ttf", "Arial Black.ttf", "DejaVuSans-Bold.ttf"], 46),
        "heading": pick_font(["arialbd.ttf", "DejaVuSans-Bold.ttf"], 26),
        "heading_sm": pick_font(["arialbd.ttf", "DejaVuSans-Bold.ttf"], 18),
        "body": pick_font(["arial.ttf", "DejaVuSans.ttf"], 16),
        "small": pick_font(["arial.ttf", "DejaVuSans.ttf"], 13),
        "mono": pick_font(["consola.ttf", "DejaVuSansMono.ttf"], 15),
        "mono_sm": pick_font(["consola.ttf", "DejaVuSansMono.ttf"], 11),
    }


def hex_rgb(value):
    value = value.lstrip("#")
    return tuple(int(value[i : i + 2], 16) for i in (0, 2, 4))


def alpha(value, opacity):
    return (*hex_rgb(value), opacity)


def build_base(clip):
    rng = random.Random(clip["slug"])
    img = Image.new("RGB", (W, H), (5, 10, 12))
    draw = ImageDraw.Draw(img)
    top = (7, 14, 18)
    bottom = (11, 25, 28)
    for y in range(H):
        ratio = y / H
        color = tuple(int(top[i] * (1 - ratio) + bottom[i] * ratio) for i in range(3))
        draw.line((0, y, W, y), fill=color)

    for x in range(0, W, 36):
        draw.line((x, 0, x, H), fill=(24, 46, 50))
    for y in range(0, H, 36):
        draw.line((0, y, W, y), fill=(24, 46, 50))

    surfaces = [
        [(70, 110), (330, 78), (408, 250), (248, 320), (88, 268)],
        [(520, 90), (860, 130), (910, 330), (690, 380), (548, 270)],
        [(180, 370), (470, 342), (590, 490), (320, 512), (130, 452)],
        [(650, 330), (890, 380), (850, 500), (610, 472)],
    ]
    for index, polygon in enumerate(surfaces):
        fill = (14, 33, 37) if index % 2 == 0 else (17, 38, 42)
        draw.polygon(polygon, fill=fill, outline=(39, 72, 76))
        shrink = 12
        draw.polygon(polygon, outline=(24, 56, 61))

    for _ in range(48):
        x = rng.randint(40, W - 40)
        y = rng.randint(60, H - 40)
        draw.line((x, y, x + 18, y), fill=(35, 66, 68))
        draw.line((x + 18, y, x + 18, y + 8), fill=(35, 66, 68))

    for label, pos in [("A", (250, 195)), ("B", (705, 210)), ("MID", (480, 300))]:
        draw.ellipse(
            (pos[0] - 32, pos[1] - 32, pos[0] + 32, pos[1] + 32),
            outline=(55, 93, 94),
            width=2,
        )
        draw.text(
            pos, label, font=fonts()["heading"], fill=(50, 84, 86), anchor="mm"
        )

    accent = hex_rgb(clip["accent"])
    for x in range(0, W, 90):
        draw.line((x, H - 3, x + 42, H - 3), fill=accent)

    vignette = Image.new("L", (W, H), 0)
    vdraw = ImageDraw.Draw(vignette)
    for i in range(90):
        box = (i * 4, i * 2, W - i * 4, H - i * 2)
        vdraw.ellipse(box, fill=max(0, 180 - i * 2))
    dark = Image.new("RGB", (W, H), (0, 0, 0))
    img = Image.composite(img, dark, vignette)
    return img


def draw_panel(draw, xy, fill=(6, 10, 12, 214), outline=(42, 54, 58, 255), radius=2):
    draw.rounded_rectangle(xy, radius=radius, fill=fill, outline=outline, width=1)


def draw_frame(base, clip, t, fnt, frame_size):
    frame = base.copy()
    layer = Image.new("RGBA", frame_size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    accent = clip["accent"]
    outcome_start = clip["prediction"] + 0.85
    reveal = t >= outcome_start
    current_timer = max(0, 38 - t)
    agent_color = clip["agent_color"]

    shake = 0
    if reveal:
        strength = max(0, 1 - (t - outcome_start) / 5)
        shake = int(5 * strength * math.sin((t - outcome_start) * 55))
    offset = (shake, int(shake * 0.4))

    d.rectangle((0, 0, W, 70), fill=(4, 8, 10, 228))
    d.rectangle((0, 68, W, 70), fill=alpha(accent, 150))

    d.text((28, 16), "KRILLION", font=fnt["heading"], fill=(244, 246, 242, 255))
    d.text((28, 45), "RANKED // LIVE", font=fnt["mono_sm"], fill=(132, 150, 150, 255))
    d.rectangle((168, 17, 171, 52), fill=alpha(accent, 230))

    d.text((W / 2, 10), f"ROUND {clip['round']:02d}", font=fnt["mono"], fill=(164, 178, 178, 255), anchor="ma")
    d.text((W / 2, 31), clip["score"], font=fnt["heading"], fill=(248, 248, 242, 255), anchor="ma")

    timer_color = (255, 216, 77, 255) if current_timer < 15 else (224, 230, 226, 255)
    d.text((W - 30, 12), f"0:{int(current_timer):02d}", font=fnt["heading"], fill=timer_color, anchor="ra")
    d.text((W - 30, 44), clip["map"].upper(), font=fnt["mono_sm"], fill=(132, 150, 150, 255), anchor="ra")

    # Scene motion: player marker + crosshair + enemy pips.
    progress = min(1.0, max(0.0, (t - 1.0) / max(0.1, clip["prediction"] - 1.0)))
    px = 320 + progress * 250 + math.sin(t * 1.4) * 14
    py = 330 - progress * 70 + math.cos(t * 1.1) * 10
    d.ellipse((px - 11, py - 11, px + 11, py + 11), fill=alpha(accent, 210), outline=(255, 255, 255, 200), width=2)
    d.line((px - 20, py, px - 14, py), fill=alpha(accent, 220), width=2)
    d.line((px + 14, py, px + 20, py), fill=alpha(accent, 220), width=2)

    enemies = [
        (620, 245, 2.1),
        (700, 320, 3.4),
        (575, 360, 5.2),
    ][: int(clip["players"][-1]) if clip["players"][-1].isdigit() else 1]
    for ex, ey, appear in enemies:
        if t < appear:
            continue
        pulse = 0.5 + 0.5 * math.sin(t * 4 + ex)
        d.ellipse(
            (ex - 12, ey - 12, ex + 12, ey + 12),
            outline=(255, 69, 92, int(150 + 80 * pulse)),
            width=2,
        )
        d.ellipse((ex - 3, ey - 3, ex + 3, ey + 3), fill=(255, 69, 92, 230))

    cx = W / 2 + math.sin(t * 2.1) * 5
    cy = H / 2 + math.cos(t * 1.7) * 4
    d.line((cx - 16, cy, cx - 5, cy), fill=(230, 255, 248, 225), width=2)
    d.line((cx + 5, cy, cx + 16, cy), fill=(230, 255, 248, 225), width=2)
    d.line((cx, cy - 16, cx, cy - 5), fill=(230, 255, 248, 225), width=2)
    d.line((cx, cy + 5, cx, cy + 16), fill=(230, 255, 248, 225), width=2)

    # Kill feed: setup only, contextual tension, never the outcome.
    feed = [
        "ENEMY  >  TEAMMATE",
        "ENEMY  >  TEAMMATE",
        "SPIKE  PLANTED",
    ][: 2 if clip["players"] in {"1v2", "1v3", "1v5"} else 1]
    for index, line in enumerate(feed):
        d.text(
            (W - 30, 92 + index * 21),
            line,
            font=fnt["mono_sm"],
            fill=(210, 216, 212, 200),
            anchor="ra",
        )

    # Player vitals panel.
    draw_panel(d, (22, H - 92, 310, H - 22))
    d.ellipse((38, H - 78, 72, H - 44), fill=alpha(agent_color, 60), outline=alpha(agent_color, 230), width=2)
    d.text((55, H - 61), clip["agent"][0], font=fnt["heading_sm"], fill=(240, 244, 240, 255), anchor="mm")
    d.text((84, H - 78), clip["agent"].upper(), font=fnt["heading_sm"], fill=(240, 244, 240, 255))
    d.text((84, H - 54), clip["players"], font=fnt["mono"], fill=alpha(accent, 240))
    hp_color = (255, 69, 92, 230) if clip["players"] == "1v3" else alpha(accent, 230)
    d.rectangle((84, H - 35, 242, H - 29), fill=(52, 60, 60, 200))
    d.rectangle((84, H - 35, 168, H - 29), fill=hp_color)
    d.text((252, H - 38), "100", font=fnt["mono_sm"], fill=(168, 178, 174, 255))

    draw_panel(d, (W / 2 - 190, H - 82, W / 2 + 190, H - 34), fill=(4, 8, 10, 200))
    d.text(
        (W / 2, H - 58),
        clip["situation"],
        font=fnt["mono"],
        fill=(226, 232, 226, 240),
        anchor="mm",
    )

    # Timeline with the prediction pause marker.
    bar_y = H - 16
    d.rectangle((W / 2 - 220, bar_y, W / 2 + 220, bar_y + 3), fill=(60, 70, 72, 255))
    playhead = min(1.0, max(0.0, (t - clip["start"]) / max(0.1, clip["end"] - clip["start"])))
    d.rectangle((W / 2 - 220, bar_y, W / 2 - 220 + 440 * playhead, bar_y + 3), fill=alpha(accent, 230))
    marker_x = W / 2 - 220 + 440 * (
        (clip["prediction"] - clip["start"]) / max(0.1, clip["end"] - clip["start"])
    )
    d.rectangle((marker_x - 1, bar_y - 5, marker_x + 1, bar_y + 8), fill=(255, 216, 77, 255))

    d.text((28, H - 118), "SYNTHETIC DEMO FOOTAGE", font=fnt["mono_sm"], fill=(118, 134, 134, 170))
    d.text((W - 28, H - 118), "FAN PROJECT // NOT AFFILIATED", font=fnt["mono_sm"], fill=(118, 134, 134, 150), anchor="ra")

    # Tension border close to the prediction point.
    if clip["prediction"] - 1.2 <= t < clip["prediction"]:
        pulse = int(70 + 60 * abs(math.sin(t * 7)))
        d.rectangle((0, 0, W - 1, H - 1), outline=(255, 216, 77, pulse), width=3)

    if reveal:
        accent_rgb = hex_rgb(accent)
        flicker = 0.82 + 0.18 * math.sin((t - outcome_start) * 8)
        tint_alpha = int(34 * flicker)
        d.rectangle((0, 0, W, H), fill=(*accent_rgb, tint_alpha))
        d.rectangle((0, 0, W, H), outline=(*accent_rgb, 160), width=4)

        label = "CLUTCH." if clip["outcome"] == "positive" else "CHOKE."
        sub = "ROUND WON" if clip["outcome"] == "positive" else "ROUND LOST"
        note = (
            "AGAINST THE ODDS" if clip["outcome"] == "positive" else "THE READ WAS WRONG"
        )
        shadow = (0, 0, 0, 190)
        d.text((W / 2 + 5, 235 + 5), label, font=fnt["display"], fill=shadow, anchor="mm")
        d.text((W / 2, 235), label, font=fnt["display"], fill=(*accent_rgb, 255), anchor="mm")
        d.rectangle((W / 2 - 185, 285, W / 2 + 185, 287), fill=(*accent_rgb, 180))
        d.text((W / 2, 320), sub, font=fnt["heading"], fill=(245, 247, 242, 255), anchor="mm")
        d.text((W / 2, 350), note, font=fnt["mono"], fill=(*accent_rgb, 230), anchor="mm")

        if clip["outcome"] == "positive":
            stat = f"{clip['players'][-1]} ELIMINATIONS  //  ROUND SECURED"
        else:
            stat = f"{clip['players'][-1]} LEFT  //  ROUND LOST"
        d.text((W / 2, 400), stat, font=fnt["mono_sm"], fill=(210, 220, 214, 215), anchor="mm")

        if t > outcome_start + 0.5:
            d.rectangle((W - 170, 92, W - 28, 124), fill=(*accent_rgb, 32), outline=(*accent_rgb, 210))
            d.text((W - 99, 107), "OUTCOME", font=fnt["mono_sm"], fill=(*accent_rgb, 255), anchor="mm")

    # Fade in and out.
    if t < 0.5:
        d.rectangle((0, 0, W, H), fill=(0, 0, 0, int(255 * (1 - t / 0.5))))
    fade_start = clip["end"] - 0.4
    if t > fade_start:
        d.rectangle((0, 0, W, H), fill=(0, 0, 0, int(210 * min(1, (t - fade_start) / 0.8))))

    if shake:
        shifted = frame.transform(
            frame.size, Image.AFFINE, (1, 0, -offset[0], 0, 1, -offset[1]), resample=Image.BILINEAR
        )
        frame = shifted

    # Very light scanlines add a broadcast texture without slowing rendering.
    for y in range(0, H, 4):
        d.line((0, y, W, y), fill=(0, 0, 0, 15))

    frame = Image.alpha_composite(frame.convert("RGBA"), layer).convert("RGB")
    return frame


def find_ffmpeg():
    return shutil.which("ffmpeg")


def encode_clip(clip, output_dir, force=False, skip_existing=True):
    video_path = output_dir / f"{clip['slug']}.mp4"
    poster_path = output_dir / f"{clip['slug']}.jpg"
    if video_path.exists() and video_path.stat().st_size > 1024 and skip_existing and not force:
        print(f"  = {clip['slug']} (exists)")
        return video_path, poster_path

    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        raise RuntimeError("ffmpeg is required to generate demo media.")

    fnt = fonts()
    base = build_base(clip)
    duration = float(clip["duration"])
    frame_count = int(duration * FPS)
    frames_dir = output_dir / f".frames-{clip['slug']}"
    if frames_dir.exists():
        shutil.rmtree(frames_dir)
    frames_dir.mkdir(parents=True)

    poster_saved = False
    for index in range(frame_count):
        t = index / FPS
        frame = draw_frame(base, clip, t, fnt, (W, H))
        frame.save(frames_dir / f"{index:05d}.png")
        if not poster_saved and t >= clip["start"] + 2.2:
            frame.save(poster_path, quality=90, optimize=True)
            poster_saved = True

    command = [
        ffmpeg,
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-framerate",
        str(FPS),
        "-i",
        str(frames_dir / "%05d.png"),
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "23",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        str(video_path),
    ]
    subprocess.run(command, check=True)
    shutil.rmtree(frames_dir, ignore_errors=True)
    size_mb = video_path.stat().st_size / (1024 * 1024)
    print(f"  + {clip['slug']} ({size_mb:.2f} MB)")
    return video_path, poster_path


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--media-root", default=str(Path(__file__).resolve().parents[1] / "media"))
    parser.add_argument("--only", help="Generate one clip by slug")
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    output_dir = Path(args.media_root) / "demo" / "clips"
    output_dir.mkdir(parents=True, exist_ok=True)
    data_path = Path(__file__).with_name("demo_clips.json")
    clips = json.loads(data_path.read_text(encoding="utf-8"))
    if args.only:
        clips = [clip for clip in clips if clip["slug"] == args.only]
    print(f"Generating {len(clips)} demo clips at {output_dir}")
    for clip in clips:
        encode_clip(clip, output_dir, force=args.force)
    print("Done.")


if __name__ == "__main__":
    main()
