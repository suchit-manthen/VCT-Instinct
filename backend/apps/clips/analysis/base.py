"""Shared types for clip trim analysis."""

from __future__ import annotations

from dataclasses import dataclass, field


class AnalyzerError(Exception):
    """The analyzer could not produce a trustworthy recommendation."""


class AnalyzerUnavailable(AnalyzerError):
    """The requested analyzer or one of its dependencies is not available."""


@dataclass
class AnalysisResult:
    """A proposed trim window produced from real video content.

    ``confidence`` is the analyzer's own score (0..1) or ``None`` when it cannot
    quantify it. It is never a fabricated number.

    The vision fields are populated only by the VLM analyzer; the local signal
    analyzer leaves them at their defaults.
    """

    start: float
    end: float
    confidence: float | None
    reasoning: str
    provider: str
    metrics: dict = field(default_factory=dict)

    # --- vision-only structured detail ---
    model: str = ""
    clutch_start: float | None = None
    clutch_player: str | None = None
    opponent_count: int | None = None
    clutch_kills: int | None = None
    clutch_failed: bool | None = None
    suggested_pause: float | None = None
    events: list = field(default_factory=list)
    evidence: list = field(default_factory=list)
    needs_review: bool = False
    cost_usd: float | None = None
    details: dict = field(default_factory=dict)
