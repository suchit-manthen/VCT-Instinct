from django.conf import settings
from django.contrib import admin, messages
from django.core.exceptions import ValidationError
from django.shortcuts import get_object_or_404
from django.urls import path, reverse
from django.utils.html import format_html
from django.utils.safestring import mark_safe

from apps.clips import admin_preview
from apps.clips.analysis.services import (
    analyze_clip,
    apply_recommendation,
    mark_pending,
    reject_recommendation,
    revert_recommendation,
)
from apps.clips.models import Clip, ClipSubmission

ANALYSIS_READONLY = (
    "analysis_status",
    "recommendation_status",
    "needs_review",
    "analysis_provider",
    "analysis_model",
    "analysis_version",
    "clutch_player",
    "clutch_start_timestamp",
    "opponent_count",
    "clutch_kills",
    "clutch_failed",
    "suggested_pause_timestamp",
    "recommended_start_timestamp",
    "recommended_end_timestamp",
    "analysis_confidence",
    "analysis_cost_usd",
    "analysis_reasoning",
    "analysis_evidence",
    "analysis_events",
    "analysis_error",
    "analysis_completed_at",
    "analysis_frames_dir",
    "original_start_timestamp",
    "original_end_timestamp",
    "analysis_applied_at",
    "vision_summary",
)


@admin.register(Clip)
class ClipAdmin(admin.ModelAdmin):
    list_display = (
        "title",
        "game_mode",
        "difficulty",
        "correct_answer",
        "annotation_status",
        "is_published",
        "is_featured",
        "deleted_at",
        "created_at",
        "analysis_status",
        "recommendation_status",
        "needs_review",
        "clutch_kills",
        "confidence_display",
        "time_saved_display",
        "review_link",
    )
    list_filter = (
        "game_mode",
        "difficulty",
        "correct_answer",
        "annotation_status",
        "is_published",
        "deleted_at",
        "analysis_status",
        "recommendation_status",
        "needs_review",
        "clutch_failed",
        "analysis_provider",
    )
    search_fields = ("title", "description")
    readonly_fields = ("id", "created_at", "updated_at") + ANALYSIS_READONLY
    actions = (
        "analyze_selected",
        "reanalyze_selected",
        "approve_selected",
        "reject_selected",
        "revert_selected",
    )

    # --- custom URLs -----------------------------------------------------
    def get_urls(self):
        opts = self.model._meta
        prefix = f"{opts.app_label}_{opts.model_name}"
        custom = [
            path(
                "<path:object_id>/preview/",
                self.admin_site.admin_view(self.preview_view),
                name=f"{prefix}_preview",
            ),
            path(
                "<path:object_id>/frame/",
                self.admin_site.admin_view(self.frame_view),
                name=f"{prefix}_frame",
            ),
            path(
                "<path:object_id>/analysis-frame/",
                self.admin_site.admin_view(self.analysis_frame_view),
                name=f"{prefix}_analysis_frame",
            ),
            path(
                "<path:object_id>/action/",
                self.admin_site.admin_view(self.action_view),
                name=f"{prefix}_action",
            ),
        ]
        return custom + super().get_urls()

    def _clip(self, object_id):
        return get_object_or_404(Clip, pk=object_id)

    def preview_view(self, request, object_id):
        return admin_preview.preview(request, self._clip(object_id))

    def frame_view(self, request, object_id):
        return admin_preview.serve_frame(request, self._clip(object_id))

    def analysis_frame_view(self, request, object_id):
        return admin_preview.serve_analysis_frame(request, self._clip(object_id))

    def action_view(self, request, object_id):
        return admin_preview.preview_action(request, self._clip(object_id))

    # --- list helpers ----------------------------------------------------
    @admin.display(description="Trim review")
    def review_link(self, obj):
        if not obj.pk:
            return "—"
        url = reverse("admin:clips_clip_preview", args=[obj.pk])
        return format_html('<a href="{}">Open review</a>', url)

    @admin.display(description="Confidence")
    def confidence_display(self, obj):
        if obj.analysis_confidence is None:
            return "—"
        return f"{obj.analysis_confidence:.2f}"

    @admin.display(description="Time saved")
    def time_saved_display(self, obj):
        saved = obj.time_saved
        if saved is None:
            return "—"
        return f"{saved:.1f}s"

    @admin.display(description="Trim analysis")
    def analysis_summary(self, obj):
        if not obj or not obj.pk:
            return "Save the clip first."
        url = reverse("admin:clips_clip_preview", args=[obj.pk])
        parts = [
            format_html(
                '<a class="button" href="{}">Open trim review / preview</a>', url
            )
        ]
        if obj.has_pending_recommendation:
            parts.append(
                format_html(
                    "<p style='margin-top:8px'>Proposed: <b>{:.2f}s</b> → <b>{:.2f}s</b> "
                    "(saves {:.1f}s, confidence {}).</p>",
                    obj.recommended_start_timestamp,
                    obj.recommended_end_timestamp,
                    obj.time_saved or 0,
                    "—"
                    if obj.analysis_confidence is None
                    else f"{obj.analysis_confidence:.2f}",
                )
            )
        return mark_safe(" ".join(str(p) for p in parts))

    @admin.display(description="Vision analysis")
    def vision_summary(self, obj):
        if not obj or not obj.pk:
            return "Save the clip first."
        url = reverse("admin:clips_clip_preview", args=[obj.pk])
        rows = []
        if obj.clutch_player:
            rows.append(f"Player: {obj.clutch_player}")
        if obj.opponent_count is not None:
            rows.append(f"Opponents: {obj.opponent_count}")
        if obj.clutch_kills is not None:
            rows.append(f"Kills: {obj.clutch_kills}")
        if obj.clutch_failed is not None:
            rows.append("Outcome: failed" if obj.clutch_failed else "Outcome: succeeded")
        if obj.analysis_model:
            rows.append(f"Model: {obj.analysis_model}")
        if obj.analysis_cost_usd is not None:
            rows.append(f"Cost: ${obj.analysis_cost_usd}")
        if obj.needs_review:
            rows.append("Flagged for review")
        summary = " · ".join(rows) if rows else "No vision detail yet."
        return format_html(
            '<a class="button" href="{}">Open trim review / preview</a>'
            '<p style="margin-top:8px">{}</p>',
            url,
            summary,
        )

    # --- actions ---------------------------------------------------------
    def _filter_unprotected(self, request, queryset, action_label):
        protected_count = queryset.filter(
            annotation_status__in=Clip.PROTECTED_ANNOTATION_STATUSES
        ).count()
        if protected_count:
            self.message_user(
                request,
                f"Skipped {protected_count} human-reviewed/locked clip(s) during {action_label}.",
                messages.WARNING,
            )
        return queryset.exclude(
            annotation_status__in=Clip.PROTECTED_ANNOTATION_STATUSES
        )

    @admin.action(description="Analyze selected clips for a better trim window")
    def analyze_selected(self, request, queryset):
        eligible = self._filter_unprotected(request, queryset, "analysis")
        limit = int(getattr(settings, "ANALYSIS_INLINE_LIMIT", 3))
        total = eligible.count()
        if not total:
            return
        if total > limit:
            queued = mark_pending(eligible)
            self.message_user(
                request,
                f"Queued {queued} clip(s) for analysis. Run "
                f"`python manage.py analyze_clips --limit {queued}` to process them "
                f"without blocking the site (inline limit is {limit}).",
                messages.WARNING,
            )
            return

        completed = review = failed = 0
        for clip in eligible:
            result = analyze_clip(clip)
            status = result.get("status")
            if status == Clip.AnalysisStatus.COMPLETED:
                completed += 1
            elif status == Clip.AnalysisStatus.NEEDS_REVIEW:
                review += 1
            elif status == Clip.AnalysisStatus.PROCESSING:
                failed += 1
            else:
                failed += 1
        self.message_user(
            request,
            f"Analysis finished: {completed} completed, {review} need review, "
            f"{failed} skipped/failed. Recommendations are not applied until approved.",
            messages.SUCCESS if completed else messages.WARNING,
        )

    @admin.action(description="Reanalyze selected clips")
    def reanalyze_selected(self, request, queryset):
        return self.analyze_selected(request, queryset)

    @admin.action(description="Approve recommended trim for selected clips")
    def approve_selected(self, request, queryset):
        eligible = self._filter_unprotected(request, queryset, "bulk approve")
        approved = 0
        errors = []
        for clip in eligible:
            try:
                apply_recommendation(clip)
                approved += 1
            except ValidationError as exc:
                errors.append(f"{clip.title}: {'; '.join(exc.messages)}")
        if approved:
            self.message_user(
                request,
                f"Approved and applied {approved} recommendation(s).",
                messages.SUCCESS,
            )
        if errors:
            self.message_user(request, " | ".join(errors[:5]), messages.ERROR)

    @admin.action(description="Reject recommendation for selected clips")
    def reject_selected(self, request, queryset):
        rejected = 0
        errors = []
        for clip in queryset:
            try:
                reject_recommendation(clip)
                rejected += 1
            except ValidationError as exc:
                errors.append(f"{clip.title}: {'; '.join(exc.messages)}")
        if rejected:
            self.message_user(request, f"Rejected {rejected} recommendation(s).", messages.SUCCESS)
        if errors:
            self.message_user(request, " | ".join(errors[:5]), messages.ERROR)

    @admin.action(description="Revert applied trim for selected clips")
    def revert_selected(self, request, queryset):
        eligible = self._filter_unprotected(request, queryset, "bulk revert")
        reverted = 0
        errors = []
        for clip in eligible:
            try:
                revert_recommendation(clip)
                reverted += 1
            except ValidationError as exc:
                errors.append(f"{clip.title}: {'; '.join(exc.messages)}")
        if reverted:
            self.message_user(request, f"Reverted {reverted} clip(s) to original timestamps.", messages.SUCCESS)
        if errors:
            self.message_user(request, " | ".join(errors[:5]), messages.ERROR)


@admin.register(ClipSubmission)
class ClipSubmissionAdmin(admin.ModelAdmin):
    list_display = (
        "event",
        "match_label",
        "map_name",
        "round_number",
        "player",
        "scenario",
        "outcome",
        "status",
        "submitted_by",
        "created_at",
    )
    list_filter = ("status", "outcome")
    search_fields = ("event", "match_label", "player", "map_name", "notes")
    readonly_fields = ("id", "submitted_by", "created_at", "updated_at")
    actions = ("mark_approved", "mark_added", "mark_rejected")

    @admin.action(description="Mark selected suggestions as approved")
    def mark_approved(self, request, queryset):
        count = queryset.update(status=ClipSubmission.Status.APPROVED)
        self.message_user(request, f"Marked {count} suggestion(s) as approved.", messages.SUCCESS)

    @admin.action(description="Mark selected suggestions as added to library")
    def mark_added(self, request, queryset):
        count = queryset.update(status=ClipSubmission.Status.ADDED)
        self.message_user(request, f"Marked {count} suggestion(s) as added.", messages.SUCCESS)

    @admin.action(description="Mark selected suggestions as rejected")
    def mark_rejected(self, request, queryset):
        count = queryset.update(status=ClipSubmission.Status.REJECTED)
        self.message_user(request, f"Marked {count} suggestion(s) as rejected.", messages.SUCCESS)
