"""Object-storage configuration for Cloudflare R2 / any S3-compatible bucket.

The signing rules live here instead of inside ``settings.py`` so they can be
unit tested without reloading Django's settings module.
"""

from __future__ import annotations

import os
import warnings
from collections.abc import Mapping

DEFAULT_SIGNED_URL_EXPIRE = 3600
TRUE_VALUES = {"1", "true", "yes", "on"}


def _as_bool(raw: str | None, default: bool = False) -> bool:
    if raw is None:
        return default
    return raw.strip().lower() in TRUE_VALUES


def signed_url_expire(env: Mapping[str, str] | None = None) -> int:
    """Seconds a presigned media URL stays valid (default one hour)."""
    env = os.environ if env is None else env
    raw = (env.get("R2_SIGNED_URL_EXPIRE") or "").strip()
    if not raw:
        return DEFAULT_SIGNED_URL_EXPIRE
    try:
        seconds = int(raw)
    except ValueError:
        raise ValueError(
            f"R2_SIGNED_URL_EXPIRE must be a whole number of seconds, got {raw!r}"
        ) from None
    if seconds <= 0:
        raise ValueError(
            f"R2_SIGNED_URL_EXPIRE must be greater than zero, got {seconds}"
        )
    return seconds


def s3_storage_settings(env: Mapping[str, str] | None = None) -> dict:
    """Resolve the ``R2_*`` variables into Django settings and storage OPTIONS.

    ``R2_SIGNED_URLS=True`` presigns every media URL, which only works against
    the bucket endpoint: a public custom domain cannot carry a signature. When
    both are configured the public domain is dropped (with a warning) so the
    generated URLs are genuine presigned S3 URLs.

    Private bucket: ``R2_SIGNED_URLS=True`` and an empty ``R2_PUBLIC_DOMAIN``.
    Public bucket: ``R2_SIGNED_URLS=False`` and ``R2_PUBLIC_DOMAIN`` set.
    """
    env = os.environ if env is None else env

    signed_urls = _as_bool(env.get("R2_SIGNED_URLS"))
    public_domain = (env.get("R2_PUBLIC_DOMAIN") or "").strip()
    if public_domain:
        # django-storages expects a bare hostname (no scheme or trailing slash).
        for prefix in ("https://", "http://"):
            if public_domain.lower().startswith(prefix):
                public_domain = public_domain[len(prefix) :]
        public_domain = public_domain.rstrip("/")
    expire = signed_url_expire(env)

    if signed_urls and public_domain:
        warnings.warn(
            "R2_SIGNED_URLS=True ignores R2_PUBLIC_DOMAIN: a public domain cannot "
            "serve presigned URLs, so media URLs will be signed against "
            "R2_ENDPOINT_URL instead. Leave R2_PUBLIC_DOMAIN empty for a private "
            "bucket, or set R2_SIGNED_URLS=False to use the public domain.",
            RuntimeWarning,
            stacklevel=2,
        )
        public_domain = ""

    bucket_name = (env.get("R2_BUCKET_NAME") or "").strip()
    endpoint_url = (env.get("R2_ENDPOINT_URL") or "").strip()
    region_name = (env.get("R2_REGION") or "").strip() or "auto"

    options = {
        "bucket_name": bucket_name,
        "endpoint_url": endpoint_url,
        "region_name": region_name,
        "custom_domain": public_domain or None,
        "querystring_auth": signed_urls,
        "querystring_expire": expire,
        "file_overwrite": False,
        "default_acl": None,
    }

    return {
        "access_key_id": env.get("R2_ACCESS_KEY_ID") or "",
        "secret_access_key": env.get("R2_SECRET_ACCESS_KEY") or "",
        "bucket_name": bucket_name,
        "endpoint_url": endpoint_url,
        "region_name": region_name,
        "public_domain": public_domain,
        "signed_urls": signed_urls,
        "signed_url_expire": expire,
        "options": options,
    }
