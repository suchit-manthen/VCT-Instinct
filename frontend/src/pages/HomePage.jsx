import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowRight, CalendarDays, Pause, Play, RotateCcw, Trophy } from "lucide-react";
import { api, getActiveSession } from "../lib/api";
import { useStartDaily, useStartRun } from "../lib/useStartRun";
import { Avatar } from "../components/Avatar";
import { ErrorState, Spinner } from "../components/States";
import { formatNumber } from "../lib/utils";
import { usePageTitle } from "../lib/usePageTitle";

const howItWorks = [
  { label: "Watch the setup", detail: "Real VCT 1v2–1v5 rounds up to the decisive duel." },
  { label: "Lock your call", detail: "Pick Clutch or Choke before the play resolves." },
  { label: "See the reveal", detail: "Watch the ending live and share your scorecard." },
];

function formatResetCountdown(iso) {
  if (!iso) return "";
  const ms = Math.max(0, new Date(iso).getTime() - Date.now());
  const totalMins = Math.floor(ms / 60000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return `${hours}h ${mins}m`;
}

function formatDailyDate(dateStr) {
  if (!dateStr) return "Today";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${dateStr}T00:00:00Z`));
}

export default function HomePage() {
  usePageTitle();
  const startRun = useStartRun();
  const startDaily = useStartDaily();
  const videoRef = useRef(null);
  const [previewPaused, setPreviewPaused] = useState(false);
  const activeSessionId = getActiveSession();

  const homeQuery = useQuery({
    queryKey: ["home"],
    queryFn: () => api("/api/home/"),
    staleTime: 60_000,
  });
  const dailyQuery = useQuery({
    queryKey: ["daily"],
    queryFn: () => api("/api/daily/"),
    staleTime: 30_000,
  });
  const weeklyBoardQuery = useQuery({
    queryKey: ["leaderboard", "weekly", "score"],
    queryFn: () => api("/api/leaderboard/?period=weekly&sort=score"),
    staleTime: 30_000,
  });

  const home = homeQuery.data;
  const mode = home?.featured_mode;
  const previewClip = home?.recent_clips?.[0];
  const daily = dailyQuery.data;
  const dailySession = daily?.user_session;
  const dailyTop = daily?.leaderboard?.slice(0, 3) || [];
  const weeklyLeaders = weeklyBoardQuery.data?.entries?.slice(0, 5) || [];
  const roundsPerRun = mode?.default_rounds || 5;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (prefersReduced) {
      video.pause();
      setPreviewPaused(true);
    }
  }, [previewClip?.setup_url]);

  const togglePreview = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
      setPreviewPaused(false);
    } else {
      video.pause();
      setPreviewPaused(true);
    }
  };

  return (
    <div>
      <section className="border-b border-line bg-ink-900">
        <div className="site-container py-10 sm:py-14 lg:py-16">
          <div className="grid items-center gap-8 lg:grid-cols-[0.82fr_1.35fr] lg:gap-12 xl:gap-14">
            <div>
              <h1 className="display text-[clamp(3.25rem,5.5vw,5.75rem)] leading-[0.88] text-chalk">
                Clutch <span className="text-mute">or</span>{" "}
                <span className="text-brand">Choke?</span>
              </h1>
              <p className="mt-5 max-w-lg text-base leading-relaxed text-mute">
                Watch real VALORANT Champions Tour rounds up to the decisive moment, lock your call
                before the reveal, and test your read across {roundsPerRun} clips.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => startRun.mutate({})}
                  disabled={startRun.isPending}
                  className="btn-primary"
                >
                  {startRun.isPending ? (
                    <Spinner className="h-4 w-4" />
                  ) : (
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  )}
                  Start a {roundsPerRun}-round run
                </button>
                {activeSessionId ? (
                  <Link to={`/session/${activeSessionId}`} className="btn-outline">
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    Resume run
                  </Link>
                ) : (
                  <Link to="/leaderboard" className="btn-outline">
                    <Trophy className="h-4 w-4" aria-hidden="true" />
                    Leaderboard
                  </Link>
                )}
              </div>

              <div className="mt-9 grid gap-4 border-t border-line pt-6 sm:grid-cols-3">
                {howItWorks.map((item) => (
                  <div key={item.label}>
                    <p className="text-sm font-bold text-chalk">{item.label}</p>
                    <p className="mt-1 text-xs leading-relaxed text-mute">{item.detail}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="overflow-hidden rounded-[4px] border border-line bg-ink-950 shadow-card">
              <div className="flex items-center justify-between border-b border-line bg-ink-950 px-4 py-2.5 text-xs">
                <span className="font-semibold text-chalk">
                  Live setup preview
                  {previewClip?.context?.map ? ` · ${previewClip.context.map}` : ""}
                </span>
                <div className="flex items-center gap-2.5">
                  {previewClip?.context?.players ? (
                    <span className="rounded-[2px] bg-brand/15 px-2 py-0.5 font-mono text-xs font-bold tabular-nums text-brand">
                      {previewClip.context.players}
                    </span>
                  ) : null}
                  {previewClip?.setup_url ? (
                    <button
                      type="button"
                      onClick={togglePreview}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-[3px] border border-line bg-ink-850 px-3 text-xs font-semibold text-chalk transition-colors hover:border-chalk/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:min-h-[32px] sm:px-2.5"
                      aria-label={previewPaused ? "Play preview video" : "Pause preview video"}
                    >
                      {previewPaused ? (
                        <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                      ) : (
                        <Pause className="h-3 w-3" aria-hidden="true" />
                      )}
                      <span>{previewPaused ? "Play" : "Pause"}</span>
                    </button>
                  ) : (
                    <span className="text-mute">Pauses before the outcome</span>
                  )}
                </div>
              </div>
              <div className="relative aspect-video w-full bg-black">
                {homeQuery.isError ? (
                  <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
                    <p className="text-sm font-semibold text-chalk">Preview unavailable right now</p>
                    <button
                      type="button"
                      onClick={() => homeQuery.refetch()}
                      className="btn-outline btn-sm"
                    >
                      Retry preview
                    </button>
                  </div>
                ) : previewClip?.setup_url ? (
                  <video
                    ref={videoRef}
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
              </div>
            </div>
          </div>
        </div>
      </section>

      {daily ? (
        <section className="border-b border-line bg-ink-950/75">
          <div className="site-container py-8 sm:py-10">
            <div className="grid gap-6 rounded-[4px] border border-signal/35 bg-ink-850 p-5 sm:p-6 lg:grid-cols-[1.2fr_0.8fr] lg:items-center lg:gap-10">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center gap-1.5 rounded-[3px] border border-signal/40 bg-signal/10 px-2.5 py-0.5 text-xs font-bold text-signal">
                    <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                    {formatDailyDate(daily.date)}
                  </span>
                  <span className="text-xs text-mute">
                    Resets in{" "}
                    <span className="font-mono tabular-nums text-chalk">
                      {formatResetCountdown(daily.next_reset_at)}
                    </span>
                  </span>
                </div>
                <h2 className="mt-3 display text-3xl text-chalk sm:text-4xl">Daily challenge</h2>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-mute">
                  Same <span className="font-mono tabular-nums text-chalk">{daily.rounds}</span>{" "}
                  rounds for every player today. Compare your read on the daily board.
                </p>

                <div className="mt-5 flex flex-wrap items-center gap-3">
                  {dailySession?.status === "completed" ? (
                    <Link to={`/results/${dailySession.id}`} className="btn-primary btn-sm">
                      View daily score (
                      <span className="font-mono tabular-nums">
                        {formatNumber(dailySession.total_score)}
                      </span>{" "}
                      pts)
                    </Link>
                  ) : dailySession?.status === "in_progress" ? (
                    <Link to={`/session/${dailySession.id}`} className="btn-primary btn-sm">
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Resume daily (
                      <span className="font-mono tabular-nums">
                        {dailySession.answered_count}/{dailySession.total_rounds}
                      </span>
                      )
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => startDaily.mutate({ slug: daily.mode_slug })}
                      disabled={startDaily.isPending}
                      className="btn-primary btn-sm"
                    >
                      {startDaily.isPending ? (
                        <Spinner className="h-3.5 w-3.5" />
                      ) : (
                        <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      )}
                      Play today&apos;s daily
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-[4px] border border-line bg-ink-900/70 p-4">
                <p className="text-xs font-bold text-chalk">Today&apos;s top reads</p>
                {dailyTop.length ? (
                  <ol className="mt-3 divide-y divide-line/60">
                    {dailyTop.map((entry) => (
                      <li
                        key={`${entry.rank}-${entry.username}`}
                        className="flex items-center justify-between gap-3 py-2 text-xs"
                      >
                        <Link
                          to={`/profile/${entry.username}`}
                          className="flex min-w-0 items-center gap-2 hover:text-brand"
                        >
                          <span
                            className={
                              entry.rank === 1
                                ? "font-mono font-bold tabular-nums text-signal"
                                : "font-mono tabular-nums text-mute"
                            }
                          >
                            #{entry.rank}
                          </span>
                          <span className="truncate font-semibold text-chalk">
                            {entry.display_name || entry.username}
                          </span>
                        </Link>
                        <span className="shrink-0 font-mono font-bold tabular-nums text-chalk">
                          {formatNumber(entry.score)}{" "}
                          <span className="font-sans font-normal text-mute">pts</span>
                        </span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-2 text-xs text-mute">
                    No completed daily runs yet today. Set the score to beat.
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>
      ) : null}

      <section className="bg-ink-950/60">
        <div className="site-container grid gap-8 py-12 sm:py-16 lg:grid-cols-[0.75fr_1.45fr] lg:items-start lg:gap-12">
          <div>
            <h2 className="display text-3xl text-chalk sm:text-4xl">Top reads this week</h2>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-mute">
              Play as a guest right away with no sign-up, or create an account to save your stats
              and compete on the weekly board.
            </p>
            <Link to="/leaderboard" className="btn-outline btn-sm mt-5 w-fit">
              Full leaderboard <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {weeklyBoardQuery.isError ? (
            <ErrorState
              title="Leaderboard unavailable"
              message={weeklyBoardQuery.error?.message || "Could not load weekly standings."}
              onRetry={() => weeklyBoardQuery.refetch()}
              headingLevel="h3"
            />
          ) : (
            <div className="overflow-hidden rounded-[4px] border border-line bg-ink-850">
              {weeklyBoardQuery.isLoading ? (
                <p className="px-4 py-8 text-center text-sm text-mute">Loading leaderboard…</p>
              ) : weeklyLeaders.length ? (
                <ol>
                  {weeklyLeaders.map((entry) => (
                    <li
                      key={entry.username}
                      className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 border-b border-line/70 px-5 py-3.5 last:border-b-0 sm:grid-cols-[44px_minmax(0,1fr)_130px_120px]"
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
                        className="flex min-w-0 items-center gap-2.5 hover:text-brand"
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
                      <span className="hidden text-xs text-mute sm:block">
                        <span className="font-mono tabular-nums">{Math.round(entry.accuracy)}%</span>{" "}
                        accuracy
                      </span>
                      <span className="text-right font-mono text-sm font-bold tabular-nums text-chalk">
                        {formatNumber(entry.score)}{" "}
                        <span className="font-sans text-xs font-normal text-mute">pts</span>
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <div className="px-6 py-10 text-center">
                  <p className="text-sm font-semibold text-chalk">No ranked runs yet this week</p>
                  <p className="mt-1 text-xs text-mute">Finish a signed-in run to claim #1.</p>
                  <button
                    type="button"
                    onClick={() => startRun.mutate({})}
                    disabled={startRun.isPending}
                    className="btn-primary btn-sm mt-4"
                  >
                    Play now
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
