"""Generate opaque, split playback assets (setup.mp4, reveal.mp4, poster.jpg).

Source files (such as archive MP4s in Clutches/ and Failed_Clutches/) are
strictly read-only inputs. Derived assets are written exclusively under
``clips/<clip.id>/`` with outcome-free paths so pre-lock gameplay never leaks
the answer through URLs, filenames, or seekable video bytes.
"""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

from django.conf import settings
from django.utils import timezone

from apps.clips.analysis.services import materialize_video_path
from apps.clips.models import Clip


class SplitAssetError(Exception):
    """Raised when a clip cannot be split into setup/reveal assets."""


def probe_duration(path: str | Path) -> float:
    try:
        res = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=nw=1:nk=1",
                str(path),
            ],
            capture_output=True,
            text=True,
            timeout=60,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        raise SplitAssetError(f"ffprobe failed: {exc}") from exc
    if res.returncode != 0:
        raise SplitAssetError(f"ffprobe error: {res.stderr.strip()}")
    try:
        duration = float(res.stdout.strip())
    except ValueError as exc:
        raise SplitAssetError("Could not parse video duration.") from exc
    if duration <= 0:
        raise SplitAssetError("Source video has zero duration.")
    return duration


def _has_audio_stream(path: str | Path) -> bool:
    try:
        res = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "a:0",
                "-show_entries",
                "stream=codec_type",
                "-of",
                "default=nw=1:nk=1",
                str(path),
            ],
            capture_output=True,
            text=True,
            timeout=30,
        )
        return res.returncode == 0 and "audio" in res.stdout
    except (OSError, subprocess.SubprocessError):
        return False


def _encode_segment(
    src_path: str | Path,
    dest_path: Path,
    *,
    start: float,
    duration: float,
    has_audio: bool,
    audio_fade_out: float = 0.0,
    audio_offset_ms: int = 0,
) -> None:
    if duration <= 0.05:
        raise SplitAssetError(f"Segment duration too short ({duration:.2f}s).")

    tmp_path = dest_path.with_suffix(".tmp.mp4")
    # Two-stage seek: fast input seek up to 3s before start, then frame-accurate
    # output seek so keyframes and audio stay tightly aligned without decoding
    # the entire source file from 0.
    pre_seek = max(0.0, start - 3.0)
    fine_seek = max(0.0, start - pre_seek)

    offset_sec = (audio_offset_ms or 0) / 1000.0
    if has_audio and abs(offset_sec) >= 0.005:
        # Separate video/audio inputs with audio shifted by -itsoffset
        # Positive offset_sec delays audio; negative advances audio.
        a_pre_seek = max(0.0, start - offset_sec - 3.0)
        a_fine_seek = max(0.0, (start - offset_sec) - a_pre_seek)
        cmd = [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-ss",
            f"{pre_seek:.3f}",
            "-i",
            str(src_path),
            "-ss",
            f"{a_pre_seek:.3f}",
            "-i",
            str(src_path),
            "-map",
            "0:v:0",
            "-map",
            "1:a:0?",
            "-vf",
            f"trim=start={fine_seek:.3f}:duration={duration:.3f},setpts=PTS-STARTPTS,scale=-2:'min(720,ih)',setsar=1",
            "-r",
            "30",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "22",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
        ]
        af_parts = [
            f"atrim=start={a_fine_seek:.3f}:duration={duration:.3f}",
            "asetpts=PTS-STARTPTS",
            "aresample=async=1:first_pts=0",
        ]
        if audio_fade_out > 0 and duration > audio_fade_out + 0.25:
            fade_start = max(0.0, duration - audio_fade_out)
            af_parts.append(f"afade=t=out:st={fade_start:.3f}:d={audio_fade_out:.3f}")
        cmd += [
            "-af",
            ",".join(af_parts),
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-ar",
            "48000",
        ]
    else:
        cmd = [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-ss",
            f"{pre_seek:.3f}",
            "-i",
            str(src_path),
            "-ss",
            f"{fine_seek:.3f}",
            "-t",
            f"{duration:.3f}",
            "-map",
            "0:v:0",
            "-vf",
            "scale=-2:'min(720,ih)',setsar=1",
            "-r",
            "30",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "22",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
        ]
        if has_audio:
            af_parts = ["aresample=async=1:first_pts=0"]
            if audio_fade_out > 0 and duration > audio_fade_out + 0.25:
                fade_start = max(0.0, duration - audio_fade_out)
                af_parts.append(f"afade=t=out:st={fade_start:.3f}:d={audio_fade_out:.3f}")
            cmd += [
                "-map",
                "0:a:0?",
                "-af",
                ",".join(af_parts),
                "-c:a",
                "aac",
                "-b:a",
                "128k",
                "-ar",
                "48000",
            ]
        else:
            cmd += ["-an"]

    cmd.append(str(tmp_path))
    try:
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
    except (OSError, subprocess.SubprocessError) as exc:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise SplitAssetError(f"ffmpeg failed: {exc}") from exc

    if res.returncode != 0 or not tmp_path.exists() or tmp_path.stat().st_size == 0:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise SplitAssetError(f"ffmpeg encode error: {res.stderr.strip()}")

    os.replace(tmp_path, dest_path)


def _extract_poster(setup_path: Path, dest_path: Path, setup_duration: float) -> None:
    tmp_path = dest_path.with_suffix(".tmp.jpg")
    at = min(1.0, max(0.1, setup_duration * 0.35))
    cmd = [
        "ffmpeg",
        "-y",
        "-v",
        "error",
        "-ss",
        f"{at:.2f}",
        "-i",
        str(setup_path),
        "-frames:v",
        "1",
        "-vf",
        "scale=640:-2",
        "-q:v",
        "4",
        str(tmp_path),
    ]
    try:
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
    except (OSError, subprocess.SubprocessError) as exc:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise SplitAssetError(f"Poster extraction failed: {exc}") from exc

    if res.returncode != 0 or not tmp_path.exists() or tmp_path.stat().st_size == 0:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise SplitAssetError(f"Poster ffmpeg error: {res.stderr.strip()}")

    os.replace(tmp_path, dest_path)


def build_split_assets_for_clip(
    clip: Clip,
    *,
    force: bool = False,
    setup_audio_fade: float = 0.35,
) -> dict:
    """Split ``clip.video_asset`` into opaque setup/reveal/poster files.

    Never modifies ``video_asset``, ``annotation_status``, or any clip timestamp.
    """
    clip_dir_rel = f"clips/{clip.id}"
    setup_rel = f"{clip_dir_rel}/setup.mp4"
    reveal_rel = f"{clip_dir_rel}/reveal.mp4"
    poster_rel = f"{clip_dir_rel}/poster.jpg"

    media_root = Path(settings.MEDIA_ROOT)
    clip_dir = media_root / "clips" / str(clip.id)
    setup_abs = clip_dir / "setup.mp4"
    reveal_abs = clip_dir / "reveal.mp4"
    poster_abs = clip_dir / "poster.jpg"

    if (
        not force
        and clip.setup_asset
        and clip.reveal_asset
        and str(clip.poster or "").startswith("clips/")
        and setup_abs.exists()
        and reveal_abs.exists()
        and poster_abs.exists()
    ):
        return {"status": "skipped", "clip_id": str(clip.id)}

    start = float(clip.start_timestamp)
    prediction = float(clip.prediction_timestamp)
    end = float(clip.end_timestamp)
    if not (0 <= start < prediction < end):
        raise SplitAssetError(
            f"Invalid timestamps ({start} -> {prediction} -> {end})."
        )

    src_path, temp_path = materialize_video_path(clip)
    try:
        if not Path(src_path).exists():
            raise SplitAssetError(f"Source media not found: {src_path}")
        duration = probe_duration(src_path)
        if start >= duration - 0.1 or prediction >= duration - 0.05:
            raise SplitAssetError(
                f"Timestamps ({start:.2f} -> {prediction:.2f} -> {end:.2f}s) "
                f"exceed source duration ({duration:.2f}s)."
            )
        effective_end = min(end, duration)
        setup_dur = prediction - start
        reveal_dur = effective_end - prediction
        if reveal_dur <= 0.1:
            raise SplitAssetError(
                f"Reveal duration too short ({reveal_dur:.2f}s) for source duration {duration:.2f}s."
            )

        has_audio = _has_audio_stream(src_path)
        audio_offset_ms = int(getattr(clip, "audio_offset_ms", 0) or 0)
        clip_dir.mkdir(parents=True, exist_ok=True)

        _encode_segment(
            src_path,
            setup_abs,
            start=start,
            duration=setup_dur,
            has_audio=has_audio,
            audio_fade_out=setup_audio_fade,
            audio_offset_ms=audio_offset_ms,
        )
        _encode_segment(
            src_path,
            reveal_abs,
            start=prediction,
            duration=reveal_dur,
            has_audio=has_audio,
            audio_fade_out=0.0,
            audio_offset_ms=audio_offset_ms,
        )
        _extract_poster(setup_abs, poster_abs, setup_dur)
    finally:
        if temp_path:
            try:
                os.unlink(temp_path)
            except OSError:
                pass

    Clip.objects.filter(pk=clip.pk).update(
        setup_asset=setup_rel,
        reveal_asset=reveal_rel,
        poster=poster_rel,
        asset_version=(clip.asset_version or 0) + 1,
        updated_at=timezone.now(),
    )
    return {
        "status": "built",
        "clip_id": str(clip.id),
        "setup_duration": round(setup_dur, 2),
        "reveal_duration": round(reveal_dur, 2),
    }
