"""Django settings for VCT INSTINCT — Clutch or Choke."""

import os
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured
from dotenv import load_dotenv

from config.storage import s3_storage_settings, signed_url_expire

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def env_bool(name: str, default: bool = False) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def env_list(name: str, default: str = "") -> list[str]:
    return [item.strip() for item in os.getenv(name, default).split(",") if item.strip()]


_DEV_SECRET_PLACEHOLDERS = {
    "",
    "dev-only-change-me-clutch-or-choke",
    "change-me",
}
DEBUG = env_bool("DJANGO_DEBUG", True)
SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", "dev-only-change-me-clutch-or-choke").strip()
if not DEBUG and SECRET_KEY in _DEV_SECRET_PLACEHOLDERS:
    raise ImproperlyConfigured(
        "DJANGO_SECRET_KEY must be set to a strong random value when DJANGO_DEBUG=False."
    )
ALLOWED_HOSTS = env_list(
    "DJANGO_ALLOWED_HOSTS",
    "localhost,127.0.0.1,0.0.0.0,.onrender.com" if not DEBUG else "localhost,127.0.0.1,0.0.0.0,testserver",
)

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "rest_framework.authtoken",
    "corsheaders",
    "django_filters",
    "storages",
    "apps.accounts",
    "apps.games",
    "apps.clips",
    "apps.sessions",
    "apps.predictions",
    "apps.leaderboard",
    "apps.achievements",
    "apps.analytics",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
if DATABASE_URL:
    import dj_database_url

    DATABASES = {
        "default": dj_database_url.parse(
            DATABASE_URL,
            conn_max_age=600,
            conn_health_checks=True,
        )
    }
    # Managed Postgres (Neon/Supabase) can sit behind a cold pooler; fail fast
    # with a clear error instead of letting a build hang silently for minutes.
    if DATABASES["default"]["ENGINE"].endswith("postgresql"):
        _connect_timeout = os.getenv("DB_CONNECT_TIMEOUT", "10")
        if _connect_timeout:
            DATABASES["default"].setdefault("OPTIONS", {}).setdefault(
                "connect_timeout", int(_connect_timeout)
            )
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
        }
    }

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"

STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {
        "BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"
    },
}

# Presigned media URLs (MEDIA_STORAGE=s3 with R2_SIGNED_URLS=True) expire after
# this many seconds. URLs are re-signed on every API response, so this only
# bounds how long a URL already handed to a browser stays valid.
AWS_QUERYSTRING_EXPIRE = signed_url_expire()

# Optional Cloudflare R2 / S3-compatible object storage.
# Set MEDIA_STORAGE=s3 and provide the R2_* variables in production.
if os.getenv("MEDIA_STORAGE", "local").strip().lower() == "s3":
    _s3_storage = s3_storage_settings()
    AWS_ACCESS_KEY_ID = _s3_storage["access_key_id"]
    AWS_SECRET_ACCESS_KEY = _s3_storage["secret_access_key"]
    AWS_STORAGE_BUCKET_NAME = _s3_storage["bucket_name"]
    AWS_S3_ENDPOINT_URL = _s3_storage["endpoint_url"]
    AWS_S3_REGION_NAME = _s3_storage["region_name"]
    AWS_S3_CUSTOM_DOMAIN = _s3_storage["public_domain"]
    AWS_QUERYSTRING_AUTH = _s3_storage["signed_urls"]
    AWS_QUERYSTRING_EXPIRE = _s3_storage["signed_url_expire"]
    AWS_S3_FILE_OVERWRITE = False
    AWS_DEFAULT_ACL = None
    # config.r2_storage.R2Storage presigns with a cached boto3 client; the plain
    # S3Storage built a boto3 *resource* on first URL generation inside a request.
    STORAGES["default"] = {
        "BACKEND": "config.r2_storage.R2Storage",
        "OPTIONS": _s3_storage["options"],
    }

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.TokenAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"]
    + (["rest_framework.renderers.BrowsableAPIRenderer"] if DEBUG else []),
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 24,
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "anon": os.getenv("THROTTLE_ANON", "600/hour"),
        "user": os.getenv("THROTTLE_USER", "4000/hour"),
        "auth": os.getenv("THROTTLE_AUTH", "30/hour"),
        "prediction": os.getenv("THROTTLE_PREDICTION", "200/hour"),
        "session_start": os.getenv("THROTTLE_SESSION_START", "120/hour"),
        "submission": os.getenv("THROTTLE_SUBMISSION", "5/hour"),
    },
    "EXCEPTION_HANDLER": "apps.common.exceptions.api_exception_handler",
}

CORS_ALLOWED_ORIGINS = [
    origin.rstrip("/")
    for origin in env_list(
        "CORS_ALLOWED_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    )
]
CORS_ALLOW_HEADERS = [
    "accept",
    "authorization",
    "content-type",
    "origin",
    "user-agent",
    "x-csrftoken",
    "x-guest-token",
    "x-requested-with",
]
CSRF_TRUSTED_ORIGINS = [
    origin.rstrip("/")
    for origin in env_list(
        "CSRF_TRUSTED_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    )
]
CORS_ALLOW_CREDENTIALS = False

SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_SSL_REDIRECT = env_bool("SECURE_SSL_REDIRECT", not DEBUG)
SESSION_COOKIE_SECURE = env_bool("SESSION_COOKIE_SECURE", not DEBUG)
CSRF_COOKIE_SECURE = env_bool("CSRF_COOKIE_SECURE", not DEBUG)
SECURE_HSTS_SECONDS = int(
    os.getenv("SECURE_HSTS_SECONDS", "31536000" if not DEBUG else "0")
)
SECURE_HSTS_INCLUDE_SUBDOMAINS = SECURE_HSTS_SECONDS > 0
SECURE_HSTS_PRELOAD = env_bool("SECURE_HSTS_PRELOAD", False)
X_FRAME_OPTIONS = "DENY"
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "same-origin"

# Allow admin uploads large enough for short clips (validated again by the app).
DATA_UPLOAD_MAX_MEMORY_SIZE = int(os.getenv("MAX_UPLOAD_BYTES", str(200 * 1024 * 1024)))
FILE_UPLOAD_MAX_MEMORY_SIZE = 10 * 1024 * 1024

# --- Clip trim analysis ---------------------------------------------------
# Vision analysis is the primary engine. `local` is an explicit, off-line
# heuristic fallback (no cost) and is never presented as visual understanding.
# `vlm` requires VLM_PROVIDER / VLM_API_KEY / VLM_MODEL and incurs API cost.
ANALYSIS_PROVIDER = os.getenv("ANALYSIS_PROVIDER", "vlm").strip().lower() or "vlm"
ANALYSIS_INLINE_LIMIT = int(os.getenv("ANALYSIS_INLINE_LIMIT", "3"))
ANALYSIS_TIMEOUT = int(os.getenv("ANALYSIS_TIMEOUT", "90"))
ANALYSIS_MIN_CONFIDENCE = float(os.getenv("ANALYSIS_MIN_CONFIDENCE", "0.5"))
ANALYSIS_FRAME_ROOT = os.getenv("ANALYSIS_FRAME_ROOT", "analysis").strip() or "analysis"

VLM_PROVIDER = os.getenv("VLM_PROVIDER", "").strip().lower()
VLM_API_KEY = os.getenv("VLM_API_KEY", "").strip()
VLM_MODEL = os.getenv("VLM_MODEL", "").strip()
# Optional OpenAI-compatible base URL (e.g. https://api.deepseek.com). When
# empty, OpenAI uses its public endpoint and DeepSeek uses its documented one.
VLM_BASE_URL = os.getenv("VLM_BASE_URL", "").strip()
# Optional thinking-mode switch for DeepSeek ("enabled"/"disabled").
VLM_THINKING = os.getenv("VLM_THINKING", "").strip().lower()
VLM_COARSE_MAX_FRAMES = int(os.getenv("VLM_COARSE_MAX_FRAMES", "14"))
VLM_FINE_MAX_FRAMES = int(os.getenv("VLM_FINE_MAX_FRAMES", "18"))
VLM_FINE_INTERVAL = float(os.getenv("VLM_FINE_INTERVAL", "1.0"))
VLM_IMAGE_WIDTH = int(os.getenv("VLM_IMAGE_WIDTH", "768"))
VLM_IMAGE_QUALITY = int(os.getenv("VLM_IMAGE_QUALITY", "5"))
VLM_IMAGE_DETAIL = os.getenv("VLM_IMAGE_DETAIL", "auto").strip() or "auto"
VLM_HUD_CROPS = env_bool("VLM_HUD_CROPS", False)
VLM_MAX_RETRIES = int(os.getenv("VLM_MAX_RETRIES", "2"))
VLM_RETRY_BACKOFF = float(os.getenv("VLM_RETRY_BACKOFF", "2.0"))
VLM_PAUSE_TOLERANCE = float(os.getenv("VLM_PAUSE_TOLERANCE", "3.0"))
VLM_MAX_TOKENS = int(os.getenv("VLM_MAX_TOKENS", "1200"))
VLM_INPUT_COST_PER_M = float(os.getenv("VLM_INPUT_COST_PER_M", "2.50"))
VLM_OUTPUT_COST_PER_M = float(os.getenv("VLM_OUTPUT_COST_PER_M", "10.00"))
VLM_EST_TOKENS_PER_IMAGE = int(os.getenv("VLM_EST_TOKENS_PER_IMAGE", "400"))

# --- Command Code CLI analyzer (ANALYSIS_PROVIDER=commandcode) -------------
# Reuses the local `cmdc` login; no separate API key. The CLI is invoked as a
# subprocess with argument arrays and shell=False. Model id is a Command Code
# catalog id, not the DeepSeek REST model name.
COMMANDCODE_CLI_BIN = os.getenv("COMMANDCODE_CLI_BIN", "").strip()
COMMANDCODE_CLI_MODEL = os.getenv(
    "COMMANDCODE_CLI_MODEL", "deepseek/deepseek-v4.1-flash"
).strip() or "deepseek/deepseek-v4.1-flash"
COMMANDCODE_CLI_TIMEOUT = int(os.getenv("COMMANDCODE_CLI_TIMEOUT", "300"))
COMMANDCODE_CLI_MAX_TURNS = int(os.getenv("COMMANDCODE_CLI_MAX_TURNS", "6"))
COMMANDCODE_CLI_EFFORT = os.getenv("COMMANDCODE_CLI_EFFORT", "low").strip()
COMMANDCODE_CLI_SINGLE_PASS = env_bool("COMMANDCODE_CLI_SINGLE_PASS", False)
COMMANDCODE_CLI_COARSE_FRAMES = int(os.getenv("COMMANDCODE_CLI_COARSE_FRAMES", "6"))
COMMANDCODE_CLI_FINE_FRAMES = int(os.getenv("COMMANDCODE_CLI_FINE_FRAMES", "8"))
COMMANDCODE_CLI_SINGLE_FRAMES = int(os.getenv("COMMANDCODE_CLI_SINGLE_FRAMES", "10"))
COMMANDCODE_CLI_MONTAGE = env_bool("COMMANDCODE_CLI_MONTAGE", False)
COMMANDCODE_CLI_NO_SKILLS = env_bool("COMMANDCODE_CLI_NO_SKILLS", True)
COMMANDCODE_CLI_SAFE_MODE = env_bool("COMMANDCODE_CLI_SAFE_MODE", True)
COMMANDCODE_CLI_CWD = os.getenv("COMMANDCODE_CLI_CWD", "").strip()
COMMANDCODE_CLI_ADD_DIR = os.getenv("COMMANDCODE_CLI_ADD_DIR", "").strip()
COMMANDCODE_CLI_INPUT_COST_PER_M = float(
    os.getenv("COMMANDCODE_CLI_INPUT_COST_PER_M", "0.15")
)
COMMANDCODE_CLI_OUTPUT_COST_PER_M = float(
    os.getenv("COMMANDCODE_CLI_OUTPUT_COST_PER_M", "0.60")
)
COMMANDCODE_CLI_CACHE_READ_COST_PER_M = float(
    os.getenv("COMMANDCODE_CLI_CACHE_READ_COST_PER_M", "0.003")
)

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": os.getenv("LOG_LEVEL", "INFO")},
}
