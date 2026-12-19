import os

from django.core.wsgi import get_wsgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

application = get_wsgi_application()

# Build the R2 presign client before the first request is served. Otherwise
# botocore's first-use model loading happens inside whichever endpoint runs
# first (POST /api/sessions/start/) and can outlast the Gunicorn worker timeout.
# Only R2 deployments pay for this (or need boto3 installed to boot), and
# warm_media_urls() never raises.
if os.getenv("MEDIA_STORAGE", "local").strip().lower() == "s3":
    from config.r2_storage import warm_media_urls  # noqa: E402

    warm_media_urls()
