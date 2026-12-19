import logging
import os
import stat
from pathlib import Path

from django.conf import settings
from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from rest_framework import viewsets
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response

from apps.clips.models import Clip
from apps.clips.serializers import ClipAdminSerializer
from apps.predictions.models import Prediction
from apps.sessions.models import ChallengeClip, SessionClip

logger = logging.getLogger(__name__)


def _is_reparse_or_symlink(path: Path) -> bool:
    """Return True if path is a symlink or Windows directory junction/reparse point."""
    try:
        if os.path.islink(path):
            return True
        st = os.lstat(path)
        reparse_flag = getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0)
        if reparse_flag and (getattr(st, "st_file_attributes", 0) & reparse_flag):
            return True
    except OSError:
        return False
    return False


def _is_safe_managed_media(name, storage) -> bool:
    """Only allow deleting managed assets strictly inside MEDIA_ROOT/clips/.

    Never follow symlinks or Windows junctions (such as media/Clutches or
    media/Failed_Clutches) and never touch archive folders outside clips/.
    """
    normalized = str(name or "").replace("\\", "/").lstrip("/")
    if not normalized.startswith("clips/"):
        return False
    parts = [part for part in normalized.split("/") if part]
    if any(part in {".", ".."} for part in parts):
        return False

    try:
        local_path = Path(storage.path(name))
    except (NotImplementedError, AttributeError, ValueError):
        # Remote object storage (e.g. R2/S3): prefix check above is authoritative.
        return True

    media_root = Path(settings.MEDIA_ROOT).resolve()
    managed_root = media_root / "clips"

    # Reject if any component from MEDIA_ROOT down to the target is a link/junction.
    probe = Path(settings.MEDIA_ROOT)
    for part in parts:
        probe = probe / part
        if _is_reparse_or_symlink(probe):
            return False

    try:
        resolved = local_path.resolve()
        resolved.relative_to(managed_root)
    except (OSError, ValueError):
        return False
    return True


def _delete_unused_media(entries):
    """Best-effort media cleanup after the clip row has been committed.

    A file is skipped when another clip still points at the same object, or
    when it lives outside managed ``MEDIA_ROOT/clips/`` storage (for example,
    seeded archive folders linked via junctions).
    """
    for name, storage in entries:
        if not name:
            continue
        if not _is_safe_managed_media(name, storage):
            logger.info("Skipping protected/unmanaged clip media during delete: %s", name)
            continue
        if Clip.objects.filter(
            Q(video_asset=name)
            | Q(poster=name)
            | Q(setup_asset=name)
            | Q(reveal_asset=name)
        ).exists():
            logger.info("Skipping shared clip media during delete: %s", name)
            continue
        try:
            storage.delete(name)
        except Exception:
            logger.warning("Could not delete clip media %s", name, exc_info=True)


class AdminClipViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAdminUser]
    serializer_class = ClipAdminSerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    pagination_class = None

    def get_queryset(self):
        qs = (
            Clip.objects.filter(deleted_at__isnull=True)
            .select_related("game_mode")
            .annotate(
                admin_session_count=Count("session_clips", distinct=True),
                admin_prediction_count=Count("predictions", distinct=True),
            )
        )
        search = self.request.query_params.get("search", "").strip()
        mode = self.request.query_params.get("game_mode", "").strip()
        state = self.request.query_params.get("state", "").strip()
        if search:
            qs = qs.filter(Q(title__icontains=search) | Q(description__icontains=search))
        if mode:
            qs = qs.filter(game_mode__slug=mode)
        if state == "published":
            qs = qs.filter(is_published=True)
        elif state == "draft":
            qs = qs.filter(is_published=False)
        return qs.order_by("-created_at")

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        """Delete a clip without breaking historical sessions.

        An unused clip (never included in a session or prediction) is removed
        permanently. A clip that has history is archived: it disappears from
        the studio and from future sessions, while existing session result
        pages keep working. Archived clips stay unpublished and can be
        restored from Django admin by clearing ``deleted_at``.
        """
        clip = self.get_object()
        has_history = (
            SessionClip.objects.filter(clip=clip).exists()
            or Prediction.objects.filter(clip=clip).exists()
        )

        # Challenges must never keep pointing at a deleted clip. ChallengeClip
        # is CASCADE, but removing it explicitly also covers the archive path.
        ChallengeClip.objects.filter(clip=clip).delete()

        if has_history:
            clip.deleted_at = timezone.now()
            clip.is_published = False
            clip.is_featured = False
            clip.save(
                update_fields=[
                    "deleted_at",
                    "is_published",
                    "is_featured",
                    "updated_at",
                ]
            )
            return Response(
                {
                    "deleted": True,
                    "archived": True,
                    "detail": (
                        "Clip removed from the library and future sessions. "
                        "Past sessions and predictions were preserved."
                    ),
                }
            )

        media = []
        if clip.video_asset:
            media.append((clip.video_asset.name, clip.video_asset.storage))
        if clip.poster:
            media.append((clip.poster.name, clip.poster.storage))
        if clip.setup_asset:
            media.append((clip.setup_asset.name, clip.setup_asset.storage))
        if clip.reveal_asset:
            media.append((clip.reveal_asset.name, clip.reveal_asset.storage))

        clip.delete()
        transaction.on_commit(lambda: _delete_unused_media(media))
        return Response(
            {
                "deleted": True,
                "archived": False,
                "detail": "Clip and its media were permanently deleted.",
            }
        )
