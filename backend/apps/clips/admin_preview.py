"""Staff-only clip trim preview and review actions for the Django admin."""

from __future__ import annotations

import os
import subprocess

from django.conf import settings
from django.contrib import messages
from django.core.exceptions import ValidationError
from django.http import FileResponse, Http404, HttpResponse, HttpResponseRedirect
from django.middleware.csrf import get_token
from django.urls import reverse
from django.utils.html import escape

from apps.clips.analysis.base import AnalyzerError, AnalyzerUnavailable
from apps.clips.analysis.services import (
    analyze_clip,
    apply_recommendation,
    materialize_video_path,
    reject_recommendation,
    revert_recommendation,
)


def _video_url(clip):
    try:
        return clip.video_asset.url
    except (ValueError, AttributeError):
        return None


def _frame_cache_path(clip, at):
    root = os.path.join(str(settings.MEDIA_ROOT), "previews")
    os.makedirs(root, exist_ok=True)
    return os.path.join(root, f"{clip.pk}-{int(round(max(0.0, at) * 10))}.jpg")


def _generate_frame(clip, at):
    src, temp = materialize_video_path(clip)
    out = _frame_cache_path(clip, at)
    if os.path.exists(out) and os.path.getsize(out) > 0:
        if temp:
            try:
                os.unlink(temp)
            except OSError:
                pass
        return out
    try:
        subprocess.run(
            [
                "ffmpeg", "-hide_banner", "-nostats", "-y",
                "-ss", f"{max(0.0, at):.3f}", "-i", src,
                "-frames:v", "1", "-vf", "scale=640:-2", "-q:v", "4", out,
            ],
            capture_output=True,
            text=True,
            timeout=float(getattr(settings, "ANALYSIS_TIMEOUT", 60)),
        )
    except (OSError, subprocess.SubprocessError):
        return None
    finally:
        if temp:
            try:
                os.unlink(temp)
            except OSError:
                pass
    if os.path.exists(out) and os.path.getsize(out) > 0:
        return out
    return None


def serve_frame(request, clip):
    try:
        at = float(request.GET.get("t", "0"))
    except (TypeError, ValueError):
        at = 0.0
    at = max(0.0, min(at, float(clip.end_timestamp)))
    try:
        path = _generate_frame(clip, at)
    except (AnalyzerError, AnalyzerUnavailable):
        raise Http404("Frame could not be generated.")
    if not path:
        raise Http404("Frame could not be generated.")
    return FileResponse(open(path, "rb"), content_type="image/jpeg")


def _analysis_frames_dir(clip):
    if not clip.analysis_frames_dir:
        return None
    root = os.path.abspath(str(settings.MEDIA_ROOT))
    target = os.path.abspath(
        os.path.join(root, clip.analysis_frames_dir.replace("/", os.sep))
    )
    if os.path.commonpath([root, target]) != root or not os.path.isdir(target):
        return None
    return target


def serve_analysis_frame(request, clip):
    """Serve a frame extracted during vision analysis (staff only)."""
    name = os.path.basename(request.GET.get("name", ""))
    directory = _analysis_frames_dir(clip)
    if not name or not directory:
        raise Http404("Frame not found.")
    path = os.path.abspath(os.path.join(directory, name))
    if os.path.dirname(path) != directory or not os.path.isfile(path):
        raise Http404("Frame not found.")
    return FileResponse(open(path, "rb"), content_type="image/jpeg")


def _analysis_frame_files(clip):
    directory = _analysis_frames_dir(clip)
    if not directory:
        return []
    try:
        names = sorted(
            name for name in os.listdir(directory) if name.lower().endswith(".jpg")
        )
    except OSError:
        return []
    return names


def _fmt(value):
    return "—" if value is None else f"{float(value):.2f}s"


def preview(request, clip):
    """Render the review page: original + recommended player and frame thumbnails."""
    token = get_token(request)
    video = _video_url(clip)
    poster = ""
    try:
        poster = clip.poster.url if clip.poster else ""
    except (ValueError, AttributeError):
        poster = ""

    rec_start = clip.recommended_start_timestamp
    rec_end = clip.recommended_end_timestamp
    has_rec = rec_start is not None and rec_end is not None
    frame_start = reverse("admin:clips_clip_frame", args=[clip.pk]) + f"?t={rec_start or 0}"
    frame_end = reverse("admin:clips_clip_frame", args=[clip.pk]) + f"?t={rec_end or clip.end_timestamp}"
    preview_url = reverse("admin:clips_clip_preview", args=[clip.pk])
    action_url = reverse("admin:clips_clip_action", args=[clip.pk])

    rec_player = ""
    if has_rec and video:
        rec_player = f"""
        <div class="panel">
          <h3>Recommended window ({rec_start:.2f}s → {rec_end:.2f}s)</h3>
          <video id="rec" controls preload="metadata" src="{escape(video)}" poster="{escape(poster)}"
                 style="width:100%;max-width:720px;background:#000"></video>
          <p class="muted">The player starts at {rec_start:.2f}s and pauses at {rec_end:.2f}s.</p>
        </div>
        <script>
          (function() {{
            var v = document.getElementById('rec');
            if (!v) return;
            var start = {float(rec_start)}, end = {float(rec_end)};
            v.addEventListener('loadedmetadata', function() {{ try {{ v.currentTime = start; }} catch (e) {{}} }});
            v.addEventListener('timeupdate', function() {{ if (v.currentTime >= end) {{ v.pause(); }} }});
          }})();
        </script>
        """

    def button(op, label, tone="default"):
        return (
            f'<button type="submit" name="op" value="{op}" class="btn {tone}">{escape(label)}</button>'
        )

    original = f"""
      <div class="panel">
        <h3>Original clip ({_fmt(clip.start_timestamp)} → {_fmt(clip.end_timestamp)})</h3>
        <video controls preload="metadata" src="{escape(video or '')}" poster="{escape(poster)}"
               style="width:100%;max-width:720px;background:#000"></video>
      </div>
    """

    thumbs = ""
    if has_rec:
        thumbs = f"""
        <div class="panel">
          <h3>Boundary frames</h3>
          <div class="thumbs">
            <figure><img src="{escape(frame_start)}" alt="Proposed start"><figcaption>Start @ {rec_start:.2f}s</figcaption></figure>
            <figure><img src="{escape(frame_end)}" alt="Proposed end"><figcaption>End @ {rec_end:.2f}s</figcaption></figure>
          </div>
        </div>
        """

    # --- vision analysis panel ---
    is_vision = (clip.analysis_provider or "").startswith("vlm")
    if clip.analysis_confidence is None:
        conf_label = "—"
    else:
        conf_label = f"{clip.analysis_confidence:.2f}" + (" (vision)" if is_vision else " (heuristic)")

    def vrow(label, value):
        return f"<tr><td>{escape(label)}</td><td colspan=\"2\">{escape(str(value))}</td></tr>"

    event_rows = "".join(
        f"<tr><td>{float(e.get('timestamp', 0)):.2f}s</td>"
        f"<td>{escape(str(e.get('type', '')))}</td>"
        f"<td>{escape(str(e.get('evidence', '')))}</td></tr>"
        for e in (clip.analysis_events or [])
        if isinstance(e, dict)
    )
    events_block = (
        f"<table><tr><th>Time</th><th>Event</th><th>Visual evidence</th></tr>{event_rows}</table>"
        if event_rows
        else '<p class="muted">No key events recorded.</p>'
    )
    evidence_items = "".join(
        f"<li>{escape(str(item))}</li>"
        for item in (clip.analysis_evidence or [])
        if item
    )
    evidence_block = (
        f"<ul>{evidence_items}</ul>" if evidence_items else '<p class="muted">No evidence recorded.</p>'
    )

    frame_base = reverse("admin:clips_clip_analysis_frame", args=[clip.pk])
    from urllib.parse import quote

    gallery_items = "".join(
        f'<figure><a href="{escape(frame_base)}?name={escape(quote(name))}" target="_blank">'
        f'<img src="{escape(frame_base)}?name={escape(quote(name))}" alt="{escape(name)}"></a>'
        f"<figcaption>{escape(name)}</figcaption></figure>"
        for name in _analysis_frame_files(clip)[:30]
    )
    gallery_block = (
        f'<div class="thumbs">{gallery_items}</div>'
        if gallery_items
        else '<p class="muted">No extracted frames stored for this clip.</p>'
    )

    vision_panel = f"""
    <div class="panel">
      <h3>Vision analysis {"· flagged for review" if clip.needs_review else ""}</h3>
      <table>
        {vrow("Provider", clip.analysis_provider or "—")}
        {vrow("Model", clip.analysis_model or "—")}
        {vrow("Clutch player", clip.clutch_player or "—")}
        {vrow("Clutch start", _fmt(clip.clutch_start_timestamp))}
        {vrow("Opponents at clutch", "—" if clip.opponent_count is None else clip.opponent_count)}
        {vrow("Kills by clutcher", "—" if clip.clutch_kills is None else clip.clutch_kills)}
        {vrow("Clutch failed", "—" if clip.clutch_failed is None else ("yes" if clip.clutch_failed else "no"))}
        {vrow("Suggested pause", _fmt(clip.suggested_pause_timestamp))}
        {vrow("Confidence", conf_label)}
        {vrow("API cost", "—" if clip.analysis_cost_usd is None else f"${clip.analysis_cost_usd}")}
      </table>
    </div>
    <div class="panel"><h3>Key events</h3>{events_block}</div>
    <div class="panel"><h3>Visual evidence</h3>{evidence_block}</div>
    <div class="panel"><h3>Extracted frames</h3>{gallery_block}</div>
    """

    html = f"""<!doctype html>
<html><head><meta charset="utf-8"><title>Trim review · {escape(clip.title)}</title>
<style>
 body {{ font-family: system-ui, sans-serif; margin: 0; background:#0b0f14; color:#e8eef5; }}
 .wrap {{ max-width: 860px; margin: 0 auto; padding: 24px; }}
 h1 {{ font-size: 20px; margin: 0 0 4px; }}
 .muted {{ color:#8b9bb0; font-size: 13px; }}
 .panel {{ border:1px solid #1f2a36; border-radius:10px; padding:16px; margin:16px 0; background:#101821; }}
 h3 {{ margin:0 0 10px; font-size:15px; }}
 table {{ border-collapse: collapse; width:100%; }}
 td, th {{ text-align:left; padding:6px 10px; border-bottom:1px solid #1f2a36; font-size:13px; }}
 .grid {{ display:grid; grid-template-columns:repeat(2,1fr); gap:10px; }}
 .thumbs {{ display:flex; gap:16px; flex-wrap:wrap; }}
 figure {{ margin:0; }}
 img {{ max-width:320px; border:1px solid #1f2a36; border-radius:6px; }}
 .btn {{ padding:9px 16px; border-radius:6px; border:1px solid #2b3b4d; background:#16212d; color:#e8eef5; cursor:pointer; margin-right:8px; }}
 .btn.primary {{ background:#1f7a4d; border-color:#2dffa3; }}
 .btn.danger {{ background:#5a2230; border-color:#ff5a76; }}
 .badge {{ display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; border:1px solid #2b3b4d; }}
 .flashes div {{ padding:8px 12px; border-radius:6px; margin:6px 0; background:#16212d; border:1px solid #2b3b4d; }}
 .flash-success {{ border-color:#2dffa3 !important; }}
 .flash-error {{ border-color:#ff5a76 !important; }}
 code {{ background:#0b0f14; padding:1px 5px; border-radius:4px; }}
</style></head>
<body><div class="wrap">
  <h1>{escape(clip.title)}</h1>
  <p class="muted">Outcome: <b>{escape(clip.correct_answer)}</b> · pause at {_fmt(clip.prediction_timestamp)} ·
     analysis: <span class="badge">{escape(clip.analysis_status)}</span>
     recommendation: <span class="badge">{escape(clip.recommendation_status)}</span></p>

  <div class="flashes">
    {''.join(f'<div class="flash-{escape(m.level_tag)}">{escape(m.message)}</div>' for m in messages.get_messages(request))}
  </div>

  <div class="panel">
    <h3>Recommendation</h3>
    <table>
      <tr><th>Field</th><th>Current</th><th>Recommended</th></tr>
      <tr><td>Start</td><td>{_fmt(clip.start_timestamp)}</td><td>{_fmt(rec_start)}</td></tr>
      <tr><td>End</td><td>{_fmt(clip.end_timestamp)}</td><td>{_fmt(rec_end)}</td></tr>
      <tr><td>Duration</td><td>{_fmt(clip.duration)}</td><td>{_fmt(clip.recommended_duration)}</td></tr>
      <tr><td>Time saved</td><td colspan="2">{_fmt(clip.time_saved)}</td></tr>
      <tr><td>Confidence</td><td colspan="2">{conf_label}</td></tr>
      <tr><td>Provider</td><td colspan="2">{escape(clip.analysis_provider or '—')}</td></tr>
      <tr><td>Reasoning</td><td colspan="2">{escape(clip.analysis_reasoning or '—')}</td></tr>
      <tr><td>Error</td><td colspan="2">{escape(clip.analysis_error or '—')}</td></tr>
    </table>
  </div>

  {vision_panel}

  <form method="post" action="{escape(action_url)}">
    <input type="hidden" name="csrfmiddlewaretoken" value="{escape(token)}">
    <div class="panel">
      <h3>Review actions</h3>
      {button('approve', 'Approve recommended trim', 'primary') if has_rec else ''}
      {button('reject', 'Reject recommendation', 'danger') if has_rec else ''}
      {button('revert', 'Revert to original', 'danger') if clip.can_revert else ''}
      {button('analyze', 'Reanalyze clip', 'default')}
      <p class="muted" style="margin-top:10px">Approving updates the timestamps the website plays.
         The original media and timestamps are preserved for revert.</p>
    </div>
  </form>

  {original}
  {rec_player}
  {thumbs}

  <p><a href="{escape(preview_url)}">Refresh</a> ·
     <a href="{reverse('admin:clips_clip_change', args=[clip.pk])}">Edit timestamps manually</a> ·
     <a href="{reverse('admin:clips_clip_changelist')}">Back to clips</a></p>
</div></body></html>"""
    return HttpResponse(html)


def preview_action(request, clip):
    if request.method != "POST":
        return HttpResponseRedirect(reverse("admin:clips_clip_preview", args=[clip.pk]))

    op = request.POST.get("op", "")
    try:
        if op == "approve":
            apply_recommendation(clip)
            messages.success(request, "Recommendation approved and applied.")
        elif op == "reject":
            reject_recommendation(clip)
            messages.success(request, "Recommendation rejected. Timestamps unchanged.")
        elif op == "revert":
            revert_recommendation(clip)
            messages.success(request, "Timestamps reverted to the original.")
        elif op == "analyze":
            result = analyze_clip(clip, provider=request.GET.get("provider") or None)
            if result.get("status") == "failed":
                messages.error(request, f"Analysis failed: {result.get('detail', '')}")
            else:
                messages.success(request, f"Analysis complete: {result.get('status')}.")
        else:
            messages.error(request, "Unknown action.")
    except ValidationError as exc:
        messages.error(request, "; ".join(exc.messages))
    except Exception as exc:  # noqa: BLE001 - never 500 the admin action
        messages.error(request, f"Action failed ({exc.__class__.__name__}).")

    return HttpResponseRedirect(reverse("admin:clips_clip_preview", args=[clip.pk]))
