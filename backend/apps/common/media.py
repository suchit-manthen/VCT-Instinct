"""Range-aware local media serving for development.

Django's development static helper historically ignores Range requests. HTML5
video seeking depends on them: the player pauses by seeking to an exact
timestamp, so without byte ranges browsers can snap back to zero. Production
media is delivered by object storage, but local playback must behave the same.
"""

from __future__ import annotations

import mimetypes
import os
import re

from django.conf import settings
from django.core.exceptions import SuspiciousFileOperation
from django.http import FileResponse, Http404, HttpResponse, StreamingHttpResponse
from django.utils._os import safe_join

RANGE_RE = re.compile(r"bytes=(\d*)-(\d*)$")


def _iter_file(path, start, length, chunk_size=64 * 1024):
    with open(path, "rb") as handle:
        handle.seek(start)
        remaining = length
        while remaining > 0:
            chunk = handle.read(min(chunk_size, remaining))
            if not chunk:
                break
            remaining -= len(chunk)
            yield chunk


def serve_media(request, path):
    try:
        fullpath = safe_join(str(settings.MEDIA_ROOT), path)
    except (ValueError, SuspiciousFileOperation):  # pragma: no cover - safety
        raise Http404("Media not found")
    if not os.path.isfile(fullpath):
        raise Http404("Media not found")

    size = os.path.getsize(fullpath)
    content_type = mimetypes.guess_type(fullpath)[0] or "application/octet-stream"
    range_header = request.headers.get("Range", "").strip()
    match = RANGE_RE.match(range_header)

    if match:
        start_raw, end_raw = match.groups()
        if start_raw:
            start = int(start_raw)
            end = int(end_raw) if end_raw else size - 1
        elif end_raw:
            suffix = min(int(end_raw), size)
            start = size - suffix
            end = size - 1
        else:
            start, end = 0, size - 1

        if start >= size or start < 0 or end < start:
            response = HttpResponse(status=416)
            response["Content-Range"] = f"bytes */{size}"
            return response
        end = min(end, size - 1)
        length = end - start + 1
        response = StreamingHttpResponse(
            _iter_file(fullpath, start, length),
            status=206,
            content_type=content_type,
        )
        response["Content-Range"] = f"bytes {start}-{end}/{size}"
        response["Content-Length"] = str(length)
    else:
        response = FileResponse(open(fullpath, "rb"), content_type=content_type)
        response["Content-Length"] = str(size)

    response["Accept-Ranges"] = "bytes"
    response["Content-Disposition"] = f'inline; filename="{os.path.basename(fullpath)}"'
    response["Cache-Control"] = "public, max-age=3600"
    return response

