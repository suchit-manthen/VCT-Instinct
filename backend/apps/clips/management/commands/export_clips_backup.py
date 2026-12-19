"""Export all Clip rows to a timestamped JSON fixture under backend/backups/."""

from datetime import datetime, timezone
from pathlib import Path

from django.conf import settings
from django.core.management import call_command
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "Export clips.Clip rows to a JSON backup fixture."

    def add_arguments(self, parser):
        parser.add_argument(
            "--output",
            "-o",
            help="Optional explicit output path (defaults to backend/backups/clips_<UTC>.json).",
        )

    def handle(self, *args, **options):
        output = options.get("output")
        if output:
            out_path = Path(output)
        else:
            stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%SZ")
            out_path = Path(settings.BASE_DIR) / "backups" / f"clips_{stamp}.json"
        out_path.parent.mkdir(parents=True, exist_ok=True)
        call_command("dumpdata", "clips.Clip", indent=2, output=str(out_path))
        self.stdout.write(self.style.SUCCESS(f"Exported clips fixture to {out_path}"))
