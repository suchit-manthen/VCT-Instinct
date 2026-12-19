"""Queue worker and cost estimator for clip trim analysis.

Analyze a bounded batch:

    python manage.py analyze_clips --limit 25

Estimate cost without calling the API:

    python manage.py analyze_clips --estimate --limit 102

Processing is bounded so it never monopolizes the server, skips clips already
being analyzed, and is safe to run repeatedly.
"""

from __future__ import annotations

from django.conf import settings
from django.core.management.base import BaseCommand

from apps.clips.analysis import frames as frame_lib
from apps.clips.analysis.services import analyze_clip
from apps.clips.models import Clip


def _estimate_clip_cost(duration):
    coarse_max = int(getattr(settings, "VLM_COARSE_MAX_FRAMES", 14))
    fine_max = int(getattr(settings, "VLM_FINE_MAX_FRAMES", 18))
    tokens_per_image = int(getattr(settings, "VLM_EST_TOKENS_PER_IMAGE", 400))
    input_rate = float(getattr(settings, "VLM_INPUT_COST_PER_M", 2.50))
    output_rate = float(getattr(settings, "VLM_OUTPUT_COST_PER_M", 10.00))

    coarse, fine = frame_lib.estimate_frame_counts(
        duration, coarse_max=coarse_max, fine_max=fine_max
    )
    images = coarse + fine
    input_tokens = images * tokens_per_image + 2400  # two prompts
    output_tokens = 1200  # two responses
    cost = input_tokens / 1_000_000 * input_rate + output_tokens / 1_000_000 * output_rate
    return coarse, fine, round(cost, 4)


class Command(BaseCommand):
    help = "Analyze pending clips with the vision engine and store trim recommendations."

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, default=25, help="Max clips to process.")
        parser.add_argument(
            "--provider",
            default=None,
            help="Override the analysis provider (vlm/local).",
        )
        parser.add_argument(
            "--clip-id",
            action="append",
            default=None,
            help="Analyze a specific clip id (repeatable).",
        )
        parser.add_argument(
            "--all",
            action="store_true",
            help="Include completed clips, not just pending ones.",
        )
        parser.add_argument(
            "--estimate",
            action="store_true",
            help="Only estimate frame counts and API cost; make no API calls.",
        )
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Alias for --estimate.",
        )

    def handle(self, *args, **options):
        base = Clip.objects.filter(deleted_at__isnull=True)
        estimating = options["estimate"] or options["dry_run"]
        if options["clip_id"]:
            queryset = base.filter(pk__in=options["clip_id"])
        elif estimating:
            # Estimate the whole selected set regardless of analysis status.
            queryset = base
        elif not options["all"]:
            queryset = base.filter(analysis_status=Clip.AnalysisStatus.PENDING)
        else:
            queryset = base

        limit = max(1, options["limit"])
        clips = list(queryset.order_by("created_at")[:limit])

        if estimating:
            total = 0.0
            for clip in clips:
                duration = max(1.0, clip.end_timestamp - clip.start_timestamp)
                coarse, fine, cost = _estimate_clip_cost(duration)
                total += cost
                self.stdout.write(
                    f"{clip.pk}: ~{coarse + fine} frames, ~${cost:.4f}"
                )
            self.stdout.write(
                self.style.SUCCESS(
                    f"Estimated {len(clips)} clip(s): ~${total:.2f} total "
                    f"(model rates from VLM_INPUT_COST_PER_M / VLM_OUTPUT_COST_PER_M). "
                    "No API calls were made."
                )
            )
            return

        if not clips:
            self.stdout.write("No clips queued for analysis.")
            return

        completed = failed = review = skipped = 0
        spent = 0.0
        for clip in clips:
            result = analyze_clip(clip, provider=options["provider"])
            status = result.get("status")
            if status == "processing":
                skipped += 1
            elif status == Clip.AnalysisStatus.COMPLETED:
                completed += 1
            elif status == Clip.AnalysisStatus.NEEDS_REVIEW:
                review += 1
            else:
                failed += 1
            clip.refresh_from_db()
            if clip.analysis_cost_usd is not None:
                spent += float(clip.analysis_cost_usd)
            self.stdout.write(f"{clip.pk}: {status}")

        self.stdout.write(
            self.style.SUCCESS(
                f"Analyzed {completed + review + failed} clip(s): "
                f"{completed} completed, {review} needs review, {failed} failed, "
                f"{skipped} skipped (already processing). Actual API cost: ${spent:.4f}."
            )
        )
