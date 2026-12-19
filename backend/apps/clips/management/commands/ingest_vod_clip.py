"""Ingest one or more VCT VOD rounds into Draft clips (0-token locator + HUD trimmer).

Workflow per round:
  1. Check duplicate/exclusion lists (existing DB + CSV/txt exclusion lists).
  2. Locate exact [round_start, round_end] in YouTube VOD via Scoreboard Binary Search.
  3. Download synced padded round slice into MEDIA_ROOT/clips/<uuid>/source.mp4
     (verifies MP4 elst & start_time sync; never uses --force-keyframes-at-cuts on DASH).
  4. Run local HUD + audio auto-trimmer (0 AI tokens) to propose start/pause/end.
  5. Optionally run 1-grid-image VLM tiebreaker ONLY when --use-vlm-tiebreaker is
     enabled AND local confidence < 0.72.
  6. Split into opaque setup.mp4, reveal.mp4, and poster.jpg and save as an
     unpublished Draft (annotation_status='ai_suggested') for Studio review.
"""

from __future__ import annotations

import json
import uuid
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from apps.clips.ingest.contact_sheet import refine_pause_with_vlm_sheet
from apps.clips.ingest.downloader import download_synced_round
from apps.clips.ingest.exclusions import is_excluded_round, load_exclusion_keys
from apps.clips.ingest.hud_trimmer import (
    propose_trim_from_round_clock,
    propose_trim_timestamps,
)
from apps.clips.ingest.vod_locator import locate_round_in_vod
from apps.clips.media_split import build_split_assets_for_clip
from apps.clips.models import Clip
from apps.games.models import GameMode


def _difficulty_for_enemies(enemy_count: int | None) -> str:
    if not enemy_count:
        return GameMode.Difficulty.MEDIUM
    if enemy_count >= 4:
        return GameMode.Difficulty.INSANE
    if enemy_count == 3:
        return GameMode.Difficulty.HARD
    return GameMode.Difficulty.MEDIUM


class Command(BaseCommand):
    help = "Locate, download (sync-safe), auto-trim, and ingest VCT VOD rounds as Draft clips."

    def add_arguments(self, parser):
        parser.add_argument("--manifest", help="Path to a JSON file containing a list of round jobs.")
        parser.add_argument("--vod-url", help="YouTube VOD URL (for single-clip mode).")
        parser.add_argument("--round", dest="round_number", type=int, help="Target round number (1-indexed).")
        parser.add_argument("--score", dest="score_before", help="Score before round, e.g. '7-5'.")
        parser.add_argument("--map", dest="map_name", default="", help="Map name (e.g. Ascent, Lotus).")
        parser.add_argument("--clutcher", default="", help="Clutching player name.")
        parser.add_argument("--enemies", dest="enemy_count", type=int, help="Opponents alive (2..5).")
        parser.add_argument("--outcome", choices=["positive", "negative"], help="Clip outcome.")
        parser.add_argument("--event", default="", help="Tournament/event name.")
        parser.add_argument("--year", type=int, help="Tournament year (2022–2026).")
        parser.add_argument("--agent", default="", help="Agent played (optional).")
        parser.add_argument("--cookies-from-browser", default="", help="Optional browser for yt-dlp cookies.")
        parser.add_argument(
            "--use-vlm-tiebreaker",
            action="store_true",
            help="Use 1 single contact-sheet VLM call ONLY when local HUD confidence < 0.72.",
        )
        parser.add_argument(
            "--skip-exclusion-check",
            action="store_true",
            help="Allow ingesting a round even if it appears in historical CSVs.",
        )

    def handle(self, *args, **options):
        mode = GameMode.objects.filter(slug="clutch-or-choke").first()
        if not mode:
            raise CommandError("GameMode 'clutch-or-choke' does not exist.")

        jobs = []
        if options["manifest"]:
            mpath = Path(options["manifest"])
            if not mpath.exists():
                raise CommandError(f"Manifest not found: {mpath}")
            jobs = json.loads(mpath.read_text(encoding="utf-8"))
            if not isinstance(jobs, list):
                raise CommandError("Manifest JSON must be a list of round objects.")
        else:
            if not options["vod_url"] or not options["outcome"]:
                raise CommandError("Provide --manifest OR both --vod-url and --outcome.")
            jobs = [
                {
                    "vod_url": options["vod_url"],
                    "round": options["round_number"],
                    "score_before": options["score_before"],
                    "map": options["map_name"],
                    "clutcher": options["clutcher"],
                    "enemy_count": options["enemy_count"],
                    "outcome": options["outcome"],
                    "event": options["event"],
                    "year": options["year"],
                    "agent": options["agent"],
                }
            ]

        exclusion_keys = set() if options["skip_exclusion_check"] else load_exclusion_keys()
        cookies = options["cookies_from_browser"] or None
        use_vlm = bool(options["use_vlm_tiebreaker"])
        ingested = skipped = failed = 0

        for idx, job in enumerate(jobs, start=1):
            vod_url = job["vod_url"]
            map_name = str(job.get("map") or "").strip()
            clutcher = str(job.get("clutcher") or "").strip()
            round_no = job.get("round")
            score_before = job.get("score_before")
            enemy_count = job.get("enemy_count")
            outcome = job["outcome"]
            event = str(job.get("event") or "").strip()
            year = job.get("year")
            agent = str(job.get("agent") or "").strip()

            if (
                not options["skip_exclusion_check"]
                and map_name
                and round_no
                and clutcher
                and is_excluded_round(
                    map_name=map_name,
                    round_number=int(round_no),
                    clutcher=clutcher,
                    exclusion_keys=exclusion_keys,
                )
            ):
                skipped += 1
                self.stdout.write(
                    self.style.WARNING(
                        f"[{idx}/{len(jobs)}] Skipped excluded/duplicate round: "
                        f"{clutcher} {map_name} R{round_no}"
                    )
                )
                continue

            try:
                located = locate_round_in_vod(
                    vod_url,
                    target_round=int(round_no) if round_no else None,
                    score_before=score_before,
                    map_name=map_name or None,
                    year=int(year) if year else None,
                    cookies_from_browser=cookies,
                )
                clip_id = uuid.uuid4()
                clip_dir = Path(settings.MEDIA_ROOT) / "clips" / str(clip_id)
                source_abs = clip_dir / "source.mp4"
                source_rel = f"clips/{clip_id}/source.mp4"

                _, sync_audit = download_synced_round(
                    vod_url,
                    source_abs,
                    start_sec=located.round_start,
                    end_sec=located.round_end,
                    cookies_from_browser=cookies,
                )

                clutch_start_sec = job.get("clutch_start_sec")
                end_sec = job.get("end_sec")
                kill_secs = job.get("kill_secs") or []

                if clutch_start_sec is not None and end_sec is not None:
                    proposal = propose_trim_from_round_clock(
                        source_abs,
                        target_round=located.target_round,
                        clutch_start_sec=float(clutch_start_sec),
                        end_sec=float(end_sec),
                        kill_secs=[float(x) for x in kill_secs],
                        outcome=outcome,
                        year=int(year) if year else None,
                        enemy_count=int(enemy_count) if enemy_count else None,
                    )
                else:
                    proposal = propose_trim_timestamps(
                        source_abs,
                        year=int(year) if year else None,
                        enemy_count=int(enemy_count) if enemy_count else None,
                        outcome=outcome,
                        target_round=located.target_round,
                    )

                vlm_note = ""
                if use_vlm and proposal.needs_tiebreaker:
                    refined = refine_pause_with_vlm_sheet(
                        source_abs,
                        proposal,
                        sheet_path=clip_dir / "pause_sheet.jpg",
                    )
                    if refined:
                        proposal.pause = refined[0]
                        vlm_note = f" | VLM tiebreaker: {refined[1]}"

                players_str = f"1v{enemy_count or proposal.detected_enemy_count or 2}"
                title_parts = [p for p in [clutcher, players_str] if p]
                meta_parts = [p for p in [event, map_name.title() if map_name else "", f"R{located.target_round}"] if p]
                title = (" ".join(title_parts) + (" · " + " ".join(meta_parts) if meta_parts else "")).strip()[:120] or f"VCT Round {located.target_round}"

                context = {
                    k: v
                    for k, v in {
                        "map": map_name.title() if map_name else "",
                        "players": players_str,
                        "round": str(located.target_round),
                        "event": event,
                        "agent": agent.title() if agent else "",
                        "score": str(score_before or ""),
                        "clutcher": clutcher,
                    }.items()
                    if v
                }

                clip = Clip.objects.create(
                    id=clip_id,
                    title=title,
                    description=f"VCT broadcast · {event or 'Clutch or Choke'}",
                    game_mode=mode,
                    video_asset=source_rel,
                    start_timestamp=proposal.start,
                    prediction_timestamp=proposal.pause,
                    end_timestamp=proposal.end,
                    correct_answer=outcome,
                    difficulty=_difficulty_for_enemies(enemy_count or proposal.detected_enemy_count),
                    context=context,
                    is_published=False,
                    annotation_status=Clip.AnnotationStatus.AI_SUGGESTED,
                    source_type=Clip.SourceType.BROADCAST,
                    source_url=vod_url,
                    source_vod_seconds=located.round_start,
                    event=event,
                    year=int(year) if year else None,
                    map_name=map_name.title() if map_name else "",
                    round_number=located.target_round,
                    clutcher=clutcher,
                    enemy_count=int(enemy_count) if enemy_count else proposal.detected_enemy_count,
                    analysis_status=(
                        Clip.AnalysisStatus.NEEDS_REVIEW
                        if proposal.needs_tiebreaker
                        else Clip.AnalysisStatus.COMPLETED
                    ),
                    analysis_confidence=proposal.confidence,
                    analysis_reasoning=(proposal.reasoning + vlm_note)[:2000],
                    analysis_events=proposal.events,
                    needs_review=proposal.needs_tiebreaker,
                )

                build_split_assets_for_clip(clip, force=True)
                ingested += 1
                self.stdout.write(
                    self.style.SUCCESS(
                        f"[{idx}/{len(jobs)}] Draft created: {clip.id} ({clip.title}) | "
                        f"window=({proposal.start}->{proposal.pause}->{proposal.end}s) "
                        f"conf={proposal.confidence:.2f} sync={'OK' if sync_audit.is_synced else 'WARN'} "
                        f"probes={located.probes_used}"
                    )
                )
            except Exception as exc:  # noqa: BLE001
                failed += 1
                self.stderr.write(
                    self.style.ERROR(f"[{idx}/{len(jobs)}] Failed ({vod_url} R{round_no}): {exc}")
                )

        self.stdout.write(
            self.style.SUCCESS(
                f"Ingest complete: {ingested} draft(s) created, {skipped} skipped, {failed} failed."
            )
        )
