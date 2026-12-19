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
import { cn, formatNumber } from "../lib/utils";
import { usePageTitle } from "../lib/usePageTitle";
import { DifficultyBadge, StatusBadge } from "../components/Badges";
import { ErrorState, Skeleton } from "../components/States";

export default function GamesPage() {
  usePageTitle("The Run");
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
  const liveGame = games.find((game) => !game.is_coming_soon && game.clip_count);
  const poster = homeQuery.data?.recent_clips?.[0]?.poster_url;
  const challenges = challengesQuery.data || [];
  const scoring = liveGame?.scoring || {};
  const perfectBonus = scoring.perfect_bonus ?? 250;

  return (
    <div>
      <section className="relative overflow-hidden border-b border-line/60">
        <div className="absolute inset-0 grid-bg opacity-60" />
        <div className="absolute -right-20 top-0 h-80 w-80 rounded-full bg-choke/[0.06] blur-[100px]" />
        <div className="site-container relative py-14 sm:py-20">
          <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
            <div className="max-w-2xl">
              <p className="eyebrow flex items-center gap-2">
                <span className="h-px w-7 bg-clutch" /> VCT archive
              </p>
              <h1 className="mt-4 display text-5xl text-chalk sm:text-7xl">
                The <span className="text-outline">run</span>
              </h1>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-mute sm:text-base">
                One game, built from VALORANT Champions Tour highlights. Five clips are
                drawn from the archive each run — some are clutches, some are complete
                disasters.
              </p>
            </div>
              <div className="grid grid-cols-3 overflow-hidden rounded-xl border border-line bg-ink-850/70 shadow-soft">
              {[
                { label: "Live game", value: liveGame ? 1 : 0 },
                { label: "Archive clips", value: homeQuery.data?.stats?.published_clips ?? "—" },
                {
                  label: "Community accuracy",
                  value: homeQuery.data?.stats ? `${homeQuery.data.stats.accuracy}%` : "—",
                },
              ].map((stat, index) => (
                <div key={stat.label} className={cn("px-4 py-3", index > 0 && "border-l border-line/60")}>
                  <p className="font-display text-2xl text-chalk">{stat.value}</p>
                  <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.13em] text-mute">
                    {stat.label}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <div className="site-container py-10 sm:py-14">
        {gamesQuery.isLoading ? (
          <Skeleton className="h-[430px] w-full" />
        ) : gamesQuery.isError ? (
          <ErrorState message={gamesQuery.error.message} onRetry={() => gamesQuery.refetch()} />
        ) : liveGame ? (
          <>
            <Link
              to={`/play/${liveGame.slug}`}
              className="group relative block overflow-hidden rounded-2xl border border-line bg-ink-850 shadow-card"
            >
              {poster ? (
                <img
                  src={poster}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover opacity-30 transition-all duration-700 group-hover:scale-[1.02] group-hover:opacity-40"
                />
              ) : null}
              <div className="absolute inset-0 bg-gradient-to-r from-ink-950 via-ink-950/85 to-transparent" />
              <div className="relative grid gap-8 p-6 sm:p-10 lg:grid-cols-[1.3fr_0.7fr] lg:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge comingSoon={liveGame.is_coming_soon} clipCount={liveGame.clip_count} />
                    <span className="chip">{liveGame.default_rounds} rounds</span>
                    <DifficultyBadge difficulty={liveGame.difficulty} />
                  </div>
                  <p className="mt-5 font-mono text-[10px] uppercase tracking-[0.22em] text-clutch">
                    {liveGame.question}
                  </p>
                  <h2 className="mt-2 display text-4xl text-chalk sm:text-6xl">{liveGame.title}</h2>
                  <p className="mt-4 max-w-xl text-sm leading-relaxed text-mute">{liveGame.description}</p>
                  <span className="mt-7 inline-flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-clutch">
                    <Play className="h-3.5 w-3.5 fill-current" /> Start a run
                    <ArrowUpRight className="h-4 w-4" />
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-line/70 bg-ink-950/60 p-4">
                    <Crosshair className="h-4 w-4 text-clutch" />
                    <p className="mt-3 font-display text-2xl text-chalk">{liveGame.default_rounds}</p>
                    <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-mute">
                      Clips per run
                    </p>
                  </div>
                  <div className="rounded-xl border border-line/70 bg-ink-950/60 p-4">
                    <Trophy className="h-4 w-4 text-signal" />
                    <p className="mt-3 font-display text-2xl text-chalk">+{perfectBonus}</p>
                    <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-mute">
                      Perfect-run bonus
                    </p>
                  </div>
                  <div className="rounded-xl border border-line/70 bg-ink-950/60 p-4">
                    <Lock className="h-4 w-4 text-choke" />
                    <p className="mt-3 font-display text-2xl text-chalk">3s</p>
                    <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-mute">
                      Lock countdown
                    </p>
                  </div>
                  <div className="rounded-xl border border-line/70 bg-ink-950/60 p-4">
                    <Flame className="h-4 w-4 text-mute" />
                    <p className="mt-3 font-display text-2xl text-chalk">
                      {formatNumber(homeQuery.data?.stats?.predictions_made || 0)}
                    </p>
                    <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-mute">
                      Calls judged
                    </p>
                  </div>
                </div>
              </div>
            </Link>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {[
                {
                  icon: Shuffle,
                  title: "Fresh five every run",
                  body: `${liveGame.default_rounds} clips are drawn from ${liveGame.clip_count} published reads. No fixed order.`,
                },
                {
                  icon: Target,
                  title: "Paused before the moment",
                  body: "Each clip stops right before the decisive kill, whiff, or round-ending play.",
                },
                {
                  icon: Lock,
                  title: "One immutable call",
                  body: "Predict CLUTCH or CHOKE, lock it, then watch the reveal. The server scores every answer.",
                },
              ].map(({ icon: Icon, title, body }) => (
                <div key={title} className="rounded-xl border border-line bg-ink-850/60 p-4">
                  <Icon className="h-4 w-4 text-clutch" />
                  <p className="mt-3 font-mono text-[9px] font-bold uppercase tracking-[0.13em] text-chalk">
                    {title}
                  </p>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-mute">{body}</p>
                </div>
              ))}
            </div>
          </>
        ) : (
          <ErrorState
            title="No live game"
            message="The control room has not published enough clips for a run yet."
          />
        )}

        {challenges.length ? (
          <section className="mt-16">
            <div className="mb-5 flex items-end justify-between">
              <div>
                <p className="eyebrow">Curated runs</p>
                <h2 className="mt-2 display text-4xl text-chalk">Featured challenges</h2>
              </div>
              <Flame className="h-6 w-6 text-signal" />
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {challenges.map((challenge) => (
                <Link
                  key={challenge.id}
                  to={`/play/${challenge.game_mode}?challenge=${challenge.slug}`}
                  className="group flex items-center gap-5 rounded-xl border border-line bg-ink-850 p-5 shadow-soft transition-all duration-300 ease-smooth hover:-translate-y-0.5 hover:border-signal/30 hover:shadow-card"
                >
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-signal/25 bg-signal/[0.06]">
                    <Flame className="h-5 w-5 text-signal" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-signal">
                      {challenge.is_featured ? "Featured" : "Curated"} · {challenge.rounds} rounds
                    </p>
                    <h3 className="mt-1 truncate font-display text-xl uppercase text-chalk">
                      {challenge.name}
                    </h3>
                    <p className="mt-1 line-clamp-1 text-xs text-mute">{challenge.description}</p>
                  </div>
                  <ArrowUpRight className="h-5 w-5 shrink-0 text-mute transition-colors group-hover:text-signal" />
                </Link>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
