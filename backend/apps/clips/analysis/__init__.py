"""Trim-analysis providers.

``ANALYSIS_PROVIDER`` selects the engine:
- ``vlm`` (default): vision-language gameplay analysis via an HTTP provider
  (requires configuration).
- ``commandcode``: run the same two-pass vision analysis through the local,
  already-authenticated ``cmdc`` CLI (no API key).
- ``local``: offline ffmpeg signal heuristic (explicit opt-in, no cost).

There is intentionally no silent fallback: if the selected vision engine is not
available, analysis fails with a clear message rather than dressing up the audio
heuristic as visual understanding.
"""

from __future__ import annotations

from django.conf import settings

from .base import AnalysisResult, AnalyzerError, AnalyzerUnavailable
from .local import LocalSignalAnalyzer

__all__ = [
    "AnalysisResult",
    "AnalyzerError",
    "AnalyzerUnavailable",
    "LocalSignalAnalyzer",
    "build_analyzer",
    "vlm_configured",
]


def vlm_configured() -> bool:
    provider = (getattr(settings, "VLM_PROVIDER", "") or "").strip().lower()
    key = (getattr(settings, "VLM_API_KEY", "") or "").strip()
    model = (getattr(settings, "VLM_MODEL", "") or "").strip()
    if not provider or not key:
        return False
    # DeepSeek has a documented default vision model, so the model id is optional.
    if provider == "deepseek":
        return True
    return bool(model)


def build_analyzer(provider=None):
    chosen = (
        provider or getattr(settings, "ANALYSIS_PROVIDER", "vlm") or "vlm"
    ).strip().lower()

    if chosen == "local":
        return LocalSignalAnalyzer()
    if chosen in {"commandcode", "cmdc", "cli"}:
        from .commandcode_cli import CommandCodeCLIAnalyzer

        return CommandCodeCLIAnalyzer()
    if chosen in {"vlm", "vision", "auto"}:
        if not vlm_configured():
            raise AnalyzerUnavailable(
                "Vision analysis is not configured. Set ANALYSIS_PROVIDER=vlm with "
                "VLM_PROVIDER, VLM_API_KEY and VLM_MODEL, or explicitly choose "
                "ANALYSIS_PROVIDER=local for the off-line heuristic."
            )
        from .vlm import VLMVisionAnalyzer

        return VLMVisionAnalyzer()
    raise AnalyzerError(f"Unknown analysis provider: {chosen}")
