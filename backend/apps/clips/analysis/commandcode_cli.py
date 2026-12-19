"""Vision analysis through the local, authenticated Command Code CLI.

Two modes:
- two-pass (default): a small coarse timeline locates the clutch window, then a
  compact fine timeline refines it.
- single-pass (opt-in): one CLI run over a window suggested by the free local
  ffmpeg heuristic.

Token-cost controls: the prompt forces batched ``read_file`` calls and JSON-only
output, turns are capped, reasoning effort is configurable, optional contact
sheets reduce image count, and token usage (including cache reads) is recorded
and priced. The subprocess uses an argument array, ``shell=False`` and never
``--yolo``.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import time

from django.conf import settings

from . import frames as frame_lib
from .base import AnalysisResult, AnalyzerError, AnalyzerUnavailable
from .local import LocalSignalAnalyzer, probe_duration
from .validation import validate_vision_payload
from .vlm import _parse_json_block

_READ_INSTRUCTION = (
    "Read the images with the read_file tool: make AT MOST TWO read_file calls and "
    "pass ALL of the paths below together in the `paths` array. Do not read files "
    "one by one, do not re-read files, do not modify files, and do not run shell "
    "commands. Then answer in a single message."
)

CLI_COARSE_PROMPT = """\
You are analysing a VALORANT round from a short timeline of frames.

{read_instruction}

Frames:
{frame_list}

This dataset contains FAILED 1vN clutches: the lone surviving player gets at \
least one kill but ultimately loses the round. Read the HUD: alive/dead player \
portraits and team counts, kill feed (top-right), spike status and round timer, \
first-person vs observer camera.

First pass: identify whose perspective is shown, the approximate moment the \
player becomes the last surviving teammate, how many opponents remain, whether \
it is a genuine 1vN (at least 2 opponents) that ultimately fails, and an \
approximate clutch start and end timestamp.

Return ONLY a single JSON object (no prose, no markdown fences):
{{"clutch_player": <string|null>, "clutch_start_timestamp": <seconds|null>, \
"clutch_end_timestamp": <seconds|null>, "opponent_count": <integer|null>, \
"clutch_failed": <true|false|null>, "confidence": <0..1>, \
"needs_review": <true|false>, "reasoning": "<one or two sentences>"}}

Only use timestamps that appear on the frames. If unsure, use null and set \
needs_review true. Never invent players, kills or outcomes.
"""

CLI_FINE_PROMPT = """\
You are refining a VALORANT failed-1vN-clutch analysis with a denser frame set.

{read_instruction}

Frames:
{frame_list}

First-pass digest: {coarse_digest}

The clip is a FAILED 1vN clutch: one player is left alive, kills at least one \
opponent, then loses the round. Using the HUD, determine the exact sequence.

Return ONLY a single JSON object (no prose, no markdown fences) with this schema:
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

Rules: recommended_start shortly before the clutch (1-3s context) and before \
the pause at {prediction:.2f}s; recommended_end after the final elimination plus \
~1-2s and after the pause; include every kill by the clutching player; cite only \
timestamps shown on frames; if evidence is insufficient set needs_review true.
"""

CLI_SINGLE_PROMPT = """\
You are analysing a VALORANT failed-1vN-clutch clip from a timeline of frames.

{read_instruction}

Frames:
{frame_list}

The clip is a FAILED 1vN clutch: one player is left alive, kills at least one \
opponent, then loses the round. Using the HUD first determine the exact sequence, \
then propose the trim. The game's prediction pause is at {prediction:.2f}s.

Return ONLY a single JSON object (no prose, no markdown fences) with this schema:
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

Rules: recommended_start shortly before the clutch (1-3s context) and before \
{prediction:.2f}s; recommended_end after the final elimination plus ~1-2s and \
after {prediction:.2f}s; include every kill by the clutching player; cite only \
timestamps shown on frames; if evidence is insufficient set needs_review true.
"""

_EXIT_MESSAGES = {
    3: "Command Code is not authenticated. Run `cmdc login` on this machine.",
    4: "Command Code denied a required permission.",
    5: "Command Code rate limit exceeded; retry later.",
    6: "Command Code network failure.",
    7: "Command Code server error (5xx).",
    8: "Command Code hit the max-turns limit before answering.",
    9: "Command Code model produced no response.",
    10: "Insufficient Command Code credits for this run.",
    130: "Command Code run was interrupted.",
}


def _resolve_binary(configured):
    if configured:
        resolved = shutil.which(configured) or configured
    else:
        candidate = "cmdc" if os.name == "nt" else "cmd"
        resolved = shutil.which(candidate)
        if not resolved:
            raise AnalyzerUnavailable(
                "The Command Code CLI was not found on PATH. Install it with "
                "`npm i -g command-code` and run `cmdc login`."
            )
    if not resolved or not os.path.exists(resolved):
        raise AnalyzerUnavailable(
            "The Command Code CLI executable could not be resolved."
        )
    return resolved


def _as_int(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


class CommandCodeCLIAnalyzer:
    name = "commandcode-cli"
    version = "2"

    def __init__(self, timeout=None):
        self.binary = _resolve_binary(
            getattr(settings, "COMMANDCODE_CLI_BIN", "") or ""
        )
        self.model = getattr(
            settings, "COMMANDCODE_CLI_MODEL", "deepseek/deepseek-v4.1-flash"
        )
        self.timeout = float(
            timeout or getattr(settings, "COMMANDCODE_CLI_TIMEOUT", 300)
        )
        self.max_turns = int(getattr(settings, "COMMANDCODE_CLI_MAX_TURNS", 6))
        self.effort = (getattr(settings, "COMMANDCODE_CLI_EFFORT", "low") or "").strip()
        self.single_pass = bool(getattr(settings, "COMMANDCODE_CLI_SINGLE_PASS", False))
        self.coarse_frames = int(getattr(settings, "COMMANDCODE_CLI_COARSE_FRAMES", 6))
        self.fine_frames = int(getattr(settings, "COMMANDCODE_CLI_FINE_FRAMES", 8))
        self.single_frames = int(getattr(settings, "COMMANDCODE_CLI_SINGLE_FRAMES", 10))
        self.montage = bool(getattr(settings, "COMMANDCODE_CLI_MONTAGE", False))
        self.no_skills = bool(getattr(settings, "COMMANDCODE_CLI_NO_SKILLS", True))
        self.safe_mode = bool(getattr(settings, "COMMANDCODE_CLI_SAFE_MODE", True))
        self.cwd = getattr(settings, "COMMANDCODE_CLI_CWD", "") or str(
            settings.BASE_DIR.parent
        )
        self.add_dir = getattr(settings, "COMMANDCODE_CLI_ADD_DIR", "") or ""
        self.input_rate = float(
            getattr(settings, "COMMANDCODE_CLI_INPUT_COST_PER_M", 0.15)
        )
        self.output_rate = float(
            getattr(settings, "COMMANDCODE_CLI_OUTPUT_COST_PER_M", 0.60)
        )
        self.cache_read_rate = float(
            getattr(settings, "COMMANDCODE_CLI_CACHE_READ_COST_PER_M", 0.003)
        )

        self.fine_interval = float(getattr(settings, "VLM_FINE_INTERVAL", 1.0))
        self.image_width = int(getattr(settings, "VLM_IMAGE_WIDTH", 768))
        self.image_quality = int(getattr(settings, "VLM_IMAGE_QUALITY", 5))
        self.hud_crops = bool(getattr(settings, "VLM_HUD_CROPS", False))
        self.pause_tolerance = float(getattr(settings, "VLM_PAUSE_TOLERANCE", 3.0))
        self.min_confidence = float(getattr(settings, "ANALYSIS_MIN_CONFIDENCE", 0.5))

    # ------------------------------------------------------------------ public
    def analyze(self, path, *, prediction, clip_start, clip_end, clip_id=None):
        if not path or not os.path.isfile(path):
            raise AnalyzerError("The clip file is missing or not readable.")

        duration = probe_duration(path, self.timeout)
        if not duration or duration <= 0.5:
            raise AnalyzerError(
                "Could not read the clip duration (missing or corrupted video)."
            )

        clip_start = max(0.0, float(clip_start))
        clip_end = min(float(clip_end), duration)
        prediction = min(max(float(prediction), clip_start + 0.2), clip_end - 0.2)
        if clip_end - clip_start < 2.0:
            raise AnalyzerError("Clip is too short to analyse meaningfully.")

        out_dir = (
            frame_lib.clip_frames_dir(clip_id)
            if clip_id
            else frame_lib.clip_frames_dir(f"_cli-{int(time.time())}")
        )
        state = {"usage": self._empty_usage(), "ms": 0, "results": [], "stderr": [], "events": []}

        if self.single_pass:
            return self._analyze_single(
                path, prediction, clip_start, clip_end, duration, out_dir, state
            )
        return self._analyze_two_pass(
            path, prediction, clip_start, clip_end, duration, out_dir, state
        )

    # ------------------------------------------------------------- two-pass
    def _analyze_two_pass(
        self, path, prediction, clip_start, clip_end, duration, out_dir, state
    ):
        coarse_times = frame_lib.dedupe_times(
            frame_lib.sample_evenly(
                clip_start, clip_end, self.coarse_frames, min_interval=2.0
            )
        )
        coarse_records = frame_lib.extract_timeline(
            path, coarse_times, out_dir, prefix="coarse",
            width=self.image_width, quality=self.image_quality, timeout=self.timeout,
        )
        coarse_prompt = CLI_COARSE_PROMPT.format(
            read_instruction=_READ_INSTRUCTION,
            frame_list=self._frame_list(coarse_records),
        )
        text = self._run_stateful(coarse_prompt, state)
        coarse = _parse_json_block(text)
        if not isinstance(coarse, dict):
            raise AnalyzerError("The vision model returned a non-object first pass.")

        coarse_start = _number(coarse.get("clutch_start_timestamp"))
        coarse_end = _number(coarse.get("clutch_end_timestamp"))
        if coarse_start is None:
            fine_start = max(clip_start, prediction - 6.0)
            fine_end = clip_end
        else:
            fine_start = max(clip_start, coarse_start - 3.0)
            fine_end = min(clip_end, (coarse_end if coarse_end is not None else clip_end) + 3.0)
        fine_start = min(fine_start, prediction - 0.5)
        fine_end = max(fine_end, prediction + 1.0, fine_start + 2.0)

        fine_times = frame_lib.sample_interval(
            fine_start, fine_end, self.fine_interval, self.fine_frames
        )
        extra = [prediction]
        for value in (coarse_start, coarse_end):
            if value is not None:
                extra.extend([value - 0.5, value, value + 0.5])
        fine_times = frame_lib.dedupe_times(fine_times + extra)
        if len(fine_times) > self.fine_frames:
            step = len(fine_times) / self.fine_frames
            fine_times = [fine_times[int(i * step)] for i in range(self.fine_frames)]

        fine_records = frame_lib.extract_timeline(
            path, fine_times, out_dir, prefix="fine",
            width=self.image_width, quality=self.image_quality, timeout=self.timeout,
        )
        send_records = self._prepare_send_records(fine_records, out_dir)
        fine_prompt = CLI_FINE_PROMPT.format(
            read_instruction=_READ_INSTRUCTION,
            frame_list=self._frame_list(send_records),
            coarse_digest=json.dumps(self._coarse_digest(coarse), ensure_ascii=False),
            prediction=prediction,
        )
        text = self._run_stateful(fine_prompt, state)
        data = _parse_json_block(text)
        return self._finalize(
            data=data, coarse=coarse, records=coarse_records + send_records,
            state=state, duration=duration, prediction=prediction,
            clip_start=clip_start, clip_end=clip_end, out_dir=out_dir,
            mode="two-pass",
        )

    # ------------------------------------------------------------ single-pass
    def _analyze_single(
        self, path, prediction, clip_start, clip_end, duration, out_dir, state
    ):
        window_start = max(clip_start, prediction - 8.0)
        window_end = min(clip_end, prediction + 10.0)
        hint = None
        try:
            hint = LocalSignalAnalyzer(self.timeout).analyze(
                path, prediction=prediction, clip_start=clip_start, clip_end=clip_end
            )
            window_start = max(clip_start, hint.start - 3.0)
            window_end = min(clip_end, hint.end + 3.0)
        except Exception:  # noqa: BLE001 - heuristic is only a window hint
            hint = None

        times = frame_lib.sample_interval(
            window_start, window_end, self.fine_interval, self.single_frames
        )
        times = frame_lib.dedupe_times(times + [prediction])
        if len(times) > self.single_frames:
            step = len(times) / self.single_frames
            times = [times[int(i * step)] for i in range(self.single_frames)]

        records = frame_lib.extract_timeline(
            path, times, out_dir, prefix="single",
            width=self.image_width, quality=self.image_quality, timeout=self.timeout,
        )
        send_records = self._prepare_send_records(records, out_dir)
        prompt = CLI_SINGLE_PROMPT.format(
            read_instruction=_READ_INSTRUCTION,
            frame_list=self._frame_list(send_records),
            prediction=prediction,
        )
        text = self._run_stateful(prompt, state)
        data = _parse_json_block(text)
        return self._finalize(
            data=data, coarse=None, records=send_records, state=state,
            duration=duration, prediction=prediction, clip_start=clip_start,
            clip_end=clip_end, out_dir=out_dir, mode="single-pass",
            extra={"window": [round(window_start, 2), round(window_end, 2)],
                   "heuristic": (hint.reasoning if hint else None)},
        )

    # ---------------------------------------------------------------- shared
    def _run_stateful(self, prompt, state):
        text, usage, duration, result, stderr, events = self._invoke(prompt)
        self._add_usage(state["usage"], usage)
        state["ms"] += duration
        state["results"].append(result)
        state["events"].append(events)
        if stderr:
            state["stderr"].append(stderr)
        return text

    def _finalize(
        self, *, data, coarse, records, state, duration, prediction,
        clip_start, clip_end, out_dir, mode, extra=None,
    ):
        validation = validate_vision_payload(
            data, duration=duration, prediction=prediction,
            clip_start=clip_start, clip_end=clip_end,
            pause_tolerance=self.pause_tolerance, min_confidence=self.min_confidence,
        )
        normalized = validation["normalized"]
        if validation["blocking"]:
            raise AnalyzerError(
                "Vision analysis did not produce a usable window: "
                + "; ".join(validation["issues"][:4])
            )

        usage = state["usage"]
        cost = self._cost(usage)
        event_totals = self._merge_events(state["events"])
        details = {
            "mode": mode,
            "validation": validation,
            "usage": usage,
            "per_pass_usage": [r.get("usage") for r in state["results"]],
            "duration_ms": state["ms"],
            "events": event_totals,
            "coarse": coarse,
            "raw": data,
            "frames": records,
            "frames_dir": str(out_dir),
            "commands": self._command_summary(),
            "cli_results": state["results"],
            "stderr": ("\n".join(state["stderr"]))[:4000],
            "provider": "commandcode-cli",
            "model": self.model,
        }
        if extra:
            details.update(extra)
        frame_lib.write_manifest(out_dir, details)

        return AnalysisResult(
            start=normalized["recommended_start_timestamp"],
            end=normalized["recommended_end_timestamp"],
            confidence=normalized["confidence"],
            reasoning=normalized["reasoning"] or "Command Code CLI recommendation.",
            provider=f"{self.name}-v{self.version}",
            model=self.model,
            metrics={
                "duration": round(duration, 2),
                "frames": len(records),
                "usage": usage,
                "duration_ms": state["ms"],
                "mode": mode,
                "turns": event_totals["total"],
                "tool_calls": event_totals["tool_calls"],
                "frames_dir": str(out_dir),
                "issues": validation["issues"],
                "cli_commands": self._command_summary(),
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

    def _prepare_send_records(self, records, out_dir):
        if self.montage:
            return frame_lib.build_contact_sheets(
                records, out_dir, prefix="sheet", cell_width=self.image_width
            )
        send_records = list(records)
        if self.hud_crops:
            for record in records[:6]:
                send_records.extend(
                    frame_lib.make_hud_crops(record, out_dir, timeout=self.timeout)
                )
        return send_records

    @staticmethod
    def _coarse_digest(coarse):
        keys = (
            "clutch_player", "clutch_start_timestamp", "clutch_end_timestamp",
            "opponent_count", "clutch_failed", "confidence", "reasoning",
        )
        return {key: coarse.get(key) for key in keys if coarse.get(key) is not None}

    @staticmethod
    def _frame_list(records):
        lines = []
        for index, record in enumerate(records):
            if record.get("timestamps"):
                cells = ", ".join(f"t={t:.2f}s" for t in record["timestamps"])
                lines.append(
                    f"Frame {index + 1} (contact sheet): cells {cells} -> {record['path']}"
                )
            else:
                lines.append(
                    f"Frame {index + 1}: t={record['timestamp']:.2f}s -> {record['path']}"
                )
        return "\n".join(lines)

    # ------------------------------------------------------------- CLI plumbing
    def build_argv(self):
        """Argument array for the headless CLI (prompt is delivered via stdin)."""
        argv = [
            self.binary,
            "-p",
            "-m",
            self.model,
            "--output-format",
            "json",
            "--max-turns",
            str(self.max_turns),
            "--no-session",
            "--skip-onboarding",
        ]
        if self.effort:
            argv.extend(["--effort", self.effort])
        if self.no_skills:
            argv.append("--no-skills")
        if self.safe_mode:
            argv.append("--safe-mode")
        add_dir = self._add_dir()
        if add_dir:
            argv.extend(["--add-dir", add_dir])
        return argv

    def _invoke(self, prompt):
        argv = self.build_argv()
        started = time.monotonic()
        try:
            proc = subprocess.run(
                argv,
                shell=False,
                input=prompt,
                capture_output=True,
                text=True,
                timeout=self.timeout,
                cwd=self.cwd,
            )
        except subprocess.TimeoutExpired:
            raise AnalyzerError(
                f"Command Code CLI timed out after {self.timeout:.0f}s."
            ) from None
        except OSError as exc:
            raise AnalyzerError(
                f"Command Code CLI could not start: {exc.__class__.__name__}."
            ) from None

        elapsed_ms = int((time.monotonic() - started) * 1000)
        result, events = self._parse_stream(proc.stdout)

        if proc.returncode != 0:
            message = _EXIT_MESSAGES.get(
                proc.returncode, f"Command Code CLI failed (exit {proc.returncode})."
            )
            detail = (proc.stderr or "").strip()[:500]
            raise AnalyzerError(f"{message} {detail}".strip())

        if result is None:
            raise AnalyzerError("Command Code CLI returned no result line.")
        if result.get("subtype") == "error":
            raise AnalyzerError(
                "Command Code CLI reported an error: "
                + str(result.get("error") or "unknown error")[:500]
            )

        final_text = result.get("finalText") or ""
        usage = self._normalize_usage(result.get("usage") or {})
        duration_ms = _as_int(result.get("durationMs")) or elapsed_ms
        return final_text, usage, duration_ms, result, proc.stderr, events

    @staticmethod
    def _parse_stream(stdout):
        result = None
        events = {"total": 0, "by_type": {}, "tool_calls": 0, "tools": {}}
        for line in (stdout or "").splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                obj = json.loads(line)
            except json.JSONDecodeError:
                continue
            if not isinstance(obj, dict):
                continue
            if obj.get("type") == "result":
                result = obj
                continue
            if obj.get("type") == "event":
                event = obj.get("event") or {}
                events["total"] += 1
                kind = str(event.get("type") or "unknown")
                events["by_type"][kind] = events["by_type"].get(kind, 0) + 1
                if kind == "tool_running":
                    events["tool_calls"] += 1
                    name = str(event.get("toolName") or "unknown")
                    events["tools"][name] = events["tools"].get(name, 0) + 1
        return result, events

    @staticmethod
    def _merge_events(event_list):
        merged = {"total": 0, "by_type": {}, "tool_calls": 0, "tools": {}}
        for events in event_list:
            merged["total"] += events.get("total", 0)
            merged["tool_calls"] += events.get("tool_calls", 0)
            for key, value in (events.get("by_type") or {}).items():
                merged["by_type"][key] = merged["by_type"].get(key, 0) + value
            for key, value in (events.get("tools") or {}).items():
                merged["tools"][key] = merged["tools"].get(key, 0) + value
        return merged

    @staticmethod
    def _empty_usage():
        return {
            "input_tokens": 0,
            "output_tokens": 0,
            "cache_read_tokens": 0,
            "cache_write_tokens": 0,
        }

    @staticmethod
    def _normalize_usage(raw):
        def pick(*keys):
            for key in keys:
                value = raw.get(key)
                if isinstance(value, (int, float)) and not isinstance(value, bool):
                    return int(value)
            return 0

        return {
            "input_tokens": pick(
                "input_tokens", "inputTokens", "prompt_tokens", "promptTokens", "input"
            ),
            "output_tokens": pick(
                "output_tokens", "outputTokens", "completion_tokens",
                "completionTokens", "output",
            ),
            "cache_read_tokens": pick(
                "cache_read_tokens", "cacheReadTokens", "cache_read_input_tokens"
            ),
            "cache_write_tokens": pick(
                "cache_write_tokens", "cacheWriteTokens", "cache_creation_input_tokens"
            ),
        }

    @staticmethod
    def _add_usage(total, usage):
        for key in total:
            total[key] += int(usage.get(key) or 0)

    def _cost(self, usage):
        return round(
            usage["input_tokens"] / 1_000_000 * self.input_rate
            + usage["cache_read_tokens"] / 1_000_000 * self.cache_read_rate
            + usage["output_tokens"] / 1_000_000 * self.output_rate,
            4,
        )

    def _add_dir(self):
        if self.add_dir:
            return self.add_dir
        try:
            media_root = os.path.abspath(str(settings.MEDIA_ROOT))
            cwd = os.path.abspath(self.cwd)
            if os.path.commonpath([media_root, cwd]) == cwd:
                return ""
            return media_root
        except (ValueError, OSError):
            return ""

    def _command_summary(self):
        return [
            arg if arg != "-p" else "-p <stdin prompt>" for arg in self.build_argv()
        ]


def _number(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None
