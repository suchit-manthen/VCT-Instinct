"""Operational full-dataset analysis runner.

Pre-flight (default): verify config, count eligible clips, project cost.
Run: python scripts/full_analysis_run.py --run

Sequential, resumable, budget-guarded. Never approves recommendations and never
changes original clip timestamps. Writes an incremental CSV + progress JSON.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import sys
import time
import traceback
from pathlib import Path

import django

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
django.setup()

from django.conf import settings  # noqa: E402

from apps.clips.analysis.services import analyze_clip  # noqa: E402
from apps.clips.models import Clip  # noqa: E402

BUDGET = 1.85
PER_CLIP_ALARM = 0.04  # unexpected if a single clip costs above this
EST_LOW = 0.013
EST_HIGH = 0.018
PROJECT_ROOT = Path(settings.BASE_DIR).parent
REPORT_DIR = Path(settings.BASE_DIR) / "reports"
CSV_PATH = REPORT_DIR / "full_analysis_report.csv"
PROGRESS_PATH = REPORT_DIR / "full_analysis_progress.json"

CSV_FIELDS = [
    "id", "title", "event", "map", "original_start", "original_prediction",
    "original_end", "recommended_start", "recommended_end", "clutch_start",
    "clutch_player", "opponent_count", "clutch_kills", "clutch_failed",
    "confidence", "analysis_status", "needs_review", "provider", "model",
    "input_tokens", "output_tokens", "cache_read_tokens", "cache_write_tokens",
    "duration_ms", "cost_usd", "error", "reasoning", "evidence",
]


def video_exists(clip):
    return (PROJECT_ROOT / clip.video_asset.name).is_file()


def already_analyzed(clip):
    if clip.recommended_start_timestamp is None or clip.recommended_end_timestamp is None:
        return False
    if clip.analysis_status == Clip.AnalysisStatus.COMPLETED:
        return True
    return (clip.analysis_provider or "").startswith("commandcode-cli")


def preflight():
    clips = list(Clip.objects.filter(deleted_at__isnull=True).order_by("created_at"))
    missing = [c for c in clips if not video_exists(c)]
    skipped = [c for c in clips if video_exists(c) and already_analyzed(c)]
    eligible = [
        c for c in clips if video_exists(c) and not already_analyzed(c)
    ]

    print("=== CONFIG ===")
    print("ANALYSIS_PROVIDER   =", settings.ANALYSIS_PROVIDER)
    print("CLI_MODEL           =", settings.COMMANDCODE_CLI_MODEL)
    print("CLI_MAX_TURNS       =", settings.COMMANDCODE_CLI_MAX_TURNS)
    print("CLI_EFFORT          =", settings.COMMANDCODE_CLI_EFFORT)
    print("CLI_COARSE_FRAMES   =", settings.COMMANDCODE_CLI_COARSE_FRAMES)
    print("CLI_FINE_FRAMES     =", settings.COMMANDCODE_CLI_FINE_FRAMES)
    print("CLI_SINGLE_PASS     =", settings.COMMANDCODE_CLI_SINGLE_PASS)
    print("CLI_MONTAGE         =", settings.COMMANDCODE_CLI_MONTAGE)
    print("CLI_NO_SKILLS       =", settings.COMMANDCODE_CLI_NO_SKILLS)
    print("CLI_SAFE_MODE       =", settings.COMMANDCODE_CLI_SAFE_MODE)
    print("input/output rates  =", settings.COMMANDCODE_CLI_INPUT_COST_PER_M, settings.COMMANDCODE_CLI_OUTPUT_COST_PER_M)
    print("cache read rate     =", settings.COMMANDCODE_CLI_CACHE_READ_COST_PER_M)

    print("\n=== COUNTS ===")
    print("total non-deleted clips =", len(clips))
    print("missing media (excluded) =", len(missing))
    print("already analyzed (skipped) =", len(skipped))
    for c in skipped:
        print("  SKIP", c.pk, c.analysis_status, (c.analysis_provider or ""), c.title[:60])
    print("eligible to analyze =", len(eligible))

    low = len(eligible) * EST_LOW
    high = len(eligible) * EST_HIGH
    print("\n=== PROJECTION ===")
    print(f"estimated cost range = ${low:.2f} - ${high:.2f}  (per clip ${EST_LOW}-${EST_HIGH})")
    print(f"budget = ${BUDGET:.2f}")
    ok = high <= BUDGET
    print("budget check:", "PASS" if ok else "FAIL")
    if not ok:
        print("STOP: projected upper bound exceeds budget.")

    report = {
        "config": {
            "provider": settings.ANALYSIS_PROVIDER,
            "model": settings.COMMANDCODE_CLI_MODEL,
            "max_turns": settings.COMMANDCODE_CLI_MAX_TURNS,
            "effort": settings.COMMANDCODE_CLI_EFFORT,
            "coarse_frames": settings.COMMANDCODE_CLI_COARSE_FRAMES,
            "fine_frames": settings.COMMANDCODE_CLI_FINE_FRAMES,
            "single_pass": settings.COMMANDCODE_CLI_SINGLE_PASS,
            "montage": settings.COMMANDCODE_CLI_MONTAGE,
            "no_skills": settings.COMMANDCODE_CLI_NO_SKILLS,
            "safe_mode": settings.COMMANDCODE_CLI_SAFE_MODE,
        },
        "total": len(clips),
        "missing": [str(c.pk) for c in missing],
        "skipped": [str(c.pk) for c in skipped],
        "eligible": [str(c.pk) for c in eligible],
        "eligible_count": len(eligible),
        "estimate_low": round(low, 2),
        "estimate_high": round(high, 2),
        "budget": BUDGET,
        "budget_ok": ok,
    }
    return report, eligible, ok


def _row(clip, result):
    details = clip.analysis_details or {}
    usage = details.get("usage") or {}
    ctx = clip.context or {}
    return {
        "id": str(clip.pk),
        "title": clip.title,
        "event": ctx.get("event", ""),
        "map": ctx.get("map", ""),
        "original_start": clip.start_timestamp,
        "original_prediction": clip.prediction_timestamp,
        "original_end": clip.end_timestamp,
        "recommended_start": clip.recommended_start_timestamp,
        "recommended_end": clip.recommended_end_timestamp,
        "clutch_start": clip.clutch_start_timestamp,
        "clutch_player": clip.clutch_player,
        "opponent_count": clip.opponent_count,
        "clutch_kills": clip.clutch_kills,
        "clutch_failed": clip.clutch_failed,
        "confidence": clip.analysis_confidence,
        "analysis_status": clip.analysis_status,
        "needs_review": clip.needs_review,
        "provider": clip.analysis_provider,
        "model": clip.analysis_model,
        "input_tokens": usage.get("input_tokens", 0),
        "output_tokens": usage.get("output_tokens", 0),
        "cache_read_tokens": usage.get("cache_read_tokens", 0),
        "cache_write_tokens": usage.get("cache_write_tokens", 0),
        "duration_ms": details.get("duration_ms", 0),
        "cost_usd": str(clip.analysis_cost_usd or 0),
        "error": clip.analysis_error or "",
        "reasoning": clip.analysis_reasoning or "",
        "evidence": " | ".join(str(x) for x in (clip.analysis_evidence or [])),
    }


def run(eligible):
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    write_header = not CSV_PATH.exists()
    out = CSV_PATH.open("a", newline="", encoding="utf-8")
    writer = csv.DictWriter(out, fieldnames=CSV_FIELDS)
    if write_header:
        writer.writeheader()
        out.flush()

    total = len(eligible)
    spent = 0.0
    done = 0
    stopped = None
    started = time.time()

    for index, clip in enumerate(eligible, 1):
        t0 = time.monotonic()
        result = {"status": "unknown"}
        try:
            result = analyze_clip(clip, provider="commandcode")
        except Exception as exc:  # noqa: BLE001
            print(f"[{index}/{total}] EXCEPTION {clip.pk}: {exc}")
            traceback.print_exc()
        try:
            clip.refresh_from_db()
        except Exception:
            pass

        # Force every stored recommendation into NEEDS_REVIEW; never approve.
        try:
            Clip.objects.filter(pk=clip.pk).update(
                analysis_status=Clip.AnalysisStatus.NEEDS_REVIEW,
                needs_review=True,
            )
            clip.refresh_from_db()
        except Exception:
            pass

        row = _row(clip, result)
        writer.writerow(row)
        out.flush()

        cost = float(clip.analysis_cost_usd or 0)
        spent += cost
        done += 1
        elapsed = round(time.monotonic() - t0, 1)
        usage = (clip.analysis_details or {}).get("usage") or {}
        print(
            f"[{index}/{total}] {clip.pk} status={clip.analysis_status} "
            f"cost=${cost:.4f} in={usage.get('input_tokens',0)} "
            f"cache={usage.get('cache_read_tokens',0)} out={usage.get('output_tokens',0)} "
            f"time={elapsed}s spent=${spent:.4f}"
        )

        avg = spent / done
        remaining = total - done
        projected = spent + avg * remaining
        progress = {
            "done": done,
            "total": total,
            "spent": round(spent, 4),
            "avg_per_clip": round(avg, 4),
            "projected_total": round(projected, 4),
            "budget": BUDGET,
            "last_clip": str(clip.pk),
            "last_status": clip.analysis_status,
            "last_cost": round(cost, 4),
            "elapsed_seconds": int(time.time() - started),
            "csv": str(CSV_PATH),
            "stopped": stopped,
        }
        PROGRESS_PATH.write_text(json.dumps(progress, indent=2), encoding="utf-8")

        if cost > PER_CLIP_ALARM:
            stopped = f"unexpected per-clip cost ${cost:.4f} > ${PER_CLIP_ALARM}"
        elif spent > BUDGET:
            stopped = f"spent ${spent:.4f} exceeds budget ${BUDGET}"
        elif projected > BUDGET and remaining > 0:
            stopped = f"projected total ${projected:.2f} exceeds budget ${BUDGET}"
        if stopped:
            print("STOP:", stopped)
            progress["stopped"] = stopped
            PROGRESS_PATH.write_text(json.dumps(progress, indent=2), encoding="utf-8")
            break

    out.close()
    print("\nDONE/STOPPED:", stopped or "completed all eligible clips")
    print("spent:", round(spent, 4), "done:", done, "/", total)
    print("csv:", CSV_PATH)
    return stopped


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--run", action="store_true")
    parser.add_argument("--limit", type=int, default=0)
    args = parser.parse_args()

    report, eligible, ok = preflight()
    if args.limit:
        eligible = eligible[: args.limit]
        print("\nLIMIT applied:", len(eligible))
    if not ok and args.run:
        print("Refusing to run: budget check failed.")
        return 2
    if not args.run:
        print("\nPre-flight only. Re-run with --run to execute.")
        return 0

    run(eligible)
    return 0


if __name__ == "__main__":
    sys.exit(main())
