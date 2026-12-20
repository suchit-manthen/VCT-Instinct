"""Zero-token local HUD + Audio auto-trimmer for VCT broadcast rounds.

Scans a ~2-minute VCT round at 2 fps using OpenCV + numpy + ffmpeg PCM audio:
  1. Self-calibrates each of the 10 player HUD slots (5 left, 5 right) to track
     (left_alive, right_alive) across 2022–2026 VCT HUD eras.
  2. Finds the exact 1vN formation, enemy kills, clutcher death/win, and
     broadcast replay cuts.
  3. Detects sharp caster-scream audio spikes (> +7.5 dB over rolling baseline)
     so the pause point never lands right after an audio spoiler.
  4. Proposes (start, pause, end) with a confidence score; clear clips use
     strictly 0 AI tokens.
"""

from __future__ import annotations

import subprocess
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np

from .hud_presets import HudPreset, crop_box, preset_for_year
from .vod_locator import read_scoreboard_from_frame


@dataclass
class TrimProposal:
    start: float
    pause: float
    end: float
    confidence: float
    needs_tiebreaker: bool
    detected_enemy_count: Optional[int]
    t_clutch_form: Optional[float]
    t_round_end: Optional[float]
    audio_spoilers: List[float] = field(default_factory=list)
    events: List[Dict] = field(default_factory=list)
    reasoning: str = ""


def _median_smooth_bool(arr: np.ndarray, kernel: int = 3) -> np.ndarray:
    """1D median smoothing on boolean/0-1 arrays to suppress flashbang glitches."""
    if len(arr) < kernel:
        return arr.copy()
    half = kernel // 2
    out = arr.copy()
    for i in range(len(arr)):
        lo = max(0, i - half)
        hi = min(len(arr), i + half + 1)
        out[i] = 1 if np.sum(arr[lo:hi]) >= (hi - lo) / 2.0 else 0
    return out


def extract_audio_spoiler_zones(video_path: Path, *, spike_db: float = 7.5) -> List[float]:
    """Return timestamps (seconds) of sudden caster/crowd volume spikes."""
    sr = 8000
    cmd = [
        "ffmpeg",
        "-v",
        "error",
        "-i",
        str(video_path),
        "-ac",
        "1",
        "-ar",
        str(sr),
        "-f",
        "s16le",
        "-",
    ]
    try:
        raw = subprocess.check_output(cmd, timeout=60, stderr=subprocess.DEVNULL)
    except (OSError, subprocess.SubprocessError):
        return []
    if len(raw) < sr * 2:
        return []
    pcm = np.frombuffer(raw, dtype=np.int16).astype(np.float32)
    hop = sr // 4  # 0.25s buckets
    n = len(pcm) // hop
    if n < 8:
        return []
    blocks = pcm[: n * hop].reshape(n, hop)
    rms = np.sqrt(np.mean(blocks ** 2, axis=1) + 1.0)
    db = 20.0 * np.log10(rms)

    spoilers: List[float] = []
    win = 20  # 5-second rolling baseline
    for i in range(4, n):
        base = float(np.median(db[max(0, i - win) : i]))
        if db[i] - base >= spike_db and db[i] > 58.0:
            t = round(i * 0.25, 2)
            if not spoilers or t - spoilers[-1] >= 1.5:
                spoilers.append(t)
    return spoilers


def _slot_energy(card_bgr: np.ndarray, edge_bgr: np.ndarray) -> float:
    """Measure alive-card signature: vivid colored HP bar + bright crisp HUD text.

    In official VCT broadcasts (2022–2026), alive player cards show a vivid
    teal/red HP bar and bright white HP digits on the inner edge; the instant
    a player dies, the colored HP bar disappears and the card turns dark gray
    (or collapses horizontally in 2022–2024).
    """
    hsv_card = cv2.cvtColor(card_bgr, cv2.COLOR_BGR2HSV)
    # Vivid teal/red HP bar pixels (high saturation + high brightness)
    vivid_mask = (hsv_card[:, :, 1] > 95) & (hsv_card[:, :, 2] > 95)
    vivid_pct = float(np.mean(vivid_mask)) * 100.0

    # High-contrast bright white text (HP/armor digits) in the inner edge zone
    hsv_edge = cv2.cvtColor(edge_bgr, cv2.COLOR_BGR2HSV)
    bright_white = (hsv_edge[:, :, 2] > 195) & (hsv_edge[:, :, 1] < 65)
    bright_pct = float(np.mean(bright_white)) * 100.0

    return 2.2 * vivid_pct + 1.5 * bright_pct


def _scan_video_hud(
    video_path: Path,
    preset: HudPreset,
    *,
    fps: float = 2.0,
    target_round: Optional[int] = None,
    year: Optional[int] = None,
) -> Tuple[float, np.ndarray, np.ndarray, np.ndarray, np.ndarray, Optional[np.ndarray]]:
    """Single-pass 2fps scan: slot energies, scene cuts, and optional ROUND N mask."""
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f"OpenCV could not open video: {video_path}")
    src_fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    total_frames = cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0
    duration = total_frames / src_fps if total_frames > 0 else 0.0
    step = max(1, int(round(src_fps / fps)))

    times: List[float] = []
    left_energies: List[List[float]] = []
    right_energies: List[List[float]] = []
    cut_scores: List[float] = []
    matched_round_ts: List[float] = []
    first_next_round: Optional[float] = None
    last_ocr_t = -999.0
    prev_hist = None

    idx = 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        if idx % step == 0:
            t = idx / src_fps
            small = cv2.resize(frame, (640, 360), interpolation=cv2.INTER_AREA)
            times.append(t)
            left_energies.append([
                _slot_energy(crop_box(small, c), crop_box(small, s))
                for c, s in zip(preset.left_cards, preset.left_slots)
            ])
            right_energies.append([
                _slot_energy(crop_box(small, c), crop_box(small, s))
                for c, s in zip(preset.right_cards, preset.right_slots)
            ])

            if target_round is not None and (t - last_ocr_t) >= 6.0 and first_next_round is None:
                last_ocr_t = t
                sb = read_scoreboard_from_frame(frame, t, year=year)
                if sb is not None:
                    if sb.round_number == target_round:
                        matched_round_ts.append(t)
                    elif sb.round_number > target_round and matched_round_ts:
                        first_next_round = t

            hsv = cv2.cvtColor(small[40:320, 80:560], cv2.COLOR_BGR2HSV)
            hist = cv2.calcHist([hsv], [0, 1], None, [16, 16], [0, 180, 0, 256])
            cv2.normalize(hist, hist)
            if prev_hist is None:
                cut_scores.append(1.0)
            else:
                corr = float(cv2.compareHist(prev_hist, hist, cv2.HISTCMP_CORREL))
                cut_scores.append(corr)
            prev_hist = hist
        idx += 1

    cap.release()
    if duration <= 0 and times:
        duration = times[-1]

    times_arr = np.array(times, dtype=np.float32)
    round_mask = None
    if matched_round_ts and len(times_arr):
        lo_t = max(0.0, matched_round_ts[0] - 6.0)
        hi_t = matched_round_ts[-1] + 8.0
        if first_next_round is not None:
            hi_t = min(hi_t, first_next_round - 1.0)
        round_mask = (times_arr >= lo_t) & (times_arr <= hi_t)

    return (
        duration,
        times_arr,
        np.array(left_energies, dtype=np.float32),
        np.array(right_energies, dtype=np.float32),
        np.array(cut_scores, dtype=np.float32),
        round_mask,
    )


def _energies_to_alive_counts(energies: np.ndarray) -> np.ndarray:
    """Self-calibrate each of the 5 player slots and return alive count (0..5) per sample."""
    n_samples, n_slots = energies.shape
    alive_mat = np.zeros((n_samples, n_slots), dtype=np.int32)
    for s in range(n_slots):
        col = energies[:, s]
        # Top 15% highest samples represent this slot while the player is alive.
        alive_ref = float(np.percentile(col, 88))
        if alive_ref < 10.0:
            continue
        # Dead/collapsed player cards drop sharply below their alive baseline.
        thresh = max(6.0, alive_ref * 0.42)
        raw_alive = (col >= thresh).astype(np.int32)
        alive_mat[:, s] = _median_smooth_bool(raw_alive, kernel=3)
    return np.sum(alive_mat, axis=1)


def _find_best_1vn_window(
    times: np.ndarray,
    left_alive: np.ndarray,
    right_alive: np.ndarray,
    *,
    target_enemy_count: Optional[int] = None,
) -> Optional[Tuple[int, int, str, int]]:
    """Locate the strongest 1vN interval: returns (start_idx, end_idx, side, max_enemies)."""
    n = len(times)
    candidates: List[Tuple[float, int, int, str, int]] = []

    for side, mine, opp in (("left", left_alive, right_alive), ("right", right_alive, left_alive)):
        i = 0
        while i < n:
            if mine[i] == 1 and opp[i] >= 2:
                # Start of a 1vN situation! Walk forward while clutcher stays 1 alive
                # and enemies >= 1 (allow clutcher to bring 1v3 down to 1v1).
                j = i
                max_opp = int(opp[i])
                while j < n and mine[j] == 1 and opp[j] >= 1:
                    max_opp = max(max_opp, int(opp[j]))
                    j += 1
                span_sec = float(times[min(j, n - 1)] - times[i])
                if span_sec >= 2.5 and max_opp >= 2:
                    # Prefer intervals matching target_enemy_count, lasting 5..45s,
                    # and occurring after initial buy phase (>10% into file if long).
                    score = min(span_sec, 35.0)
                    if target_enemy_count and max_opp == target_enemy_count:
                        score += 25.0
                    elif target_enemy_count and abs(max_opp - target_enemy_count) == 1:
                        score += 10.0
                    # Bonus if the interval ends with a clean 0-alive resolution
                    if j < n and (mine[j] == 0 or opp[j] == 0):
                        score += 15.0
                    # Penalize very early glitches in first 3s of a long video
                    if times[-1] > 50.0 and times[i] < 4.0:
                        score -= 12.0
                    candidates.append((score, i, min(j, n - 1), side, max_opp))
                i = max(i + 1, j)
            else:
                i += 1

    if not candidates:
        return None
    best = max(candidates, key=lambda item: item[0])
    return best[1], best[2], best[3], best[4]


class ClockAnchorError(Exception):
    """Raised when the clip's in-game round clock cannot be locked reliably."""


def anchor_round_zero(
    video_path: Path,
    *,
    target_round: int,
    year: int | None = None,
    step_sec: float = 3.0,
) -> Tuple[float, float, Optional[float], int]:
    """Lock ``source.mp4`` to Valorant's 1:40 (100s) live countdown clock.

    Returns ``(t_round_zero, duration, first_next_round_t, support_count)`` where
    ``t_round_zero`` is the exact video second corresponding to round elapsed = 0s
    (clock = 1:40). Strictly excludes buy phase (clock <= 0:45 before live round).
    """
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise ClockAnchorError(f"OpenCV could not open {video_path}")
    src_fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    total_frames = cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0
    duration = total_frames / src_fps if total_frames > 0 else 0.0
    frame_step = max(1, int(round(src_fps * step_sec)))

    live_t0s: List[float] = []
    late_t0s: List[Tuple[float, float]] = []  # (t_video, t0) for clock <= 45
    first_live_t: Optional[float] = None
    first_next_round_t: Optional[float] = None

    idx = 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        if idx % frame_step == 0:
            t = idx / src_fps
            sb = read_scoreboard_from_frame(frame, t, year=year)
            if sb is not None:
                if sb.round_number > target_round and (first_live_t is not None or live_t0s):
                    if first_next_round_t is None:
                        first_next_round_t = t
                    break
                if sb.round_number == target_round and sb.clock_seconds is not None:
                    c = sb.clock_seconds
                    t0 = t - (100.0 - c)
                    # Clock 0:46..1:39 ONLY occurs during live gameplay (never buy phase!)
                    if 46 <= c <= 99:
                        live_t0s.append(t0)
                        if first_live_t is None:
                            first_live_t = t
                    elif 5 <= c <= 45:
                        late_t0s.append((t, t0))
        idx += 1
    cap.release()

    # Include post-live-start readings (clock <= 45 after we've already seen live clock > 45)
    candidates = list(live_t0s)
    if first_live_t is not None:
        for tv, t0 in late_t0s:
            if tv > first_live_t:
                candidates.append(t0)
    elif late_t0s:
        # Fallback if video began mid-round (clock already < 45): take the latest tight cluster
        candidates = [t0 for _, t0 in late_t0s]

    if len(candidates) < 2:
        raise ClockAnchorError(
            f"Could not anchor live ROUND {target_round} clock (only {len(candidates)} live clock reads)."
        )

    best_cluster: List[float] = []
    for val in candidates:
        cl = [x for x in candidates if abs(x - val) <= 2.5]
        if len(cl) > len(best_cluster) or (
            len(cl) == len(best_cluster) and float(np.median(cl)) > (float(np.median(best_cluster)) if best_cluster else -9999)
        ):
            best_cluster = cl

    if len(best_cluster) < 2:
        raise ClockAnchorError(f"Inconsistent ROUND {target_round} clock readings: {candidates[:8]}")

    return round(float(np.median(best_cluster)), 2), duration, first_next_round_t, len(best_cluster)


def _verify_round_on_frames(
    video_path: Path,
    timestamps: List[float],
    *,
    target_round: int,
    year: int | None = None,
) -> Tuple[bool, List[Optional[int]]]:
    """Verify target_round is visible on-screen (and no wrong round / replay bleed)."""
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        return False, []
    seen: List[Optional[int]] = []
    for t in timestamps:
        cap.set(cv2.CAP_PROP_POS_MSEC, max(0.0, t) * 1000.0)
        ok, frame = cap.read()
        if not ok or frame is None:
            seen.append(None)
            continue
        sb = read_scoreboard_from_frame(frame, t, year=year)
        seen.append(sb.round_number if sb else None)
    cap.release()
    has_target = any(r == target_round for r in seen)
    has_wrong = any(r is not None and r != target_round for r in seen)
    return (has_target and not has_wrong), seen


def propose_trim_from_round_clock(
    video_path: str | Path,
    *,
    target_round: int,
    clutch_start_sec: float,
    end_sec: float,
    kill_secs: Optional[List[float]] = None,
    outcome: str = "negative",
    year: int | None = None,
    enemy_count: int | None = None,
) -> TrimProposal:
    """Compute exact (start, pause, end) anchored to Valorant's live 1:40 round clock.

    Uses 0 AI tokens and is immune to HUD brightness noise and broadcast replays.
    """
    path = Path(video_path)
    t0, duration, first_next_round_t, support = anchor_round_zero(
        path, target_round=target_round, year=year
    )

    t_cstart = t0 + float(clutch_start_sec)
    t_cend = t0 + float(end_sec)
    if t_cstart < -3.0 or t_cend > duration - 0.5:
        raise ClockAnchorError(
            f"Target clutch ({t_cstart:.1f}s..{t_cend:.1f}s, t0={t0:.1f}s) falls outside "
            f"downloaded clip duration ({duration:.1f}s)."
        )

    t_kills = sorted(t0 + float(k) for k in (kill_secs or []) if float(k) >= float(clutch_start_sec))

    # End: ~3.6s after decisive death/final kill (captures round banner, strictly before replay)
    end_cap = duration - 0.15
    if first_next_round_t is not None:
        end_cap = min(end_cap, first_next_round_t - 1.5)
    end_t = min(end_cap, t_cend + 3.6)

    # Pause: right BEFORE the final decisive duel (strictly AFTER setup kills so
    # the player sees the clutcher get >= 1 kill before deciding CLUTCH vs CHOKE!)
    if outcome == "positive":
        cand_pause = (t_kills[-1] - 1.8) if t_kills else (t_cend - 3.5)
        # If there are earlier setup kills before the final kill, ensure pause is after them
        if len(t_kills) >= 2:
            prev_k = t_kills[-2]
            if prev_k < t_kills[-1] - 1.2:
                cand_pause = max(cand_pause, min(prev_k + 0.7, t_kills[-1] - 1.0))
    else:
        cand_pause = t_cend - 1.8
        # Pause cleanly after the clutcher's last setup kill, strictly before death
        if t_kills:
            last_k = t_kills[-1]
            if last_k < t_cend - 0.8:
                cand_pause = max(cand_pause, min(last_k + 0.7, t_cend - 1.1))

    # Ensure reveal is at least 4.0s (and <= 9.0s)
    pause_t = min(cand_pause, end_t - 4.0)
    if end_t - pause_t > 9.0:
        end_t = pause_t + 8.5

    # Start: ~3.5s before 1vN forms, clamped to [6.0s, 16.5s] setup so it's exciting & passes 5s guard
    start_t = max(0.0, t_cstart - 3.5)
    if pause_t - start_t < 6.0:
        start_t = max(0.0, pause_t - 6.5)
    elif pause_t - start_t > 16.5:
        start_t = max(0.0, pause_t - 15.0)

    # Strict action check: for failed clutches with setup kills, ensure at least 1
    # clutcher kill actually happens inside the visible [start_t, pause_t] window!
    if outcome == "negative" and t_kills:
        kills_in_setup = [tk for tk in t_kills if start_t + 0.3 <= tk <= pause_t - 0.3]
        if not kills_in_setup:
            # Pull start earlier (up to 20s setup) if the kill was just before start_t
            last_k = t_kills[-1]
            if last_k <= pause_t - 0.3 and (pause_t - max(0.0, last_k - 3.0)) <= 20.0:
                start_t = max(0.0, last_k - 3.0)
                kills_in_setup = [tk for tk in t_kills if start_t + 0.3 <= tk <= pause_t - 0.3]
        if not kills_in_setup:
            raise ClockAnchorError(
                f"No clutcher kill falls inside setup window [{start_t:.1f}s..{pause_t:.1f}s] "
                f"(kills at {[round(k, 1) for k in t_kills]})."
            )

    if not (0 <= start_t < pause_t < end_t) or (pause_t - start_t) < 5.0:
        raise ClockAnchorError(
            f"Could not form valid >=5s setup window ({start_t:.1f}->{pause_t:.1f}->{end_t:.1f}s)."
        )

    # Hard No-Replay Gate: verify ROUND N is actually visible at start and pause!
    ok_round, seen_rounds = _verify_round_on_frames(
        path, [start_t + 0.8, pause_t - 0.5], target_round=target_round, year=year
    )
    if not ok_round:
        raise ClockAnchorError(
            f"No-replay gate failed for ROUND {target_round}: saw {seen_rounds} at start/pause."
        )

    events = [
        {"t": round(t0, 2), "event": "round_clock_zero"},
        {"t": round(t_cstart, 2), "event": f"1v{enemy_count or '?'}_start"},
    ]
    for tk in t_kills:
        events.append({"t": round(tk, 2), "event": "clutcher_kill"})
    events.append({"t": round(t_cend, 2), "event": "clutch_end"})

    return TrimProposal(
        start=round(start_t, 2),
        pause=round(pause_t, 2),
        end=round(end_t, 2),
        confidence=0.95,
        needs_tiebreaker=False,
        detected_enemy_count=enemy_count,
        t_clutch_form=round(t_cstart, 2),
        t_round_end=round(t_cend, 2),
        audio_spoilers=[],
        events=events,
        reasoning=(
            f"Clock-anchored (t0={t0:.1f}s from {support} live reads, ROUND {target_round} verified): "
            f"1v{enemy_count or '?'} at {t_cstart:.1f}s -> end {t_cend:.1f}s."
        ),
    )


def propose_trim_timestamps(
    video_path: str | Path,
    *,
    year: int | None = None,
    enemy_count: int | None = None,
    outcome: str | None = None,
    target_round: int | None = None,
) -> TrimProposal:
    """Analyze a downloaded VCT round locally (0 AI tokens) and propose start/pause/end."""
    path = Path(video_path)
    preset = preset_for_year(year)
    duration, times, left_e, right_e, cut_scores, round_mask = _scan_video_hud(
        path, preset, fps=2.0, target_round=target_round, year=year
    )
    audio_spoilers = extract_audio_spoiler_zones(path)

    if duration <= 6.0 or len(times) < 6:
        mid = round(duration * 0.55, 2)
        return TrimProposal(
            start=0.0,
            pause=max(1.0, mid),
            end=round(max(2.0, duration - 0.1), 2),
            confidence=0.2,
            needs_tiebreaker=True,
            detected_enemy_count=None,
            t_clutch_form=None,
            t_round_end=None,
            audio_spoilers=audio_spoilers,
            reasoning="Video too short for HUD event tracking.",
        )

    left_alive = _energies_to_alive_counts(left_e)
    right_alive = _energies_to_alive_counts(right_e)

    if round_mask is not None and np.any(round_mask):
        masked_left = np.where(round_mask, left_alive, 0)
        masked_right = np.where(round_mask, right_alive, 0)
        found = _find_best_1vn_window(
            times, masked_left, masked_right, target_enemy_count=enemy_count
        )
    else:
        found = _find_best_1vn_window(
            times, left_alive, right_alive, target_enemy_count=enemy_count
        )

    if found is None:
        # Fallback: place window in the latter half where clutches typically resolve
        end_t = round(max(10.0, duration - 6.0), 2)
        start_t = round(max(0.0, end_t - 16.0), 2)
        pause_t = round(start_t + (end_t - start_t) * 0.58, 2)
        return TrimProposal(
            start=start_t,
            pause=pause_t,
            end=end_t,
            confidence=0.3,
            needs_tiebreaker=True,
            detected_enemy_count=None,
            t_clutch_form=None,
            t_round_end=None,
            audio_spoilers=audio_spoilers,
            reasoning="Could not isolate a clean 1vN alive-bar transition; needs tiebreaker/review.",
        )

    i_start, i_end, side, max_opp = found
    t_form = float(times[i_start])
    t_resolve = float(times[i_end])
    opp_arr = right_alive if side == "left" else left_alive

    # Track individual enemy kill timestamps inside the 1vN window
    events: List[Dict] = [
        {"t": round(t_form, 2), "event": f"1v{max_opp}_formed", "side": side}
    ]
    kill_times: List[float] = []
    prev_opp = int(opp_arr[i_start])
    for k in range(i_start + 1, i_end + 1):
        cur_opp = int(opp_arr[k])
        if cur_opp < prev_opp and cur_opp >= 1:
            kt = float(times[k])
            kill_times.append(kt)
            events.append({"t": round(kt, 2), "event": f"drop_to_1v{cur_opp}"})
        prev_opp = cur_opp
    events.append({"t": round(t_resolve, 2), "event": "clutch_resolved"})

    # Find first broadcast replay cut after resolution
    t_replay_cut = duration - 0.1
    for k in range(i_end + 2, min(len(times), i_end + 28)):
        if cut_scores[k] < 0.42:
            t_replay_cut = float(times[k]) - 0.35
            events.append({"t": round(float(times[k]), 2), "event": "replay_cut"})
            break

    # Rule-based Start: 4s before 1vN forms (gives immediate context, skips buy phase/rotations)
    start_t = max(0.0, t_form - 4.0)
    # Rule-based End: ~2.0s after resolution, strictly before any replay cut
    end_t = min(duration - 0.1, t_resolve + 2.2, t_replay_cut)
    if end_t <= t_resolve + 0.5:
        end_t = min(duration - 0.1, t_resolve + 2.0)

    # Rule-based Pause: right before the decisive duel/commit
    # Aim for setup in [6.5s, 14.0s] and reveal in [4.0s, 11.0s]
    if kill_times:
        # Pause ~1.2s before the final duel (after setup kills build tension)
        cand_pause = max(kill_times[-1] - 1.2, t_resolve - 5.5)
    else:
        # 0-kill clutch/choke: pause ~4.5s before resolution (right before the commit)
        cand_pause = t_resolve - 4.5

    # Clamp pause so setup >= 6.0s and reveal >= 4.0s where physically possible
    min_pause = start_t + 6.0
    max_pause = end_t - 4.0
    if max_pause <= min_pause:
        # Very fast clutch: pull start slightly earlier to guarantee >= 5.5s setup
        start_t = max(0.0, t_resolve - 10.5)
        min_pause = start_t + 5.5
        max_pause = max(min_pause + 0.5, end_t - 3.5)

    pause_t = max(min_pause, min(cand_pause, max_pause))

    # Keep setup from dragging too long (> 16s bores players)
    if pause_t - start_t > 16.0:
        start_t = max(0.0, pause_t - 13.0)

    # Keep reveal crisp (<= 13s)
    if end_t - pause_t > 13.5:
        end_t = min(end_t, pause_t + 12.0)

    # Anti-spoiler audio check: if a caster scream spike happens right at/just before pause,
    # nudge pause earlier by 0.75s so the scream doesn't spoil the guess.
    for sp in audio_spoilers:
        if pause_t - 1.2 <= sp <= pause_t + 0.35:
            nudged = sp - 0.5
            if nudged - start_t >= 5.5 and end_t - nudged >= 3.5:
                pause_t = nudged
                events.append({"t": round(sp, 2), "event": "audio_spoiler_avoided"})
            break

    setup_dur = pause_t - start_t
    reveal_dur = end_t - pause_t

    # Score confidence
    conf = 0.78
    reasons = [f"Detected 1v{max_opp} ({side}) at {t_form:.1f}s -> resolved {t_resolve:.1f}s."]
    if enemy_count and max_opp == enemy_count:
        conf += 0.10
        reasons.append(f"Matched expected 1v{enemy_count}.")
    elif enemy_count and abs(max_opp - enemy_count) >= 2:
        conf -= 0.20
        reasons.append(f"Expected 1v{enemy_count} but HUD showed 1v{max_opp}.")
    if setup_dur < 5.5 or reveal_dur < 3.5:
        conf -= 0.22
        reasons.append(f"Tight window (setup={setup_dur:.1f}s, reveal={reveal_dur:.1f}s).")
    if t_resolve - t_form > 40.0:
        conf -= 0.15
        reasons.append("Long 1vN span; pause timing may benefit from visual review.")
    conf = round(max(0.15, min(0.96, conf)), 2)

    return TrimProposal(
        start=round(start_t, 2),
        pause=round(pause_t, 2),
        end=round(end_t, 2),
        confidence=conf,
        needs_tiebreaker=(conf < 0.72),
        detected_enemy_count=max_opp,
        t_clutch_form=round(t_form, 2),
        t_round_end=round(t_resolve, 2),
        audio_spoilers=audio_spoilers,
        events=events,
        reasoning=" ".join(reasons),
    )
