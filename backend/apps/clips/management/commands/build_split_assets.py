"""Build opaque setup.mp4, reveal.mp4, and poster.jpg assets for clips."""

import concurrent.futures

from django.core.management.base import BaseCommand
from django.db import close_old_connections

from apps.clips.media_split import SplitAssetError, build_split_assets_for_clip
from apps.clips.models import Clip


class Command(BaseCommand):
    help = (
        "Generate opaque split media assets (clips/<uuid>/setup.mp4, reveal.mp4, "
        "poster.jpg) without modifying source archives or clip timestamps."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--force",
            action="store_true",
            help="Rebuild split assets even when they already exist.",
        )
        parser.add_argument(
            "--include-inactive",
            action="store_true",
            help="Also build assets for unpublished/archived clips.",
        )
        parser.add_argument(
            "--clip-id",
            help="Only build assets for one specific clip UUID.",
        )
        parser.add_argument(
            "--workers",
            type=int,
            default=3,
            help="Number of parallel ffmpeg workers (default: 3).",
        )

    def handle(self, *args, **options):
        qs = Clip.objects.all().order_by("created_at")
        if options["clip_id"]:
            qs = qs.filter(pk=options["clip_id"])
        elif not options["include_inactive"]:
            qs = qs.filter(is_published=True, deleted_at__isnull=True)

        clips = list(qs)
        if not clips:
            self.stdout.write("No matching clips found.")
            return

        force = bool(options["force"])
        workers = max(1, min(int(options["workers"] or 1), 8))
        built = skipped = failed = 0
        failures = []

        def _work(clip):
            close_old_connections()
            try:
                return build_split_assets_for_clip(clip, force=force), clip, None
            except Exception as exc:  # noqa: BLE001
                return None, clip, exc
            finally:
                close_old_connections()

        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            for result, clip, err in pool.map(_work, clips):
                if err is not None:
                    failed += 1
                    failures.append((clip, str(err)))
                    self.stderr.write(
                        self.style.WARNING(f"[FAIL] {clip.id} ({clip.title}): {err}")
                    )
                elif result["status"] == "built":
                    built += 1
                    self.stdout.write(
                        f"[OK]   {clip.id} ({clip.title}) "
                        f"setup={result['setup_duration']}s reveal={result['reveal_duration']}s"
                    )
                else:
                    skipped += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"Split assets complete: {built} built, {skipped} skipped, {failed} failed."
            )
        )
        if failures:
            self.stdout.write(
                self.style.WARNING(
                    f"{len(failures)} clip(s) could not be split and need manual inspection."
                )
            )
