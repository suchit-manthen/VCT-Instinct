import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckSquare,
  Eye,
  Film,
  Flag,
  Pencil,
  Plus,
  Search,
  Trash2,
  UploadCloud,
  Volume2,
} from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../providers/ToastProvider";
import { cn, formatDate, formatNumber } from "../../lib/utils";
import { DifficultyBadge } from "../../components/Badges";
import { Modal } from "../../components/Modal";
import { EmptyState, ErrorState, LoadingState, Spinner } from "../../components/States";
import { ClipFormModal } from "./ClipFormModal";
import { DraftReviewModal } from "./DraftReviewModal";

export function ClipsPanel() {
  const queryClient = useQueryClient();
  const { push } = useToast();
  const [search, setSearch] = useState("");
  const [modeFilter, setModeFilter] = useState("");
  const [stateFilter, setStateFilter] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editClip, setEditClip] = useState(null);
  const [previewClip, setPreviewClip] = useState(null);
  const [deleteClip, setDeleteClip] = useState(null);
  const [reviewOpen, setReviewOpen] = useState(false);

  const clipsQuery = useQuery({
    queryKey: ["admin", "clips"],
    queryFn: () => api("/api/admin/clips/"),
    staleTime: 15_000,
  });
  const gamesQuery = useQuery({
    queryKey: ["admin", "games"],
    queryFn: () => api("/api/admin/games/"),
    staleTime: 60_000,
  });

  const clips = clipsQuery.data || [];
  const games = gamesQuery.data || [];
  const publishedClips = useMemo(() => clips.filter((clip) => clip.is_published), [clips]);
  const draftClips = useMemo(() => clips.filter((clip) => !clip.is_published), [clips]);
  const posCount = useMemo(
    () => publishedClips.filter((clip) => clip.correct_answer === "positive").length,
    [publishedClips],
  );
  const negCount = useMemo(
    () => publishedClips.filter((clip) => clip.correct_answer === "negative").length,
    [publishedClips],
  );
  const posPct = publishedClips.length ? Math.round((posCount / publishedClips.length) * 100) : 50;
  const balanceGap = posCount - negCount;

  const filtered = useMemo(
    () =>
      clips.filter((clip) => {
        if (search && !`${clip.title} ${clip.description}`.toLowerCase().includes(search.toLowerCase())) return false;
        if (modeFilter && clip.game_mode !== modeFilter) return false;
        if (stateFilter === "published" && !clip.is_published) return false;
        if (stateFilter === "draft" && clip.is_published) return false;
        return true;
      }),
    [clips, search, modeFilter, stateFilter],
  );

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["admin", "clips"] });
    queryClient.invalidateQueries({ queryKey: ["admin", "analytics"] });
    queryClient.invalidateQueries({ queryKey: ["admin", "challenges"] });
    queryClient.invalidateQueries({ queryKey: ["home"] });
    queryClient.invalidateQueries({ queryKey: ["games"] });
    queryClient.invalidateQueries({ queryKey: ["challenges"] });
  };

  const publishMutation = useMutation({
    mutationFn: (clip) =>
      api(`/api/admin/clips/${clip.id}/`, {
        method: "PATCH",
        body: { is_published: !clip.is_published },
      }),
    onSuccess: (clip) => {
      invalidate();
      push({
        title: clip.is_published ? "Clip published" : "Clip unpublished",
        description: clip.title,
        tone: "success",
      });
    },
    onError: (error) => push({ title: "Could not update clip", description: error.message, tone: "error" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (clip) => api(`/api/admin/clips/${clip.id}/`, { method: "DELETE" }),
    onSuccess: (result) => {
      invalidate();
      setDeleteClip(null);
      push({
        title: result?.archived ? "Clip removed from library" : "Clip deleted",
        description: result?.detail,
        tone: "success",
      });
    },
    onError: (error) => push({ title: "Could not delete clip", description: error.message, tone: "error" }),
  });

  const audioSyncMutation = useMutation({
    mutationFn: ({ clip, offsetMs, flagged }) =>
      api(`/api/admin/clips/${clip.id}/audio-sync/`, {
        method: "POST",
        body: {
          ...(offsetMs !== undefined ? { audio_offset_ms: offsetMs } : {}),
          ...(flagged !== undefined ? { audio_desync_flagged: flagged } : {}),
        },
      }),
    onSuccess: (updated) => {
      invalidate();
      setPreviewClip(updated);
      push({
        title: "Audio sync updated",
        description: `Offset ${updated.audio_offset_ms}ms · ${updated.audio_desync_flagged ? "Flagged" : "Clear"}`,
        tone: "success",
      });
    },
    onError: (error) => push({ title: "Audio sync failed", description: error.message, tone: "error" }),
  });

  const openCreate = () => {
    setEditClip(null);
    setFormOpen(true);
  };
  const openEdit = (clip) => {
    setEditClip(clip);
    setFormOpen(true);
  };
  const deleteHasHistory = Boolean(deleteClip?.session_count || deleteClip?.prediction_count);

  return (
    <div>
      <div className="mb-5 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p className="eyebrow">Content operations</p>
          <h2 className="mt-2 display text-3xl text-chalk sm:text-4xl">Clip library</h2>
          <p className="mt-1.5 text-xs text-mute">
            {formatNumber(clips.length)} clips · {formatNumber(clips.filter((clip) => clip.is_published).length)} published
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {draftClips.length > 0 ? (
            <button type="button" className="btn-outline btn-sm" onClick={() => setReviewOpen(true)}>
              <CheckSquare className="h-3.5 w-3.5" /> Review drafts ({draftClips.length})
            </button>
          ) : null}
          <button type="button" className="btn-primary btn-sm" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" /> Add clip
          </button>
        </div>
      </div>

      <div className="mb-4 border border-line bg-ink-850/60 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-mono uppercase tracking-[0.1em] text-mute">
            Published balance · <strong className="text-clutch">{posCount} Clutch ({posPct}%)</strong> vs{" "}
            <strong className="text-choke">{negCount} Choke ({100 - posPct}%)</strong>
          </span>
          <span className="font-mono text-xs text-mute">
            {balanceGap === 0
              ? "Balanced 50/50"
              : balanceGap > 0
                ? `Need +${balanceGap} Choke clips for 50/50`
                : `Need +${Math.abs(balanceGap)} Clutch clips for 50/50`}
          </span>
        </div>
        <div className="mt-2 flex h-1.5 w-full overflow-hidden bg-ink-950">
          <div className="bg-clutch" style={{ width: `${posPct}%` }} />
          <div className="bg-choke" style={{ width: `${100 - posPct}%` }} />
        </div>
      </div>

      <div className="mb-4 flex flex-col gap-2 border border-line bg-ink-850/60 p-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-mute" />
          <input
            className="input py-2 pl-9 text-xs"
            placeholder="Search title or description"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <select className="select py-2 text-xs sm:w-52" value={modeFilter} onChange={(event) => setModeFilter(event.target.value)}>
          <option value="">All modes</option>
          {games.map((game) => (
            <option key={game.slug} value={game.slug}>{game.title}</option>
          ))}
        </select>
        <select className="select py-2 text-xs sm:w-40" value={stateFilter} onChange={(event) => setStateFilter(event.target.value)}>
          <option value="">All states</option>
          <option value="published">Published</option>
          <option value="draft">Draft</option>
        </select>
      </div>

      {clipsQuery.isLoading ? (
        <LoadingState label="Loading clip library" />
      ) : clipsQuery.isError ? (
        <ErrorState message={clipsQuery.error.message} onRetry={() => clipsQuery.refetch()} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No clips match"
          message="Adjust the filters or upload a new clip."
          action={
            <button type="button" className="btn-primary btn-sm" onClick={openCreate}>
              <UploadCloud className="h-3.5 w-3.5" /> Upload clip
            </button>
          }
        />
      ) : (
        <div className="divide-y divide-line/50 border border-line bg-ink-850/60">
          {filtered.map((clip) => (
            <div key={clip.id} className="flex flex-col gap-3 p-3 transition-colors hover:bg-white/[0.02] sm:flex-row sm:items-center sm:gap-4">
              <div className="relative h-16 w-28 shrink-0 overflow-hidden border border-line/70 bg-ink-900">
                {clip.poster_url ? (
                  <img src={clip.poster_url} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover opacity-75" />
                ) : (
                  <div className="flex h-full items-center justify-center">
                    <Film className="h-4 w-4 text-mute" />
                  </div>
                )}
                <span className="absolute left-1 top-1 bg-black/65 px-1 py-0.5 font-mono text-xs uppercase text-white/60">
                  {clip.difficulty}
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-sm font-semibold text-chalk">{clip.title}</p>
                  {clip.is_featured ? <span className="chip border-signal/25 text-signal">Featured</span> : null}
                </div>
                <p className="mt-0.5 font-mono text-xs uppercase tracking-[0.1em] text-mute">
                  {clip.game_mode_title} · {clip.context?.map || "No map"} · {clip.context?.players || "—"} · added {formatDate(clip.created_at)}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <DifficultyBadge difficulty={clip.difficulty} />
                  <span
                    className={cn(
                      "chip",
                      clip.correct_answer === "positive" ? "border-clutch/25 text-clutch" : "border-choke/25 text-choke",
                    )}
                  >
                    Admin outcome · {clip.correct_answer}
                  </span>
                  <span className="font-mono text-xs uppercase tracking-[0.08em] text-mute/60">
                    {clip.start_timestamp}s / {clip.prediction_timestamp}s / {clip.end_timestamp}s
                  </span>
                  <span
                    className={cn(
                      "chip",
                      clip.session_count ? "border-line text-mute" : "border-signal/20 text-signal/80",
                    )}
                  >
                    {clip.session_count
                      ? `Used in ${clip.session_count} session${clip.session_count === 1 ? "" : "s"}`
                      : "Never played"}
                  </span>
                  {clip.audio_desync_flagged ? (
                    <span className="chip border-choke/40 text-choke">Audio flagged</span>
                  ) : null}
                  {clip.audio_offset_ms ? (
                    <span className="chip border-signal/30 text-signal">
                      Audio {clip.audio_offset_ms > 0 ? `+${clip.audio_offset_ms}` : clip.audio_offset_ms}ms
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => publishMutation.mutate(clip)}
                  disabled={publishMutation.isPending}
                  className={cn(
                    "btn-sm border font-mono text-xs uppercase tracking-[0.1em]",
                    clip.is_published
                      ? "border-clutch/30 bg-clutch/[0.06] text-clutch"
                      : "border-line text-mute hover:border-white/20",
                  )}
                >
                  {publishMutation.isPending && publishMutation.variables?.id === clip.id ? (
                    <Spinner className="h-3 w-3" />
                  ) : (
                    <span className={cn("h-1.5 w-1.5 rounded-full", clip.is_published ? "bg-clutch" : "bg-mute")} />
                  )}
                  {clip.is_published ? "Published" : "Draft"}
                </button>
                <button type="button" className="btn-ghost btn-sm" onClick={() => setPreviewClip(clip)} aria-label="Preview clip">
                  <Eye className="h-3.5 w-3.5" />
                </button>
                <button type="button" className="btn-ghost btn-sm" onClick={() => openEdit(clip)} aria-label="Edit clip">
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  className="btn-ghost btn-sm text-mute hover:text-choke"
                  onClick={() => setDeleteClip(clip)}
                  aria-label="Delete clip"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {formOpen ? (
        <ClipFormModal
          open
          onClose={() => {
            setFormOpen(false);
            setEditClip(null);
          }}
          clip={editClip}
          games={games}
        />
      ) : null}

      <Modal
        open={Boolean(previewClip)}
        onClose={() => setPreviewClip(null)}
        title={previewClip?.title || "Clip preview"}
        subtitle={`${previewClip?.game_mode_title || ""} · admin preview`}
        width="max-w-3xl"
      >
        {previewClip ? (
          <>
            <div className="aspect-video border border-line bg-black">
              <video
                src={previewClip.video_url}
                poster={previewClip.poster_url}
                controls
                className="h-full w-full"
                onLoadedMetadata={(event) => {
                  try {
                    event.currentTarget.currentTime = previewClip.start_timestamp;
                  } catch {
                    /* noop */
                  }
                }}
              />
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="border border-line bg-ink-950/40 p-3">
                <p className="font-mono text-xs uppercase tracking-[0.12em] text-mute">Setup window</p>
                <p className="mt-1 font-display text-xl text-chalk">{previewClip.start_timestamp}s → {previewClip.prediction_timestamp}s</p>
              </div>
              <div className="border border-line bg-ink-950/40 p-3">
                <p className="font-mono text-xs uppercase tracking-[0.12em] text-mute">Reveal window</p>
                <p className="mt-1 font-display text-xl text-chalk">{previewClip.prediction_timestamp}s → {previewClip.end_timestamp}s</p>
              </div>
              <div className="border border-line bg-ink-950/40 p-3">
                <p className="font-mono text-xs uppercase tracking-[0.12em] text-mute">Correct answer</p>
                <p className={cn("mt-1 font-display text-xl uppercase", previewClip.correct_answer === "positive" ? "text-clutch" : "text-choke")}>
                  {previewClip.correct_answer}
                </p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
              <span className="flex items-center gap-1.5 font-mono text-xs text-mute">
                <Volume2 className="h-3.5 w-3.5" /> Split audio offset: {previewClip.audio_offset_ms || 0}ms
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  className="btn-outline btn-sm"
                  disabled={audioSyncMutation.isPending}
                  onClick={() =>
                    audioSyncMutation.mutate({
                      clip: previewClip,
                      offsetMs: (previewClip.audio_offset_ms || 0) - 250,
                    })
                  }
                >
                  Audio -250ms
                </button>
                <button
                  type="button"
                  className="btn-outline btn-sm"
                  disabled={audioSyncMutation.isPending}
                  onClick={() =>
                    audioSyncMutation.mutate({
                      clip: previewClip,
                      offsetMs: (previewClip.audio_offset_ms || 0) + 250,
                    })
                  }
                >
                  Audio +250ms
                </button>
                <button
                  type="button"
                  className={cn(
                    "btn-ghost btn-sm",
                    previewClip.audio_desync_flagged && "text-choke",
                  )}
                  disabled={audioSyncMutation.isPending}
                  onClick={() =>
                    audioSyncMutation.mutate({
                      clip: previewClip,
                      flagged: !previewClip.audio_desync_flagged,
                    })
                  }
                >
                  <Flag className="h-3.5 w-3.5" />
                  {previewClip.audio_desync_flagged ? "Unflag desync" : "Flag audio desync"}
                </button>
              </div>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-mute">
              Public API responses omit <span className="font-mono text-chalk">correct_answer</span> until the player
              locks a prediction. Audio shifts rebuild only derived split files and never touch archive videos.
            </p>
          </>
        ) : null}
      </Modal>

      {reviewOpen ? (
        <DraftReviewModal open drafts={draftClips} onClose={() => setReviewOpen(false)} />
      ) : null}

      <Modal
        open={Boolean(deleteClip)}
        onClose={() => setDeleteClip(null)}
        title="Delete clip?"
        subtitle="Remove it from the studio and future sessions."
        width="max-w-md"
        footer={
          <>
            <button type="button" className="btn-ghost" onClick={() => setDeleteClip(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-danger"
              onClick={() => deleteMutation.mutate(deleteClip)}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? <Spinner className="h-4 w-4" /> : <Trash2 className="h-3.5 w-3.5" />}
              Delete clip
            </button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-mute">
          Deleting <span className="font-semibold text-chalk">{deleteClip?.title}</span> removes it from the clip
          library and from every future session.
        </p>
        <div
          className={cn(
            "mt-3 border px-3 py-2.5 text-xs leading-relaxed",
            deleteHasHistory
              ? "border-signal/25 bg-signal/[0.04] text-mute"
              : "border-choke/30 bg-choke/[0.06] text-choke",
          )}
        >
          {deleteHasHistory ? (
            <>
              This clip appears in{" "}
              <span className="font-semibold text-chalk">
                {deleteClip?.session_count || 0} past session
                {(deleteClip?.session_count || 0) === 1 ? "" : "s"}
              </span>
              . It will be archived instead of erased so those session results and predictions still work. Its video
              and poster are kept.
            </>
          ) : (
            <>This clip has never been played. Its database record, video, and poster will be permanently deleted.</>
          )}
        </div>
      </Modal>
    </div>
  );
}
