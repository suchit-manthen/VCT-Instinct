import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  Flame,
  Pencil,
  Plus,
  Star,
  Trash2,
} from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../providers/ToastProvider";
import { cn, formatDate } from "../../lib/utils";
import { Modal } from "../../components/Modal";
import { EmptyState, ErrorState, LoadingState, Spinner } from "../../components/States";
import { ChallengeFormModal } from "./ChallengeFormModal";

function scheduleLabel(challenge) {
  if (!challenge.starts_at && !challenge.ends_at) return "Always available";
  if (challenge.starts_at && challenge.ends_at) {
    return `${formatDate(challenge.starts_at)} → ${formatDate(challenge.ends_at)}`;
  }
  if (challenge.starts_at) return `Starts ${formatDate(challenge.starts_at)}`;
  return `Ends ${formatDate(challenge.ends_at)}`;
}

export function ChallengesPanel() {
  const queryClient = useQueryClient();
  const { push } = useToast();
  const [formOpen, setFormOpen] = useState(false);
  const [editChallenge, setEditChallenge] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const challengesQuery = useQuery({
    queryKey: ["admin", "challenges"],
    queryFn: () => api("/api/admin/challenges/"),
    staleTime: 15_000,
  });
  const gamesQuery = useQuery({
    queryKey: ["admin", "games"],
    queryFn: () => api("/api/admin/games/"),
    staleTime: 60_000,
  });
  const clipsQuery = useQuery({
    queryKey: ["admin", "clips"],
    queryFn: () => api("/api/admin/clips/"),
    staleTime: 30_000,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["admin", "challenges"] });
    queryClient.invalidateQueries({ queryKey: ["challenges"] });
    queryClient.invalidateQueries({ queryKey: ["home"] });
    queryClient.invalidateQueries({ queryKey: ["admin", "analytics"] });
  };

  const deleteMutation = useMutation({
    mutationFn: (challenge) => api(`/api/admin/challenges/${challenge.id}/`, { method: "DELETE" }),
    onSuccess: () => {
      invalidate();
      setDeleteTarget(null);
      push({ title: "Challenge deleted", tone: "success" });
    },
    onError: (error) => push({ title: "Could not delete challenge", description: error.message, tone: "error" }),
  });

  const challenges = challengesQuery.data || [];
  const games = gamesQuery.data || [];
  const clips = clipsQuery.data || [];

  return (
    <div>
      <div className="mb-5 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p className="eyebrow">Playlist operations</p>
          <h2 className="mt-2 display text-3xl text-chalk sm:text-4xl">Challenges & sessions</h2>
          <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-mute">
            Curated playlists, scoring snapshots, featured scheduling, and availability. Public
            players can start a challenge directly from the homepage or library.
          </p>
        </div>
        <button
          type="button"
          className="btn-primary btn-sm"
          onClick={() => {
            setEditChallenge(null);
            setFormOpen(true);
          }}
        >
          <Plus className="h-3.5 w-3.5" /> Create challenge
        </button>
      </div>

      {challengesQuery.isLoading ? (
        <LoadingState label="Loading challenges" />
      ) : challengesQuery.isError ? (
        <ErrorState message={challengesQuery.error.message} onRetry={() => challengesQuery.refetch()} />
      ) : challenges.length === 0 ? (
        <EmptyState
          title="No curated challenges"
          message="Create a playlist to schedule a featured run."
          action={
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={() => {
                setEditChallenge(null);
                setFormOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" /> Create challenge
            </button>
          }
        />
      ) : (
        <div className="grid gap-3">
          {challenges.map((challenge) => (
            <div key={challenge.id} className="border border-line bg-ink-850/60 p-4">
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-2xl uppercase text-chalk">{challenge.name}</h3>
                    {challenge.is_featured ? (
                      <span className="chip border-signal/30 text-signal">
                        <Star className="h-2.5 w-2.5" /> Featured
                      </span>
                    ) : null}
                    <span
                      className={cn(
                        "chip",
                        challenge.is_live ? "border-clutch/25 text-clutch" : "border-line text-mute",
                      )}
                    >
                      {challenge.is_live ? "Live" : challenge.is_active ? "Scheduled" : "Inactive"}
                    </span>
                  </div>
                  <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-mute">{challenge.description}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[8px] uppercase tracking-[0.1em] text-mute">
                    <span className="text-chalk">{challenge.game_mode_title}</span>
                    <span>{challenge.rounds} rounds</span>
                    <span>{challenge.clip_count} clips</span>
                    <span className="flex items-center gap-1">
                      <CalendarClock className="h-2.5 w-2.5" /> {scheduleLabel(challenge)}
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    className="btn-outline btn-sm"
                    onClick={() => {
                      setEditChallenge(challenge);
                      setFormOpen(true);
                    }}
                  >
                    <Pencil className="h-3 w-3" /> Edit
                  </button>
                  <button
                    type="button"
                    className="btn-ghost btn-sm text-mute hover:text-choke"
                    onClick={() => setDeleteTarget(challenge)}
                    aria-label="Delete challenge"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5 border-t border-line/50 pt-3">
                {challenge.clips?.slice(0, 8).map((clip) => (
                  <span key={clip.id} className="chip text-[8px]">
                    {String(clip.order).padStart(2, "0")} · {clip.title.length > 34 ? `${clip.title.slice(0, 34)}…` : clip.title}
                  </span>
                ))}
                {challenge.clips?.length > 8 ? (
                  <span className="chip">+{challenge.clips.length - 8} more</span>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}

      {formOpen ? (
        <ChallengeFormModal
          open
          onClose={() => {
            setFormOpen(false);
            setEditChallenge(null);
          }}
          challenge={editChallenge}
          games={games}
          clips={clips}
        />
      ) : null}

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete challenge?"
        subtitle="Existing sessions keep their own clip snapshots."
        width="max-w-md"
        footer={
          <>
            <button type="button" className="btn-ghost" onClick={() => setDeleteTarget(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-danger"
              onClick={() => deleteMutation.mutate(deleteTarget)}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? <Spinner className="h-4 w-4" /> : <Trash2 className="h-3.5 w-3.5" />}
              Delete
            </button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-mute">
          <span className="font-semibold text-chalk">{deleteTarget?.name}</span> will disappear from
          the library. Existing sessions that reference it remain accessible.
        </p>
        <p className="mt-2 flex items-center gap-2 font-mono text-[8px] uppercase tracking-[0.1em] text-mute/60">
          <Flame className="h-3 w-3 text-signal" /> Consider deactivating instead to preserve the archive.
        </p>
      </Modal>
    </div>
  );
}
