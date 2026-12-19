import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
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
  Users,
} from "lucide-react";
import { api } from "../lib/api";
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
    alltime: "Highest lifetime accuracy with 10+ predictions. No small-sample heroes.",
  },
  streak: {
    daily: "Longest correct-prediction streak in today’s completed runs.",
    weekly: "Longest correct-prediction streak in this week’s completed runs.",
    alltime: "Longest correct-prediction streak across a player’s whole history.",
  },
};

function Podium({ entries }) {
  if (!entries.length) return null;
  const order = [entries[1], entries[0], entries[2]].filter(Boolean);
  return (
    <div className="grid gap-3 sm:grid-cols-3 sm:items-end">
      {order.map((entry) => {
        const first = entry.rank === 1;
        return (
          <Link
            key={`${entry.rank}-${entry.username}`}
            to={`/profile/${entry.username}`}
            className={cn(
              "group relative overflow-hidden rounded-xl border bg-ink-850 p-5 text-center shadow-soft transition-all duration-300 ease-smooth hover:-translate-y-1 hover:shadow-card",
              first ? "border-signal/35 shadow-glow sm:pb-8 sm:pt-7" : "border-line",
            )}
          >
            {first ? <div className="absolute inset-x-0 top-0 h-0.5 bg-signal" /> : null}
            <div className={cn("absolute inset-0 opacity-50", first ? "dot-bg" : "grid-bg")} />
            <div className="relative">
              <div className="mb-3 flex items-center justify-center gap-2">
                {entry.rank === 1 ? (
                  <Crown className="h-4 w-4 text-signal" />
                ) : (
                  <Medal
                    className={cn(
                      "h-4 w-4",
                      entry.rank === 2 ? "text-white/60" : "text-orange-400",
                    )}
                  />
                )}
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-mute">
                  Rank {String(entry.rank).padStart(2, "0")}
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
              <p className={cn("mt-1 font-display text-3xl tabular-nums", ratingTone(entry.score))}>
                {formatNumber(entry.score)}
                <span className="ml-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-mute">
                  pts
                </span>
              </p>
              <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.1em] text-mute">
                {entry.accuracy}% accuracy · {entry.best_streak} streak
              </p>
            </div>
          </Link>
        );
      })}
    </div>
  );
}

export default function LeaderboardPage() {
  const { isAuthenticated } = useAuth();
  usePageTitle("Leaderboard");
  const [period, setPeriod] = useState("weekly");
  const [sort, setSort] = useState("score");

  const boardQuery = useQuery({
    queryKey: ["leaderboard", period, sort],
    queryFn: () => api(`/api/leaderboard/?period=${period}&sort=${sort}`),
    staleTime: 30_000,
  });

  const board = boardQuery.data;
  const entries = board?.entries || [];
  const currentUser = board?.current_user;
  const scoreType =
    sort === "accuracy" ? "%" : sort === "streak" ? "streak" : period === "alltime" ? "XP" : "pts";

  return (
    <div>
      <section className="relative overflow-hidden border-b border-line/60">
        <div className="absolute inset-0 grid-bg opacity-50" />
        <div className="pointer-events-none absolute right-0 top-0 h-[400px] w-[400px] rounded-full bg-signal/[0.05] blur-[110px]" />
        <div className="site-container relative py-14 sm:py-20">
          <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
            <div>
              <p className="eyebrow flex items-center gap-2">
                <span className="h-px w-7 bg-clutch" /> VCT Instinct rankings
              </p>
              <h1 className="mt-4 display text-5xl text-chalk sm:text-7xl">The ladder</h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-mute">
                Every ranked point comes from a completed Clutch or Choke? run. Read the
                round better than everyone else and climb.
              </p>
            </div>
            <div className="min-w-[280px] rounded-xl border border-line bg-ink-850/80 p-4 shadow-soft">
              {isAuthenticated ? (
                <>
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-mute">
                    Your clip-read standing
                  </p>
                  {currentUser ? (
                    <div className="mt-3 flex items-center gap-3">
                      <RankBadge rank={currentUser.rank} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-chalk">
                          {currentUser.display_name || currentUser.username}
                        </p>
                        <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-mute">
                          {formatNumber(currentUser.score)} {scoreType} · {currentUser.accuracy}%
                          accuracy
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 flex items-center gap-2 text-sm text-mute">
                      <Target className="h-4 w-4 shrink-0 text-mute" />
                      Play a full run to claim a spot.
                    </div>
                  )}
                  <Link
                    to="/play/clutch-or-choke"
                    className="mt-3 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-clutch hover:brightness-125"
                  >
                    Improve your rank <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </>
              ) : (
                <>
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-mute">
                    Playing as a guest?
                  </p>
                  <p className="mt-2 max-w-xs text-sm leading-relaxed text-mute">
                    Your run still counts for practice. Sign in to save scores and appear on
                    the board.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link to="/register" className="btn-primary btn-sm">
                      Create account
                    </Link>
                    <Link to="/play/clutch-or-choke" className="btn-outline btn-sm">
                      Play now
                    </Link>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="site-container py-8 sm:py-12">
        <div className="mb-5 flex flex-col justify-between gap-4 border-b border-line/60 pb-4 lg:flex-row lg:items-center">
          <div className="flex flex-wrap gap-1">
            {periods.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => setPeriod(key)}
                aria-pressed={period === key}
                className={cn(
                  "flex items-center gap-2 rounded-lg border px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.12em] transition-colors",
                  period === key
                    ? "border-clutch/40 bg-clutch/[0.08] text-clutch"
                    : "border-transparent text-mute hover:text-chalk",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 font-mono text-[10px] uppercase tracking-[0.12em] text-mute">
              Rank by
            </span>
            {sorts.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setSort(item.key)}
                aria-pressed={sort === item.key}
                className={cn(
                  "rounded-lg border px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] transition-colors",
                  sort === item.key
                    ? "border-clutch/40 bg-clutch/[0.08] text-clutch"
                    : "border-line text-mute hover:border-white/20 hover:text-chalk",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-line/60 bg-ink-900/40 p-4">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-clutch" />
          <p className="text-sm leading-relaxed text-mute">{sortCopy[sort][period]}</p>
        </div>

        {boardQuery.isLoading ? (
          <LoadingState label="Reading the board" />
        ) : boardQuery.isError ? (
          <ErrorState message={boardQuery.error.message} onRetry={() => boardQuery.refetch()} />
        ) : entries.length === 0 ? (
          <EmptyState
            title="No clip reads ranked yet"
            message="No ranked runs in this window yet. Play a full session to claim the first spot."
            action={
              <Link to="/play/clutch-or-choke" className="btn-primary btn-sm">
                <Play className="h-3.5 w-3.5" /> Play Clutch or Choke?
              </Link>
            }
          />
        ) : (
          <>
            <Podium entries={entries.slice(0, 3)} />

            <section className="mt-5 overflow-hidden rounded-xl border border-line bg-ink-850/70 shadow-soft">
              <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line/70 bg-ink-900/75 px-4 py-4 sm:px-5">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-mute">
                    The field
                  </p>
                  <h2 className="mt-1 font-display text-2xl uppercase text-chalk">
                    Full standings
                  </h2>
                </div>
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-mute">
                  {entries.length} {entries.length === 1 ? "player" : "players"} ·{" "}
                  {periods.find((item) => item.key === period)?.label}
                </p>
              </div>

              <div className="hidden overflow-x-auto md:block">
                <table className="w-full table-fixed border-collapse">
                  <colgroup>
                    <col className="w-[76px]" />
                    <col />
                    <col className="w-[140px]" />
                    <col className="w-[130px]" />
                    <col className="w-[130px]" />
                    <col className="w-[100px]" />
                  </colgroup>
                  <thead className="bg-black/20">
                    <tr className="font-mono text-[10px] uppercase tracking-[0.14em] text-mute">
                      <th className="px-5 py-3 text-left font-medium">Rank</th>
                      <th className="px-4 py-3 text-left font-medium">Player</th>
                      <th className="px-5 py-3 text-right font-medium">Score</th>
                      <th className="px-5 py-3 text-right font-medium">Accuracy</th>
                      <th className="px-5 py-3 text-right font-medium">Best streak</th>
                      <th className="px-5 py-3 text-right font-medium">Runs</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map((entry) => (
                      <tr
                        key={`${entry.rank}-${entry.username}`}
                        className={cn(
                          "border-t border-line/50 transition-colors hover:bg-white/[0.025]",
                          entry.is_current_user && "bg-clutch/[0.045] hover:bg-clutch/[0.07]",
                        )}
                      >
                        <td className="px-5 py-3.5">
                          <RankBadge rank={entry.rank} />
                        </td>
                        <td className="px-4 py-3.5">
                          <Link
                            to={entry.username ? `/profile/${entry.username}` : "#"}
                            className="flex min-w-0 items-center gap-3"
                          >
                            <Avatar
                              name={entry.display_name || entry.username}
                              src={entry.avatar_url}
                              size="sm"
                            />
                            <span className="truncate text-sm font-semibold text-chalk">
                              {entry.display_name || entry.username}
                              {entry.is_current_user ? (
                                <span className="ml-2 font-mono text-[10px] uppercase tracking-[0.1em] text-clutch">
                                  You
                                </span>
                              ) : null}
                            </span>
                          </Link>
                        </td>
                        <td
                          className={cn(
                            "px-5 py-3.5 text-right font-display text-xl tabular-nums",
                            ratingTone(entry.score),
                          )}
                        >
                          {formatNumber(entry.score)}{" "}
                          <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-mute">
                            {scoreType}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-sm tabular-nums text-mute">
                          {entry.accuracy}%
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-sm tabular-nums text-mute">
                          <Flame className="mr-1 inline h-3.5 w-3.5 text-orange-400" />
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

              <div className="divide-y divide-line/50 md:hidden">
                {entries.map((entry) => (
                  <div
                    key={`${entry.rank}-${entry.username}`}
                    className={cn(
                      "grid grid-cols-[42px_minmax(0,1fr)_auto] items-center gap-3 px-3 py-3.5 sm:px-4",
                      entry.is_current_user && "bg-clutch/[0.045]",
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
                            <span className="ml-1.5 font-mono text-[9px] uppercase text-clutch">
                              You
                            </span>
                          ) : null}
                        </p>
                        <p className="truncate font-mono text-[10px] uppercase tracking-[0.08em] text-mute">
                          {entry.accuracy}% accuracy · {entry.best_streak} streak ·{" "}
                          {entry.games_played} runs
                        </p>
                      </div>
                    </Link>
                    <p
                      className={cn(
                        "text-right font-display text-xl tabular-nums",
                        ratingTone(entry.score),
                      )}
                    >
                      {formatNumber(entry.score)}
                      <span className="ml-1 font-mono text-[9px] uppercase tracking-[0.08em] text-mute">
                        {scoreType}
                      </span>
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {currentUser && !entries.some((entry) => entry.is_current_user) ? (
              <div className="mt-3 flex items-center gap-3 rounded-xl border border-clutch/25 bg-clutch/[0.04] px-4 py-3">
                <RankBadge rank={currentUser.rank} />
                <Avatar
                  name={currentUser.display_name || currentUser.username}
                  src={currentUser.avatar_url}
                  size="sm"
                />
                <div className="flex-1">
                  <p className="text-sm font-semibold text-chalk">
                    {currentUser.display_name || currentUser.username}
                    <span className="ml-2 font-mono text-[10px] uppercase tracking-[0.1em] text-clutch">
                      You
                    </span>
                  </p>
                  <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-mute">
                    {currentUser.accuracy}% accuracy · {currentUser.best_streak} streak
                  </p>
                </div>
                <p className="font-display text-xl text-chalk">
                  {formatNumber(currentUser.score)}{" "}
                  <span className="font-mono text-[10px] text-mute">{scoreType}</span>
                </p>
              </div>
            ) : null}
          </>
        )}

        <div className="mt-7 grid gap-3 sm:grid-cols-3">
          {[
            {
              icon: Users,
              title: "One shared ladder",
              body: "Every player is ranked on the same Clutch or Choke? board.",
            },
            {
              icon: Target,
              title: "Earned in-game",
              body: "Rankings come from completed sessions, so every point has a game behind it.",
            },
            {
              icon: Flame,
              title: "A fresh race",
              body: "Switch between today, this week, and all-time to find your next target.",
            },
          ].map(({ icon: Icon, title, body }) => (
            <div key={title} className="rounded-xl border border-line bg-ink-900/40 p-4 shadow-soft sm:p-5">
              <Icon className="h-4 w-4 text-clutch" />
              <p className="mt-3 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-chalk">
                {title}
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-mute">{body}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
