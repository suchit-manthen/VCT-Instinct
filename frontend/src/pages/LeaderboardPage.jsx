import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CalendarDays,
  Crown,
  Flame,
  Info,
  Medal,
  Play,
  Target,
  Trophy,
} from "lucide-react";
import { api } from "../lib/api";
import { useStartRun } from "../lib/useStartRun";
import { useAuth } from "../providers/AuthProvider";
import { cn, formatNumber, ratingTone } from "../lib/utils";
import { usePageTitle } from "../lib/usePageTitle";
import { Avatar } from "../components/Avatar";
import { RankBadge } from "../components/Badges";
import { EmptyState, ErrorState, LoadingState } from "../components/States";

const periods = [
  { key: "daily", label: "Today", icon: CalendarDays },
  { key: "weekly", label: "This week", icon: Trophy },
  { key: "alltime", label: "All-time", icon: Crown },
];

const sorts = [
  { key: "score", label: "Score" },
  { key: "accuracy", label: "Accuracy" },
  { key: "streak", label: "Streak" },
];

const sortCopy = {
  score: {
    daily: "Best single run completed today. Ties break on accuracy, then streak.",
    weekly: "Best single run completed this week. Ties break on accuracy, then streak.",
    alltime: "Lifetime XP from every completed run. Ties break on best score.",
  },
  accuracy: {
    daily: "Highest accuracy today, among players with at least one completed run.",
    weekly: "Highest accuracy this week, among players with at least one completed run.",
    alltime: "Highest lifetime accuracy with 10+ predictions.",
  },
  streak: {
    daily: "Longest correct-prediction streak in today's completed runs.",
    weekly: "Longest correct-prediction streak in this week's completed runs.",
    alltime: "Longest correct-prediction streak across a player's whole history.",
  },
};

function formatMetric(score, scoreType) {
  if (scoreType === "%") return `${Math.round(score)}%`;
  return formatNumber(score);
}

function metricTone(score, sort, period, rank) {
  if (sort === "score" && period !== "alltime") return ratingTone(score);
  if (rank === 1) return "text-signal";
  return "text-chalk";
}

function Podium({ entries, scoreType, sort, period }) {
  if (entries.length < 3) return null;
  const orderClass = (rank) =>
    rank === 1 ? "sm:order-2" : rank === 2 ? "sm:order-1" : "sm:order-3";
  return (
    <div className="grid gap-3 sm:grid-cols-3 sm:items-end">
      {entries.map((entry) => {
        const first = entry.rank === 1;
        return (
          <Link
            key={`${entry.rank}-${entry.username}`}
            to={`/profile/${entry.username}`}
            className={cn(
              "group relative overflow-hidden rounded-[4px] border bg-ink-850 p-5 text-center shadow-soft transition-colors hover:border-chalk/35",
              orderClass(entry.rank),
              first ? "border-signal/45 sm:pb-8 sm:pt-7" : "border-line",
            )}
          >
            {first ? <div className="absolute inset-x-0 top-0 h-0.5 bg-signal" /> : null}
            <div className="mb-3 flex items-center justify-center gap-2">
              {entry.rank === 1 ? (
                <Crown className="h-4 w-4 text-signal" aria-hidden="true" />
              ) : (
                <Medal
                  className={cn(
                    "h-4 w-4",
                    entry.rank === 2 ? "text-chalk/75" : "text-brand",
                  )}
                  aria-hidden="true"
                />
              )}
              <span className="font-mono text-xs font-bold tabular-nums text-mute">
                #{String(entry.rank).padStart(2, "0")}
              </span>
            </div>
            <Avatar
              name={entry.display_name || entry.username}
              src={entry.avatar_url}
              size={first ? "xl" : "lg"}
              ring={first}
              className="mx-auto"
            />
            <p className="mt-4 truncate font-display text-xl uppercase text-chalk">
              {entry.display_name || entry.username}
            </p>
            <p
              className={cn(
                "mt-1 font-display text-3xl tabular-nums",
                metricTone(entry.score, sort, period, entry.rank),
              )}
            >
              {formatMetric(entry.score, scoreType)}
              {scoreType !== "%" ? (
                <span className="ml-1.5 font-sans text-xs font-semibold text-mute">
                  {scoreType}
                </span>
              ) : null}
            </p>
            <p className="mt-2 text-xs text-mute">
              <span className="font-mono tabular-nums text-chalk">{entry.accuracy}%</span> accuracy ·{" "}
              <span className="font-mono tabular-nums text-chalk">{entry.best_streak}</span> streak
            </p>
          </Link>
        );
      })}
    </div>
  );
}

export default function LeaderboardPage() {
  const { isAuthenticated } = useAuth();
  const startRun = useStartRun();
  usePageTitle("Leaderboard");
  const [period, setPeriod] = useState("weekly");
  const [sort, setSort] = useState("score");

  const boardQuery = useQuery({
    queryKey: ["leaderboard", period, sort],
    queryFn: () => api(`/api/leaderboard/?period=${period}&sort=${sort}`),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });

  const board = boardQuery.data;
  const entries = board?.entries || [];
  const currentUser = board?.current_user;
  const scoreType =
    sort === "accuracy" ? "%" : sort === "streak" ? "streak" : period === "alltime" ? "XP" : "pts";
  const showPodium = entries.length >= 3;
  const tableEntries = showPodium ? entries.slice(3) : entries;
  const scoreColHeader =
    sort === "accuracy" ? "Accuracy" : sort === "streak" ? "Best streak" : period === "alltime" ? "Total XP" : "Score";

  return (
    <div>
      <section className="border-b border-line bg-ink-900">
        <div className="site-container py-10 sm:py-14">
          <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
            <div>
              <h1 className="display text-5xl text-chalk sm:text-6xl">Leaderboard</h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-mute">
                Every ranked point comes from a completed Clutch or Choke? run. Read the round
                better than everyone else and climb.
              </p>
            </div>
            <div className="min-w-[280px] rounded-[4px] border border-line bg-ink-850 p-4 shadow-soft">
              {isAuthenticated ? (
                <>
                  <p className="text-xs font-bold uppercase tracking-[0.08em] text-mute">
                    Your standing
                  </p>
                  {currentUser ? (
                    <div className="mt-3 flex items-center gap-3">
                      <RankBadge rank={currentUser.rank} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-chalk">
                          {currentUser.display_name || currentUser.username}
                        </p>
                        <p className="text-xs text-mute">
                          <span className="font-mono tabular-nums text-chalk">
                            {formatMetric(currentUser.score, scoreType)}
                            {scoreType !== "%" ? ` ${scoreType}` : ""}
                          </span>{" "}
                          · <span className="font-mono tabular-nums">{currentUser.accuracy}%</span>{" "}
                          accuracy
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 flex items-center gap-2 text-sm text-mute">
                      <Target className="h-4 w-4 shrink-0 text-mute" aria-hidden="true" />
                      Play a full run to claim a spot.
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => startRun.mutate({})}
                    disabled={startRun.isPending}
                    className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-brand transition-colors hover:text-brand-bright"
                  >
                    Improve your rank <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </>
              ) : (
                <>
                  <p className="text-xs font-bold uppercase tracking-[0.08em] text-chalk">
                    Playing as a guest?
                  </p>
                  <p className="mt-2 max-w-xs text-xs leading-relaxed text-mute">
                    Sign in to save scores and appear on the board.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link to="/register" className="btn-primary btn-sm">
                      Create account
                    </Link>
                    <button
                      type="button"
                      onClick={() => startRun.mutate({})}
                      disabled={startRun.isPending}
                      className="btn-outline btn-sm"
                    >
                      Play now
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="site-container py-8 sm:py-12">
        <div className="mb-5 flex flex-col justify-between gap-4 border-b border-line pb-4 lg:flex-row lg:items-center">
          <div className="flex flex-wrap gap-1.5">
            {periods.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => setPeriod(key)}
                aria-pressed={period === key}
                className={cn(
                  "flex min-h-[40px] items-center gap-2 rounded-[3px] border px-4 py-2 text-xs font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                  period === key
                    ? "border-brand/60 bg-brand/15 text-chalk"
                    : "border-transparent text-mute hover:text-chalk",
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-xs font-semibold text-mute">Rank by</span>
            {sorts.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setSort(item.key)}
                aria-pressed={sort === item.key}
                className={cn(
                  "min-h-[44px] rounded-[3px] border px-3 py-1.5 text-xs font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:min-h-[36px]",
                  sort === item.key
                    ? "border-brand/60 bg-brand/15 text-chalk"
                    : "border-line text-mute hover:border-chalk/35 hover:text-chalk",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-5 flex items-start gap-2.5 rounded-[4px] border border-line bg-ink-850 p-4">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
          <p className="text-sm leading-relaxed text-mute">{sortCopy[sort][period]}</p>
        </div>

        {boardQuery.isLoading ? (
          <LoadingState label="Loading standings" />
        ) : boardQuery.isError ? (
          <ErrorState message={boardQuery.error.message} onRetry={() => boardQuery.refetch()} />
        ) : entries.length === 0 ? (
          <EmptyState
            title="No ranked runs yet"
            message="No completed runs in this window yet. Finish a signed-in run to claim #1."
            action={
              <button
                type="button"
                onClick={() => startRun.mutate({})}
                disabled={startRun.isPending}
                className="btn-primary btn-sm"
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" /> Play Clutch or
                Choke?
              </button>
            }
          />
        ) : (
          <div className={cn("transition-opacity duration-150", boardQuery.isFetching && "opacity-70")}>
            <Podium entries={entries.slice(0, 3)} scoreType={scoreType} sort={sort} period={period} />

            {tableEntries.length ? (
              <section className="mt-5 overflow-hidden rounded-[4px] border border-line bg-ink-850 shadow-soft">
                <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line bg-ink-950/60 px-4 py-4 sm:px-5">
                  <h2 className="font-display text-2xl uppercase text-chalk">
                    {showPodium ? "Rest of the standings" : "Standings"}
                  </h2>
                  <p className="text-xs font-semibold text-mute">
                    <span className="font-mono tabular-nums text-chalk">{entries.length}</span>{" "}
                    {entries.length === 1 ? "player" : "players"} ·{" "}
                    {periods.find((item) => item.key === period)?.label}
                  </p>
                </div>

                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full table-fixed border-collapse">
                    <colgroup>
                      <col className="w-[76px]" />
                      <col />
                      <col className="w-[150px]" />
                      <col className="w-[130px]" />
                      <col className="w-[130px]" />
                      <col className="w-[100px]" />
                    </colgroup>
                    <thead className="bg-ink-950/40">
                      <tr className="text-xs font-bold uppercase tracking-[0.08em] text-mute">
                        <th className="px-5 py-3 text-left">Rank</th>
                        <th className="px-4 py-3 text-left">Player</th>
                        <th className="px-5 py-3 text-right">{scoreColHeader}</th>
                        <th className="px-5 py-3 text-right">Accuracy</th>
                        <th className="px-5 py-3 text-right">Best streak</th>
                        <th className="px-5 py-3 text-right">Runs</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tableEntries.map((entry) => (
                        <tr
                          key={`${entry.rank}-${entry.username}`}
                          className={cn(
                            "border-t border-line/60 transition-colors hover:bg-chalk/[0.03]",
                            entry.is_current_user && "bg-brand/[0.06] hover:bg-brand/[0.09]",
                          )}
                        >
                          <td className="px-5 py-3.5">
                            <RankBadge rank={entry.rank} />
                          </td>
                          <td className="px-4 py-3.5">
                            <Link
                              to={entry.username ? `/profile/${entry.username}` : "#"}
                              className="flex min-w-0 items-center gap-3 hover:text-brand"
                            >
                              <Avatar
                                name={entry.display_name || entry.username}
                                src={entry.avatar_url}
                                size="sm"
                              />
                              <span className="truncate text-sm font-semibold text-chalk">
                                {entry.display_name || entry.username}
                                {entry.is_current_user ? (
                                  <span className="ml-2 text-xs font-bold text-brand">You</span>
                                ) : null}
                              </span>
                            </Link>
                          </td>
                          <td
                            className={cn(
                              "px-5 py-3.5 text-right font-mono text-lg font-bold tabular-nums",
                              metricTone(entry.score, sort, period, entry.rank),
                            )}
                          >
                            {formatMetric(entry.score, scoreType)}
                            {scoreType !== "%" ? (
                              <span className="ml-1 font-sans text-xs font-normal text-mute">
                                {scoreType}
                              </span>
                            ) : null}
                          </td>
                          <td className="px-5 py-3.5 text-right font-mono text-sm tabular-nums text-mute">
                            {entry.accuracy}%
                          </td>
                          <td className="px-5 py-3.5 text-right font-mono text-sm tabular-nums text-mute">
                            <Flame className="mr-1 inline h-3.5 w-3.5 text-signal" aria-hidden="true" />
                            {entry.best_streak}
                          </td>
                          <td className="px-5 py-3.5 text-right font-mono text-sm tabular-nums text-mute">
                            {entry.games_played}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="divide-y divide-line/60 md:hidden">
                  {tableEntries.map((entry) => (
                    <div
                      key={`${entry.rank}-${entry.username}`}
                      className={cn(
                        "grid grid-cols-[42px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3.5",
                        entry.is_current_user && "bg-brand/[0.06]",
                      )}
                    >
                      <RankBadge rank={entry.rank} />
                      <Link
                        to={entry.username ? `/profile/${entry.username}` : "#"}
                        className="flex min-w-0 items-center gap-2.5"
                      >
                        <Avatar
                          name={entry.display_name || entry.username}
                          src={entry.avatar_url}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-chalk">
                            {entry.display_name || entry.username}
                            {entry.is_current_user ? (
                              <span className="ml-1.5 text-xs font-bold text-brand">You</span>
                            ) : null}
                          </p>
                          <p className="truncate text-xs text-mute">
                            <span className="font-mono tabular-nums">{entry.accuracy}%</span> acc ·{" "}
                            <span className="font-mono tabular-nums">{entry.best_streak}</span>{" "}
                            streak · <span className="font-mono tabular-nums">{entry.games_played}</span>{" "}
                            runs
                          </p>
                        </div>
                      </Link>
                      <p
                        className={cn(
                          "text-right font-mono text-lg font-bold tabular-nums",
                          metricTone(entry.score, sort, period, entry.rank),
                        )}
                      >
                        {formatMetric(entry.score, scoreType)}
                        {scoreType !== "%" ? (
                          <span className="ml-1 font-sans text-xs font-normal text-mute">
                            {scoreType}
                          </span>
                        ) : null}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {currentUser && !entries.some((entry) => entry.is_current_user) ? (
              <div className="mt-3 flex items-center gap-3 rounded-[4px] border border-brand/40 bg-brand/[0.06] px-4 py-3">
                <RankBadge rank={currentUser.rank} />
                <Avatar
                  name={currentUser.display_name || currentUser.username}
                  src={currentUser.avatar_url}
                  size="sm"
                />
                <div className="flex-1">
                  <p className="text-sm font-bold text-chalk">
                    {currentUser.display_name || currentUser.username}
                    <span className="ml-2 text-xs font-bold text-brand">You</span>
                  </p>
                  <p className="text-xs text-mute">
                    <span className="font-mono tabular-nums">{currentUser.accuracy}%</span> accuracy
                    · <span className="font-mono tabular-nums">{currentUser.best_streak}</span>{" "}
                    streak
                  </p>
                </div>
                <p className="font-mono text-lg font-bold tabular-nums text-chalk">
                  {formatMetric(currentUser.score, scoreType)}
                  {scoreType !== "%" ? (
                    <span className="ml-1 font-sans text-xs font-normal text-mute">{scoreType}</span>
                  ) : null}
                </p>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
