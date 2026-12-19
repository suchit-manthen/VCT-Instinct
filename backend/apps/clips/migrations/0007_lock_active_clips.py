from django.db import migrations


def lock_existing_active_clips(apps, schema_editor):
    """Lock all currently active published clips so automated jobs cannot overwrite them.

    Timestamps (start_timestamp, prediction_timestamp, end_timestamp) are never touched.
    """
    Clip = apps.get_model("clips", "Clip")
    Clip.objects.filter(
        is_published=True,
        deleted_at__isnull=True,
        annotation_status="seeded",
    ).update(annotation_status="locked")


def unlock_backfilled_clips(apps, schema_editor):
    Clip = apps.get_model("clips", "Clip")
    Clip.objects.filter(annotation_status="locked").update(annotation_status="seeded")


class Migration(migrations.Migration):
    dependencies = [
        ("clips", "0006_clip_annotation_status"),
    ]

    operations = [
        migrations.RunPython(lock_existing_active_clips, unlock_backfilled_clips),
    ]
