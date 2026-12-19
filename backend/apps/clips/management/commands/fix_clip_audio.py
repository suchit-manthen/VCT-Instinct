"""Non-destructively adjust audio sync or flag desync on an existing Clip.

Never modifies files in Clutches/ or Failed_Clutches/ and never modifies clip
timestamps. Rebuilds only the derived clips/<uuid>/setup.mp4 & reveal.mp4 files.
"""

from django.core.management.base import BaseCommand, CommandError

from apps.clips.media_split import build_split_assets_for_clip
from apps.clips.models import Clip


class Command(BaseCommand):
    help = "Shift audio offset (ms) and rebuild split assets for a clip, or flag audio desync."

    def add_arguments(self, parser):
        parser.add_argument("--clip-id", required=True, help="Target clip UUID.")
        parser.add_argument(
            "--offset-ms",
            type=int,
            default=None,
            help="Audio offset in ms (+ delays audio, - advances audio).",
        )
        parser.add_argument("--flag", action="store_true", help="Mark clip as audio_desync_flagged=True.")
        parser.add_argument("--unflag", action="store_true", help="Clear audio_desync_flagged.")

    def handle(self, *args, **options):
        clip = Clip.objects.filter(pk=options["clip_id"]).first()
        if not clip:
            raise CommandError(f"Clip not found: {options['clip_id']}")

        fields = ["updated_at"]
        if options["offset_ms"] is not None:
            clip.audio_offset_ms = int(options["offset_ms"])
            fields.append("audio_offset_ms")
        if options["flag"]:
            clip.audio_desync_flagged = True
            fields.append("audio_desync_flagged")
        elif options["unflag"]:
            clip.audio_desync_flagged = False
            fields.append("audio_desync_flagged")

        clip.save(update_fields=fields)

        if options["offset_ms"] is not None:
            res = build_split_assets_for_clip(clip, force=True)
            self.stdout.write(
                self.style.SUCCESS(
                    f"Rebuilt split assets for {clip.id} with audio_offset_ms={clip.audio_offset_ms} "
                    f"(setup={res['setup_duration']}s, reveal={res['reveal_duration']}s)."
                )
            )
        else:
            self.stdout.write(
                self.style.SUCCESS(
                    f"Updated {clip.id}: audio_offset_ms={clip.audio_offset_ms}, "
                    f"audio_desync_flagged={clip.audio_desync_flagged}."
                )
            )
