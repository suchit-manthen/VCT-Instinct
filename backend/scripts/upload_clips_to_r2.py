"""Resumable uploader for split clip assets (backend/media/clips/) -> Cloudflare R2.

Usage (from project root or backend/):
    python backend/scripts/upload_clips_to_r2.py --dry-run
    python backend/scripts/upload_clips_to_r2.py

Reads R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_ENDPOINT_URL, R2_BUCKET_NAME
(and optional R2_REGION, default "auto") from environment variables or backend/.env.
Never touches /Clutches/ or /Failed_Clutches/.
"""

from __future__ import annotations

import argparse
import mimetypes
import os
import sys
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
MEDIA_ROOT = BACKEND_DIR / "media"
CLIPS_DIR = MEDIA_ROOT / "clips"
ALLOWED_EXTENSIONS = {".mp4", ".webm", ".jpg", ".jpeg", ".png", ".webp"}
CACHE_CONTROL = "public, max-age=31536000, immutable"

load_dotenv(BACKEND_DIR / ".env")


def _content_type(path: Path) -> str:
    ext = path.suffix.lower()
    if ext == ".mp4":
        return "video/mp4"
    if ext == ".webm":
        return "video/webm"
    if ext in {".jpg", ".jpeg"}:
        return "image/jpeg"
    guessed, _ = mimetypes.guess_type(str(path))
    return guessed or "application/octet-stream"


def _collect_files() -> list[tuple[Path, str]]:
    if not CLIPS_DIR.exists():
        raise SystemExit(f"Clips directory not found: {CLIPS_DIR}")
    items: list[tuple[Path, str]] = []
    for path in sorted(CLIPS_DIR.rglob("*")):
        if not path.is_file():
            continue
        if path.suffix.lower() not in ALLOWED_EXTENSIONS:
            continue
        rel_key = path.relative_to(MEDIA_ROOT).as_posix()
        items.append((path, rel_key))
    return items


def _remote_size(client, bucket: str, key: str) -> int | None:
    try:
        head = client.head_object(Bucket=bucket, Key=key)
        return int(head.get("ContentLength", -1))
    except Exception as exc:
        resp = getattr(exc, "response", None) or {}
        code = str((resp.get("Error") or {}).get("Code", ""))
        status = (resp.get("ResponseMetadata") or {}).get("HTTPStatusCode")
        if code in {"404", "NoSuchKey", "NotFound"} or status == 404:
            return None
        raise


def main() -> int:
    parser = argparse.ArgumentParser(description="Upload backend/media/clips/ to Cloudflare R2")
    parser.add_argument("--dry-run", action="store_true", help="List counts and exit without uploading")
    parser.add_argument("--force", action="store_true", help="Re-upload even if remote size matches")
    args = parser.parse_args()

    files = _collect_files()
    total_bytes = sum(p.stat().st_size for p, _ in files)
    total_mb = total_bytes / (1024 * 1024)
    print(f"Found {len(files)} files under {CLIPS_DIR} ({total_mb:.1f} MB total).")
    if args.dry_run:
        for path, key in files[:5]:
            print(f"  sample: {key} ({path.stat().st_size / (1024 * 1024):.2f} MB, {_content_type(path)})")
        print("Dry run complete. No files were uploaded.")
        return 0

    required = ["R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_ENDPOINT_URL", "R2_BUCKET_NAME"]
    missing = [name for name in required if not (os.getenv(name) or "").strip()]
    if missing:
        print(f"Missing required environment variables: {', '.join(missing)}", file=sys.stderr)
        print("Set them in your terminal or in backend/.env and retry.", file=sys.stderr)
        return 1

    import boto3
    from botocore.config import Config

    bucket = os.environ["R2_BUCKET_NAME"].strip()
    endpoint_url = os.environ["R2_ENDPOINT_URL"].strip().rstrip("/")
    # Cloudflare's UI often shows https://<account>.r2.cloudflarestorage.com/<bucket>
    # boto3 expects the account endpoint without the trailing bucket segment.
    if endpoint_url.endswith(f"/{bucket}"):
        endpoint_url = endpoint_url[: -(len(bucket) + 1)]
        print(f"Normalized R2_ENDPOINT_URL (removed trailing '/{bucket}'): {endpoint_url}")
    region = (os.getenv("R2_REGION") or "auto").strip() or "auto"
    print(f"Target bucket: {bucket} | endpoint: {endpoint_url}")

    key_id = os.environ["R2_ACCESS_KEY_ID"].strip()
    secret_key = os.environ["R2_SECRET_ACCESS_KEY"].strip()
    print(f"Key lengths -> ACCESS_KEY_ID: {len(key_id)} chars (expect ~32), SECRET_ACCESS_KEY: {len(secret_key)} chars (expect ~64)")

    client = boto3.client(
        "s3",
        endpoint_url=endpoint_url,
        aws_access_key_id=key_id,
        aws_secret_access_key=secret_key,
        region_name=region,
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},
            retries={"max_attempts": 5, "mode": "standard"},
        ),
    )

    uploaded = 0
    skipped = 0
    uploaded_bytes = 0

    for idx, (path, key) in enumerate(files, start=1):
        size = path.stat().st_size
        if not args.force:
            try:
                remote = _remote_size(client, bucket, key)
            except Exception as exc:
                resp = getattr(exc, "response", None) or {}
                status = (resp.get("ResponseMetadata") or {}).get("HTTPStatusCode")
                if status == 403:
                    err = resp.get("Error") or {}
                    print(
                        f"\nERROR 403 Forbidden from Cloudflare R2 (Code: {err.get('Code', 'unknown')}, "
                        f"Message: {err.get('Message', 'none')}).\n"
                        "Check these 3 things:\n"
                        f"  1. R2_ENDPOINT_URL should be https://<ACCOUNT_ID>.r2.cloudflarestorage.com (no /{bucket} at the end)\n"
                        f"  2. The API token must be scoped to '{bucket}' with 'Object Read & Write' permission\n"
                        "  3. Confirm you copied 'Access Key ID' and 'Secret Access Key' (NOT the top 'Token value').",
                        file=sys.stderr,
                    )
                    return 2
                raise
            if remote == size:
                skipped += 1
                if idx % 20 == 0 or idx == len(files):
                    print(f"[{idx}/{len(files)}] skipped (exists): {key}")
                continue

        client.upload_file(
            Filename=str(path),
            Bucket=bucket,
            Key=key,
            ExtraArgs={
                "ContentType": _content_type(path),
                "CacheControl": CACHE_CONTROL,
            },
        )
        uploaded += 1
        uploaded_bytes += size
        print(f"[{idx}/{len(files)}] uploaded: {key} ({size / (1024 * 1024):.2f} MB)")

    print(
        f"Done. Uploaded {uploaded} files ({uploaded_bytes / (1024 * 1024):.1f} MB), "
        f"skipped {skipped} already-matching files."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
