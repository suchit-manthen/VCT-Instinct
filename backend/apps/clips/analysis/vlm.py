"""Vision-language gameplay analysis (primary trim engine).

Pipeline per clip (coarse-to-fine):

1. Probe duration and sample up to ``VLM_COARSE_MAX_FRAMES`` evenly spaced frames.
2. First VLM call reads the HUD across that timeline to locate the clutch window,
   the last-surviving moment, opponent count and whether the round failed.
3. Sample a denser set of frames around that window (``VLM_FINE_INTERVAL``) and
   make a second call that refines timestamps, enumerates every kill with visual
   evidence, and proposes the trim window.
4. Validate the JSON deterministically against the real duration and the game's
   prediction pause before accepting it.

Frames are burned with their exact timestamp and saved for admin inspection. Real
token usage is turned into a cost figure using configurable per-million rates.
No audio heuristic is used here and there is no silent fallback: if the model is
not configured or fails, the clip is reported as failed / needing review.
"""

from __future__ import annotations

import json
import os
import shutil
import time
import urllib.error
import urllib.request

from django.conf import settings

from . import frames as frame_lib
from .base import AnalysisResult, AnalyzerError, AnalyzerUnavailable
from .local import probe_duration
from .validation import validate_vision_payload

ANTHROPIC_URL = "https://api.anthropic.com/v1/messages"
OPENAI_URL = "https://api.openai.com/v1/chat/completions"

COARSE_PROMPT = """\
You are analysing chronological frames from a VALORANT tournament clip. Each \
frame has its exact video timestamp burned in as "t=<seconds>s". The frames are \
listed below with their timestamps.

This dataset contains FAILED 1vN clutches: the lone surviving player gets at \
least one kill but ultimately loses the round. Read the HUD carefully:
- the alive/dead player portraits and team counts,
- the kill feed in the top-right corner,
- spike status and the round timer,
- first-person vs observer perspective.

Frames:
{frame_list}

Task (this is a first pass): identify
1. whose perspective is shown (if readable),
2. the approximate moment the player becomes the last surviving teammate,
3. how many opponents remain at that moment,
4. whether it is a genuine 1vN (at least 2 opponents) and whether the round is lost,
5. an approximate clutch start and end timestamp.

Reply with STRICT JSON only, no prose:
{{"clutch_player": <string|null>, "clutch_start_timestamp": <seconds|null>, \
"clutch_end_timestamp": <seconds|null>, "opponent_count": <integer|null>, \
"clutch_failed": <true|false|null>, "confidence": <0..1>, \
"needs_review": <true|false>, "reasoning": "<one or two sentences>"}}

Only use timestamps that appear on the frames. If you cannot tell, use null and \
set needs_review true. Never invent kill counts or players.
"""

FINE_PROMPT = """\
You are analysing a denser set of chronological frames from a VALORANT clip, \
refining an earlier analysis. Each frame has its exact timestamp burned in as \
"t=<seconds>s". Frames:
{frame_list}

First-pass summary:
{coarse_json}

The clip is a FAILED 1vN clutch: one player is left alive, kills at least one \
opponent, and then loses the round. Using the HUD (alive/dead portraits, kill \
feed top-right, spike, timer, camera perspective), determine the exact sequence.

Return STRICT JSON only with this schema:
{{
  "clutch_player": <string|null>,
  "clutch_start_timestamp": <seconds|null>,
  "opponent_count": <integer|null>,
  "clutch_kills": [{{"timestamp": <seconds>, "victim": <string|null>, \
"evidence": "<what in the HUD proves this kill>"}}],
  "clutch_failed": <true|false|null>,
  "key_events": [{{"timestamp": <seconds>, "type": "<event>", \
"evidence": "<visual proof>"}}],
  "recommended_start_timestamp": <seconds>,
  "recommended_end_timestamp": <seconds>,
  "suggested_pause_timestamp": <seconds|null>,
  "visual_evidence": ["<HUD observation>", ...],
  "confidence": <0..1>,
  "reasoning": "<why these boundaries>",
  "needs_review": <true|false>
}}

Rules:
- recommended_start must be shortly BEFORE the clutch begins (include 1-3s of \
context) and must sit before the pause at {prediction:.2f}s.
- recommended_end must include the final elimination and ~1-2s after it, and \
must sit after the pause.
- Include every kill the clutching player made. Do not attribute kills from other \
players.
- Cite only timestamps shown on frames. If evidence is insufficient, set \
needs_review true. Never fabricate counts, timestamps or outcomes.
"""


class VLMVisionAnalyzer:
    name = "vlm"
    version = "2"

    def __init__(self, timeout=None):
        self.provider = (getattr(settings, "VLM_PROVIDER", "") or "").strip().lower()
        self.api_key = (getattr(settings, "VLM_API_KEY", "") or "").strip()
        self.model = (getattr(settings, "VLM_MODEL", "") or "").strip()
        self.base_url = (getattr(settings, "VLM_BASE_URL", "") or "").strip()
        self.thinking = (getattr(settings, "VLM_THINKING", "") or "").strip().lower()
        self.timeout = float(timeout or getattr(settings, "ANALYSIS_TIMEOUT", 90))
        self.retries = int(getattr(settings, "VLM_MAX_RETRIES", 2))
        self.backoff = float(getattr(settings, "VLM_RETRY_BACKOFF", 2.0))
        self.coarse_max = int(getattr(settings, "VLM_COARSE_MAX_FRAMES", 14))
        self.fine_max = int(getattr(settings, "VLM_FINE_MAX_FRAMES", 18))
        self.fine_interval = float(getattr(settings, "VLM_FINE_INTERVAL", 1.0))
        self.image_width = int(getattr(settings, "VLM_IMAGE_WIDTH", 768))
        self.image_quality = int(getattr(settings, "VLM_IMAGE_QUALITY", 5))
        self.image_detail = (getattr(settings, "VLM_IMAGE_DETAIL", "auto") or "auto")
        self.hud_crops = bool(getattr(settings, "VLM_HUD_CROPS", False))
        self.pause_tolerance = float(getattr(settings, "VLM_PAUSE_TOLERANCE", 3.0))
        self.min_confidence = float(getattr(settings, "ANALYSIS_MIN_CONFIDENCE", 0.5))
        self.max_tokens = int(getattr(settings, "VLM_MAX_TOKENS", 1200))
        self.input_rate = float(getattr(settings, "VLM_INPUT_COST_PER_M", 2.50))
        self.output_rate = float(getattr(settings, "VLM_OUTPUT_COST_PER_M", 10.00))

        if self.provider not in {"anthropic", "openai", "deepseek"}:
            raise AnalyzerUnavailable(
                "VLM_PROVIDER must be 'openai', 'anthropic' or 'deepseek'."
            )
        if self.provider == "deepseek":
            # DeepSeek ships a documented default vision model and base URL.
            self.model = self.model or "deepseek-flash"
            self.base_url = self.base_url or "https://api.deepseek.com"
        if not self.api_key or not self.model:
            raise AnalyzerUnavailable(
                "Vision analysis is not configured. Set VLM_PROVIDER, VLM_API_KEY "
                "and VLM_MODEL (this feature never falls back to audio heuristics)."
            )
        if shutil.which("ffmpeg") is None:
            raise AnalyzerUnavailable("ffmpeg is required for vision analysis.")

    # ------------------------------------------------------------------ API
    def analyze(self, path, *, prediction, clip_start, clip_end, clip_id=None):
        if not path or not os.path.isfile(path):
            raise AnalyzerError("The clip file is missing or not readable.")

        duration = probe_duration(path, self.timeout)
        if not duration or duration <= 0.5:
            raise AnalyzerError("Could not read the clip duration (missing or corrupted video).")

        clip_start = max(0.0, float(clip_start))
        clip_end = min(float(clip_end), duration)
        prediction = min(max(float(prediction), clip_start + 0.2), clip_end - 0.2)
        if clip_end - clip_start < 2.0:
            raise AnalyzerError("Clip is too short to analyse meaningfully.")

        out_dir = (
            frame_lib.clip_frames_dir(clip_id)
            if clip_id
            else frame_lib.clip_frames_dir(f"_tmp-{int(time.time())}")
        )

        usage = {"input_tokens": 0, "output_tokens": 0}

        # ---- Stage A: coarse timeline ----
        coarse_times = frame_lib.sample_evenly(
            clip_start, clip_end, self.coarse_max, min_interval=2.0
        )
        coarse_records = frame_lib.extract_timeline(
            path,
            coarse_times,
            out_dir,
            prefix="coarse",
            width=self.image_width,
            quality=self.image_quality,
            timeout=self.timeout,
        )
        coarse_text, coarse_usage = self._call(
            [frame_lib.encode_image(r["path"]) for r in coarse_records],
            COARSE_PROMPT.format(frame_list=self._frame_list(coarse_records)),
        )
        _merge_usage(usage, coarse_usage)
        coarse = _parse_json_block(coarse_text)

        # ---- Stage B: fine timeline around the suspected clutch ----
        coarse_start = _num(coarse.get("clutch_start_timestamp"))
        coarse_end = _num(coarse.get("clutch_end_timestamp"))
        if coarse_start is None:
            fine_start = max(clip_start, prediction - 6.0)
            fine_end = clip_end
        else:
            fine_start = max(clip_start, coarse_start - 3.0)
            fine_end = min(clip_end, (coarse_end if coarse_end is not None else clip_end) + 3.0)
        fine_start = min(fine_start, prediction - 0.5)
        fine_end = max(fine_end, prediction + 1.0, fine_start + 2.0)

        fine_times = frame_lib.sample_interval(
            fine_start, fine_end, self.fine_interval, self.fine_max
        )
        # Always include the pause and the coarse boundaries for reference.
        extra = [prediction]
        for value in (coarse_start, coarse_end):
            if value is not None:
                extra.extend([value - 0.5, value, value + 0.5])
        fine_times = sorted(
            {round(max(clip_start, min(clip_end, t)), 3) for t in fine_times + extra}
        )
        if len(fine_times) > self.fine_max:
            step = len(fine_times) / self.fine_max
            fine_times = [fine_times[int(i * step)] for i in range(self.fine_max)]

        fine_records = frame_lib.extract_timeline(
            path,
            fine_times,
            out_dir,
            prefix="fine",
            width=self.image_width,
            quality=self.image_quality,
            timeout=self.timeout,
        )
        send_records = list(fine_records)
        if self.hud_crops:
            for record in fine_records[:6]:
                send_records.extend(
                    frame_lib.make_hud_crops(record, out_dir, timeout=self.timeout)
                )

        fine_text, fine_usage = self._call(
            [frame_lib.encode_image(r["path"]) for r in send_records],
            FINE_PROMPT.format(
                frame_list=self._frame_list(send_records),
                coarse_json=json.dumps(coarse, ensure_ascii=False)[:2000],
                prediction=prediction,
            ),
        )
        _merge_usage(usage, fine_usage)
        data = _parse_json_block(fine_text)

        # ---- Stage C: validation ----
        validation = validate_vision_payload(
            data,
            duration=duration,
            prediction=prediction,
            clip_start=clip_start,
            clip_end=clip_end,
            pause_tolerance=self.pause_tolerance,
            min_confidence=self.min_confidence,
        )
        normalized = validation["normalized"]
        if validation["blocking"]:
            raise AnalyzerError(
                "Vision analysis did not produce a usable window: "
                + "; ".join(validation["issues"][:4])
            )

        cost = self._cost(usage)
        all_records = coarse_records + send_records
        details = {
            "validation": validation,
            "usage": usage,
            "coarse": coarse,
            "raw": data,
            "frames": all_records,
            "frames_dir": str(out_dir),
            "provider": self.provider,
            "model": self.model,
        }
        frame_lib.write_manifest(out_dir, details)

        result = AnalysisResult(
            start=normalized["recommended_start_timestamp"],
            end=normalized["recommended_end_timestamp"],
            confidence=normalized["confidence"],
            reasoning=normalized["reasoning"] or "Vision model recommendation.",
            provider=f"vlm-{self.provider}-v{self.version}",
            model=self.model,
            metrics={
                "duration": round(duration, 2),
                "frames": len(all_records),
                "usage": usage,
                "frames_dir": str(out_dir),
                "issues": validation["issues"],
            },
            clutch_start=normalized["clutch_start_timestamp"],
            clutch_player=normalized["clutch_player"],
            opponent_count=normalized["opponent_count"],
            clutch_kills=normalized["clutch_kills_count"],
            clutch_failed=normalized["clutch_failed"],
            suggested_pause=normalized["suggested_pause_timestamp"],
            events=normalized["key_events"],
            evidence=normalized["visual_evidence"],
            needs_review=validation["needs_review"],
            cost_usd=cost,
            details=details,
        )
        return result

    # -------------------------------------------------------------- helpers
    @staticmethod
    def _frame_list(records):
        return "\n".join(
            f"Frame {index + 1}: t={record['timestamp']:.2f}s"
            for index, record in enumerate(records)
        )

    def _cost(self, usage):
        return round(
            usage["input_tokens"] / 1_000_000 * self.input_rate
            + usage["output_tokens"] / 1_000_000 * self.output_rate,
            4,
        )

    def _call(self, images, prompt):
        if self.provider == "anthropic":
            return self._call_anthropic(images, prompt)
        return self._call_openai(images, prompt)

    def _openai_url(self):
        """Resolve the OpenAI-compatible chat completions endpoint.

        OpenAI keeps its public endpoint when no base URL is set; DeepSeek uses
        its documented base; a custom base URL is joined with /chat/completions.
        """
        base = (self.base_url or "").rstrip("/")
        if self.provider == "deepseek":
            base = base or "https://api.deepseek.com"
        if base:
            return f"{base}/chat/completions"
        return OPENAI_URL

    def _call_openai(self, images, prompt):
        content = [{"type": "text", "text": prompt}]
        content.extend(
            {
                "type": "image_url",
                "image_url": {
                    "url": f"data:image/jpeg;base64,{image}",
                    "detail": self.image_detail,
                },
            }
            for image in images
        )
        payload = {
            "model": self.model,
            "max_tokens": self.max_tokens,
            "temperature": 0,
            "response_format": {"type": "json_object"},
            "messages": [{"role": "user", "content": content}],
        }
        if self.provider == "deepseek" and self.thinking in {"enabled", "disabled"}:
            payload["thinking"] = {"type": self.thinking}
        headers = {
            "content-type": "application/json",
            "authorization": f"Bearer {self.api_key}",
        }
        data = self._post_with_retry(self._openai_url(), payload, headers)
        try:
            text = data["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError):
            raise AnalyzerError("Unexpected OpenAI response shape.") from None
        usage = data.get("usage") or {}
        return text, {
            "input_tokens": int(usage.get("prompt_tokens") or 0),
            "output_tokens": int(usage.get("completion_tokens") or 0),
        }

    def _call_anthropic(self, images, prompt):
        content = [
            {
                "type": "image",
                "source": {
                    "type": "base64",
                    "media_type": "image/jpeg",
                    "data": image,
                },
            }
            for image in images
        ]
        content.append({"type": "text", "text": prompt})
        payload = {
            "model": self.model,
            "max_tokens": self.max_tokens,
            "temperature": 0,
            "messages": [{"role": "user", "content": content}],
        }
        headers = {
            "content-type": "application/json",
            "x-api-key": self.api_key,
            "anthropic-version": "2023-06-01",
        }
        data = self._post_with_retry(ANTHROPIC_URL, payload, headers)
        try:
            text = data["content"][0]["text"]
        except (KeyError, IndexError, TypeError):
            raise AnalyzerError("Unexpected Anthropic response shape.") from None
        usage = data.get("usage") or {}
        return text, {
            "input_tokens": int(usage.get("input_tokens") or 0),
            "output_tokens": int(usage.get("output_tokens") or 0),
        }

    def _post_with_retry(self, url, payload, headers):
        body = json.dumps(payload).encode("utf-8")
        last_error = None
        for attempt in range(self.retries + 1):
            request = urllib.request.Request(url, data=body, headers=headers, method="POST")
            try:
                with urllib.request.urlopen(request, timeout=self.timeout) as response:
                    return json.loads(response.read().decode("utf-8"))
            except urllib.error.HTTPError as exc:
                last_error = f"HTTP {exc.code}"
                if exc.code in {429, 500, 502, 503, 504} and attempt < self.retries:
                    time.sleep(self.backoff * (attempt + 1))
                    continue
                raise AnalyzerError(f"Vision API rejected the request ({last_error}).") from None
            except (urllib.error.URLError, TimeoutError) as exc:
                last_error = exc.__class__.__name__
                if attempt < self.retries:
                    time.sleep(self.backoff * (attempt + 1))
                    continue
                raise AnalyzerError(f"Vision API request failed: {last_error}.") from None
            except json.JSONDecodeError:
                raise AnalyzerError("Vision API returned invalid JSON.") from None
        raise AnalyzerError(f"Vision API request failed after retries ({last_error}).")


def _num(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _merge_usage(total, extra):
    total["input_tokens"] += int(extra.get("input_tokens") or 0)
    total["output_tokens"] += int(extra.get("output_tokens") or 0)


def _parse_json_block(text):
    if not text:
        raise AnalyzerError("The vision model returned an empty response.")
    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end == -1 or end <= start:
        raise AnalyzerError("The vision model response contained no JSON object.")
    try:
        return json.loads(text[start : end + 1])
    except json.JSONDecodeError:
        raise AnalyzerError("The vision model response was not valid JSON.") from None
