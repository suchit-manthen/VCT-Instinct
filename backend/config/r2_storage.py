"""R2/S3 storage backend with cheap, reusable presigned URLs.

Why this module exists
----------------------
``storages.backends.s3.S3Storage.url()`` presigns through ``self.connection``,
a lazily built ``boto3`` *resource* (``session.resource("s3")``). Creating a
resource loads botocore's service model *and* its resource model and generates
a class for every S3 action. The first time a worker does that, botocore reads
and parses those data files from disk: on a small Render instance that is slow
enough to blow past Gunicorn's worker timeout. Because every API response calls
``file_field.url`` for each clip, the cost landed inside
``POST /api/sessions/start/``. The worker was killed mid-request, so it never
finished warming up, and the next request paid the same price again.

``presign_client()`` builds one plain ``boto3`` *client* per process (keyed by
the storage configuration) and shares it between threads. ``generate_presigned_url``
is a local signature computation: it performs no S3 API call, never reads the
object, and never inspects its metadata. Uploads (management commands such as
``seed_vct_clips``) keep using the base class' thread-local resource, so the
upload path is untouched.
"""

from __future__ import annotations

import threading

import boto3
import botocore
from botocore.config import Config
from storages.backends.s3 import S3Storage
from storages.utils import clean_name

_clients: dict[tuple, object] = {}
_clients_lock = threading.Lock()


def _client_key(storage, *, unsigned: bool) -> tuple:
    return (
        storage.endpoint_url,
        storage.region_name,
        storage.access_key,
        storage.use_ssl,
        storage.signature_version,
        unsigned,
    )


def presign_client(storage, *, unsigned: bool = False):
    """Return the process-wide boto3 S3 client used only for presigning.

    boto3 clients are safe to share across threads; presigning performs no I/O.
    """
    key = _client_key(storage, unsigned=unsigned)
    client = _clients.get(key)
    if client is not None:
        return client
    with _clients_lock:
        client = _clients.get(key)
        if client is not None:
            return client
        if storage.session_profile:
            session = boto3.Session(profile_name=storage.session_profile)
        else:
            session = boto3.Session(
                aws_access_key_id=storage.access_key,
                aws_secret_access_key=storage.secret_key,
                aws_session_token=storage.security_token,
            )
        config = storage.client_config
        if unsigned:
            config = config.merge(Config(signature_version=botocore.UNSIGNED))
        client = session.client(
            "s3",
            region_name=storage.region_name,
            use_ssl=storage.use_ssl,
            endpoint_url=storage.endpoint_url,
            config=config,
            verify=storage.verify,
        )
        _clients[key] = client
        return client


def reset_presign_clients() -> None:
    """Drop the cached clients (used by tests and after rotating credentials)."""
    with _clients_lock:
        _clients.clear()


def warm_media_urls() -> bool:
    """Build the presign client at worker boot, not inside the first request.

    Render spins free instances down, so every cold start re-pays botocore's
    first-use model loading. Doing it here keeps that cost out of the request
    that happens to be first. Presigning performs no S3 call, so a placeholder
    key is enough and no object is created, read, or inspected.

    Never raises: a worker must still boot if the bucket is misconfigured.
    """
    from django.conf import settings
    from django.core.files.storage import default_storage

    backend = settings.STORAGES.get("default", {}).get("BACKEND")
    if backend != "config.r2_storage.R2Storage":
        return False
    try:
        default_storage.url("warmup/presign-check.mp4")
    except Exception:  # noqa: BLE001 - boot must not depend on the bucket
        return False
    return True


class R2Storage(S3Storage):
    """``S3Storage`` that presigns with a cached client instead of a resource."""

    def url(self, name, parameters=None, expire=None, http_method=None):
        # A public custom domain (or a CloudFront signer) has no S3 signature to
        # compute; keep the upstream behaviour for those configurations.
        if self.custom_domain:
            return super().url(name, parameters, expire, http_method)

        name = self._normalize_name(clean_name(name))
        params = parameters.copy() if parameters else {}
        if expire is None:
            expire = self.querystring_expire

        params["Bucket"] = self.bucket_name
        params["Key"] = name

        client = presign_client(self, unsigned=not self.querystring_auth)
        return client.generate_presigned_url(
            "get_object", Params=params, ExpiresIn=expire, HttpMethod=http_method
        )
