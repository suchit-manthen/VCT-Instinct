import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  Crosshair,
  Flame,
  Lock,
  Play,
  Shuffle,
  Target,
  Trophy,
} from "lucide-react";
import { api } from "../lib/api";
import { usePageTitle } from "../lib/usePageTitle";
import { DifficultyBadge, StatusBadge } from "../components/Badges";
import { ErrorState, Skeleton } from "../components/States";

export default function GamesPage() {
  usePageTitle("Modes");
  const gamesQuery = useQuery({
    queryKey: ["games"],
    queryFn: () => api("/api/games/"),
    staleTime: 60_000,
  });
  const homeQuery = useQuery({
    queryKey: ["home"],
    queryFn: () => api("/api/home/"),
    staleTime: 60_000,
  });
  const challengesQuery = useQuery({
    queryKey: ["challenges"],
    queryFn: () => api("/api/challenges/"),
    staleTime: 60_000,
  });

  const games = gamesQuery.data || [];
  const liveGame = games.find((game) => !game.is_coming_soon && game.is_playable);
  const poster = homeQuery.data?.recent_clips?.[0]?.poster_url;
  const challenges = challengesQuery.data || [];
  const scoring = liveGame?.scoring || {};
  const perfectBonus = scoring.perfect_bonus ?? 250;

  return (
    <div>
      <section className="border-b border-line bg-ink-900">
        <div className="site-container py-12 sm:py-16">
          <div className="max-w-2xl">
            <p className="eyebrow flex items-center gap-2.5 text-brand">
              <span className="inline-block h-0.5 w-6 bg-brand" aria-hidden="true" />
              Game modes
            </p>
            <h1 className="mt-3 display text-5xl text-chalk sm:text-6xl">
              Choose your <span className="text-brand">run</span>
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-mute">
              Five real VALORANT Champions Tour rounds each run — some end in heroic clutches,
              others fall apart at the final duel.
            </p>
          </div>
        </div>
      </section>

      <div className="site-container py-10 sm:py-14">
        {gamesQuery.isLoading ? (
          <Skeleton className="h-[400px] w-full" />
        ) : gamesQuery.isError ? (
          <ErrorState message={gamesQuery.error.message} onRetry={() => gamesQuery.refetch()} />
        ) : liveGame ? (
          <>
            <Link
              to={`/play/${liveGame.slug}`}
              className="group relative block overflow-hidden rounded-[4px] border border-line bg-ink-850 shadow-card transition-colors hover:border-brand/60"
            >
              {poster ? (
                <img
                  src={poster}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover opacity-25 transition-all duration-500 group-hover:scale-[1.02] group-hover:opacity-35"
                />
              ) : null}
              <div className="absolute inset-0 bg-gradient-to-r from-ink-950 via-ink-950/90 to-ink-950/40" />
              <div className="relative grid gap-8 p-6 sm:p-10 lg:grid-cols-[1.25fr_0.75fr] lg:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge comingSoon={liveGame.is_coming_soon} />
                    <span className="chip">{liveGame.default_rounds} rounds</span>
                    <DifficultyBadge difficulty={liveGame.difficulty} />
                  </div>
                  <p className="mt-5 text-xs font-bold uppercase tracking-[0.14em] text-brand">
                    {liveGame.question}
                  </p>
                  <h2 className="mt-2 display text-4xl text-chalk sm:text-6xl">{liveGame.title}</h2>
                  <p className="mt-4 max-w-xl text-sm leading-relaxed text-mute">
                    {liveGame.description}
                  </p>
                  <span className="btn-primary mt-7 inline-flex w-fit">
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                    Start a run
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-[4px] border border-line bg-ink-950/75 p-4">
                    <Crosshair className="h-4 w-4 text-brand" aria-hidden="true" />
                    <p className="mt-3 font-mono text-2xl font-bold tabular-nums text-chalk">
                      {liveGame.default_rounds}
                    </p>
                    <p className="mt-1 text-xs font-medium text-mute">Rounds per run</p>
                  </div>
                  <div className="rounded-[4px] border border-line bg-ink-950/75 p-4">
                    <Trophy className="h-4 w-4 text-signal" aria-hidden="true" />
                    <p className="mt-3 font-mono text-2xl font-bold tabular-nums text-chalk">
                      +{perfectBonus}
                    </p>
                    <p className="mt-1 text-xs font-medium text-mute">Perfect-run bonus</p>
                  </div>
                  <div className="rounded-[4px] border border-line bg-ink-950/75 p-4">
                    <Lock className="h-4 w-4 text-clutch" aria-hidden="true" />
                    <p className="mt-3 font-mono text-2xl font-bold tabular-nums text-chalk">3s</p>
                    <p className="mt-1 text-xs font-medium text-mute">Lock countdown</p>
                  </div>
                  <div className="rounded-[4px] border border-line bg-ink-950/75 p-4">
                    <Flame className="h-4 w-4 text-brand" aria-hidden="true" />
                    <p className="mt-3 font-mono text-2xl font-bold tabular-nums text-chalk">
                      1v2–1v5
                    </p>
                    <p className="mt-1 text-xs font-medium text-mute">VCT clutch scenarios</p>
                  </div>
                </div>
              </div>
            </Link>

            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              {[
                {
                  icon: Shuffle,
                  title: "Fresh five every run",
                  body: `${liveGame.default_rounds} randomized VCT rounds each run with no fixed sequence.`,
                },
                {
                  icon: Target,
                  title: "Paused before the moment",
                  body: "Each clip stops right before the decisive duel, defuse, or round-ending play.",
                },
                {
                  icon: Lock,
                  title: "One final call",
                  body: "Pick CLUTCH or CHOKE, lock it in, and watch the reveal play out immediately.",
                },
              ].map(({ icon: Icon, title, body }) => (
                <div key={title} className="rounded-[4px] border border-line bg-ink-850 p-5">
                  <Icon className="h-4 w-4 text-brand" aria-hidden="true" />
                  <p className="mt-3 text-sm font-bold text-chalk">{title}</p>
                  <p className="mt-1.5 text-xs leading-relaxed text-mute">{body}</p>
                </div>
              ))}
            </div>
          </>
        ) : (
          <ErrorState
            title="Mode temporarily unavailable"
            message="New rounds are being prepared. Check back shortly."
          />
        )}

        {challenges.length ? (
          <section className="mt-14">
            <div className="mb-5 flex items-end justify-between">
              <div>
                <p className="eyebrow text-brand">Curated runs</p>
                <h2 className="mt-2 display text-3xl text-chalk sm:text-4xl">Featured challenges</h2>
              </div>
              <Flame className="h-6 w-6 text-signal" aria-hidden="true" />
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {challenges.map((challenge) => (
                <Link
                  key={challenge.slug}
                  to={`/play/${challenge.game_mode_slug}?challenge=${challenge.slug}`}
                  className="card flex flex-col justify-between p-5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="chip text-signal">{challenge.rounds} rounds</span>
                      <ArrowUpRight className="h-4 w-4 text-mute" aria-hidden="true" />
                    </div>
                    <h3 className="mt-3 font-display text-2xl uppercase text-chalk">
                      {challenge.name}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-mute">
                      {challenge.description}
                    </p>
                  </div>
                  <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.08em] text-brand">
                    Play challenge <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
