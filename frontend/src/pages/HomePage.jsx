import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowRight, Play, Trophy } from "lucide-react";
import { api } from "../lib/api";
import { Avatar } from "../components/Avatar";
import { formatNumber } from "../lib/utils";
import { usePageTitle } from "../lib/usePageTitle";

export default function HomePage() {
  usePageTitle();

  const homeQuery = useQuery({
    queryKey: ["home"],
    queryFn: () => api("/api/home/"),
    staleTime: 60_000,
  });
  const weeklyBoardQuery = useQuery({
    queryKey: ["leaderboard", "weekly", "score"],
    queryFn: () => api("/api/leaderboard/?period=weekly&sort=score"),
    staleTime: 30_000,
  });

  const home = homeQuery.data;
  const mode = home?.featured_mode;
  const previewClip = home?.recent_clips?.[0];
  const stats = home?.stats || {};
  const weeklyLeaders = weeklyBoardQuery.data?.entries?.slice(0, 5) || [];
  const clipCount = mode?.clip_count ?? stats.published_clips;
  const roundsPerRun = mode?.default_rounds || 5;

  return (
    <main>
      <section className="border-b border-line/70">
        <div className="site-container py-12 sm:py-16 lg:py-20">
          <div className="grid items-center gap-8 lg:grid-cols-[1fr_1.15fr] lg:gap-12">
            <div>
              <p className="eyebrow text-clutch">VCT Prediction Game</p>
              <h1 className="mt-3 display text-[clamp(3rem,6vw,5.25rem)] leading-[0.9] text-chalk">
                Clutch <span className="text-mute">or</span>{" "}
                <span className="text-choke">Choke?</span>
              </h1>
              <p className="mt-4 max-w-lg text-base leading-relaxed text-mute">
                Watch real VALORANT Champions Tour rounds up to the decisive moment, make your
                call before the reveal, and test your read across {roundsPerRun} clips.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link to="/play/clutch-or-choke" className="btn-primary">
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  Start a {roundsPerRun}-round run
                </Link>
                <Link to="/leaderboard" className="btn-outline">
                  <Trophy className="h-4 w-4" aria-hidden="true" />
                  Leaderboard
                </Link>
              </div>

              <dl className="mt-8 grid max-w-md grid-cols-3 gap-4 border-t border-line/70 pt-6">
                <div>
                  <dt className="text-xs text-mute">Clips</dt>
                  <dd className="mt-1 font-mono text-xl font-bold tabular-nums text-chalk">
                    {clipCount != null ? formatNumber(clipCount) : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-mute">Predictions</dt>
                  <dd className="mt-1 font-mono text-xl font-bold tabular-nums text-chalk">
                    {stats.predictions_made != null ? formatNumber(stats.predictions_made) : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-mute">Community acc.</dt>
                  <dd className="mt-1 font-mono text-xl font-bold tabular-nums text-chalk">
                    {stats.accuracy != null ? `${stats.accuracy}%` : "—"}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="overflow-hidden rounded-xl border border-line bg-ink-900 shadow-card">
              <div className="relative aspect-video w-full bg-black">
                {previewClip?.setup_url ? (
                  <video
                    src={previewClip.setup_url}
                    poster={previewClip.poster_url}
                    className="h-full w-full object-cover"
                    autoPlay
                    loop
                    muted
                    playsInline
                    preload="metadata"
                  />
                ) : previewClip?.poster_url ? (
                  <img
                    src={previewClip.poster_url}
                    alt="VCT round preview"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-mute">
                    Loading round preview…
                  </div>
                )}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-4 pb-3 pt-10">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-chalk">
                      Setup preview
                      {previewClip?.context?.map ? ` · ${previewClip.context.map}` : ""}
                      {previewClip?.context?.players ? ` · ${previewClip.context.players}` : ""}
                    </span>
                    <span className="text-mute">Pauses before the outcome</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-ink-900/40">
        <div className="site-container grid gap-8 py-12 sm:py-16 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
          <div>
            <p className="eyebrow">Weekly leaderboard</p>
            <h2 className="mt-2 display text-3xl text-chalk sm:text-4xl">Top reads this week</h2>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-mute">
              Guest runs work immediately with no sign-up. Create an account to save your stats and
              compete on the weekly board.
            </p>
            <Link to="/leaderboard" className="btn-outline btn-sm mt-5 w-fit">
              Full leaderboard <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="overflow-hidden rounded-xl border border-line bg-ink-900">
            {weeklyBoardQuery.isLoading ? (
              <p className="px-4 py-8 text-center text-sm text-mute">Loading leaderboard…</p>
            ) : weeklyLeaders.length ? (
              <ol>
                {weeklyLeaders.map((entry) => (
                  <li
                    key={entry.username}
                    className="grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 border-b border-line/60 px-4 py-3 last:border-b-0 sm:grid-cols-[40px_minmax(0,1fr)_110px_110px]"
                  >
                    <span
                      className={
                        entry.rank === 1
                          ? "font-mono text-sm font-bold tabular-nums text-signal"
                          : "font-mono text-xs tabular-nums text-mute"
                      }
                    >
                      #{entry.rank}
                    </span>
                    <Link
                      to={`/profile/${entry.username}`}
                      className="flex min-w-0 items-center gap-2.5 hover:text-clutch"
                    >
                      <Avatar
                        name={entry.display_name || entry.username}
                        src={entry.avatar_url}
                        size="xs"
                      />
                      <span className="truncate text-sm font-semibold text-chalk">
                        {entry.display_name || entry.username}
                      </span>
                    </Link>
                    <span className="hidden font-mono text-xs tabular-nums text-mute sm:block">
                      {Math.round(entry.accuracy)}% acc
                    </span>
                    <span className="text-right font-mono text-sm font-bold tabular-nums text-chalk">
                      {formatNumber(entry.score)}{" "}
                      <span className="text-xs font-normal text-mute">pts</span>
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="px-6 py-10 text-center">
                <p className="text-sm font-semibold text-chalk">No ranked runs yet this week</p>
                <p className="mt-1 text-xs text-mute">Finish a signed-in run to claim #1.</p>
                <Link to="/play/clutch-or-choke" className="btn-primary btn-sm mt-4">
                  Play now
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
