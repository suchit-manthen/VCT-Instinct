import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Gamepad2, Layers, ShieldCheck } from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../providers/ToastProvider";
import { cn, formatNumber } from "../../lib/utils";
import { DifficultyBadge, StatusBadge } from "../../components/Badges";
import { ErrorState, LoadingState, Spinner } from "../../components/States";

export function ModesPanel() {
  const queryClient = useQueryClient();
  const { push } = useToast();
  const gamesQuery = useQuery({
    queryKey: ["admin", "games"],
    queryFn: () => api("/api/admin/games/"),
    staleTime: 20_000,
  });

  const mutation = useMutation({
    mutationFn: ({ game, patch }) =>
      api(`/api/admin/games/${game.slug}/`, { method: "PATCH", body: patch }),
    onSuccess: (game) => {
      queryClient.invalidateQueries({ queryKey: ["admin", "games"] });
      queryClient.invalidateQueries({ queryKey: ["games"] });
      queryClient.invalidateQueries({ queryKey: ["home"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "analytics"] });
      push({ title: `${game.title} updated`, tone: "success" });
    },
    onError: (error) => push({ title: "Could not update mode", description: error.message, tone: "error" }),
  });

  if (gamesQuery.isLoading) return <LoadingState label="Loading game modes" />;
  if (gamesQuery.isError) {
    return <ErrorState message={gamesQuery.error.message} onRetry={() => gamesQuery.refetch()} />;
  }

  const games = gamesQuery.data || [];

  return (
    <div>
      <div className="mb-5">
        <p className="eyebrow">Game operations</p>
        <h2 className="mt-2 display text-3xl text-chalk sm:text-4xl">Modes & availability</h2>
        <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-mute">
          A mode only goes live when it is active, not marked coming soon, and has at least one
          published clip. Upload clips in the Clip Library to activate the next mechanic.
        </p>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {games.map((game) => {
          const live = game.is_active && !game.is_coming_soon && game.clip_count > 0;
          return (
            <div key={game.slug} className="border border-line bg-ink-850/60 p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-2xl uppercase text-chalk">{game.title}</h3>
                    <StatusBadge comingSoon={game.is_coming_soon} clipCount={game.clip_count} />
                  </div>
                  <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.12em] text-mute">
                    /{game.slug} · {formatNumber(game.clip_count)} published clips
                  </p>
                </div>
                <span
                  className={cn(
                    "flex h-10 w-10 items-center justify-center border",
                    live ? "border-clutch/30 bg-clutch/[0.06] text-clutch" : "border-line text-mute",
                  )}
                >
                  <Gamepad2 className="h-4 w-4" />
                </span>
              </div>

              <p className="mt-3 line-clamp-2 min-h-[36px] text-xs leading-relaxed text-mute">{game.description}</p>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <DifficultyBadge difficulty={game.difficulty} />
                <span className="chip">{game.default_rounds} rounds</span>
                <span className="chip">{game.question}</span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 border-t border-line/60 pt-4">
                <label className="flex cursor-pointer items-center gap-2 border border-line px-3 py-2.5">
                  <input
                    type="checkbox"
                    checked={game.is_active}
                    onChange={() =>
                      mutation.mutate({ game, patch: { is_active: !game.is_active } })
                    }
                    className="accent-[#37f3a1]"
                  />
                  <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-mute">Active</span>
                  {mutation.isPending && mutation.variables?.game.slug === game.slug ? (
                    <Spinner className="ml-auto h-3 w-3" />
                  ) : null}
                </label>
                <label className="flex cursor-pointer items-center gap-2 border border-line px-3 py-2.5">
                  <input
                    type="checkbox"
                    checked={game.is_coming_soon}
                    onChange={() =>
                      mutation.mutate({ game, patch: { is_coming_soon: !game.is_coming_soon } })
                    }
                    className="accent-[#ffd84d]"
                  />
                  <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-mute">Coming soon</span>
                </label>
              </div>

              <div className="mt-3 flex items-center gap-2 border border-line/60 bg-ink-950/40 px-3 py-2">
                <ShieldCheck className={cn("h-3.5 w-3.5", live ? "text-clutch" : "text-mute")} />
                <p className="font-mono text-[7px] uppercase leading-relaxed tracking-[0.08em] text-mute">
                  {live
                    ? "Playable · sessions can start from this mode"
                    : game.clip_count === 0
                      ? "Unavailable · add published clips first"
                      : game.is_coming_soon
                        ? "Hidden from play · shown as in development"
                        : "Inactive · hidden from the public library"}
                </p>
              </div>

              <div className="mt-3 flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-mono text-[7px] uppercase tracking-[0.1em] text-mute/60">
                  <Layers className="h-2.5 w-2.5" /> Scoring snapshot per session
                </span>
                <span className="font-mono text-[7px] uppercase tracking-[0.1em] text-mute/60">
                  {game.scoring_config?.difficulty_points
                    ? `${game.scoring_config.difficulty_points.easy}–${game.scoring_config.difficulty_points.insane} pts`
                    : "Default scoring"}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
