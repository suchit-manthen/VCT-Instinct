import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Crosshair,
  Flame,
  Lock,
  Play,
  Trophy,
  Zap,
} from "lucide-react";
import { api } from "../lib/api";
import { Avatar } from "../components/Avatar";
import { cn, formatNumber } from "../lib/utils";
import { usePageTitle } from "../lib/usePageTitle";

const steps = [
  {
    icon: Play,
    title: "Watch the setup",
    body: "Every clip is a real VCT round, paused right before the decisive moment.",
  },
  {
    icon: Lock,
    title: "Lock your call",
    body: "CLUTCH if the player closes it out. CHOKE if they throw it away. No take-backs.",
  },
  {
    icon: Crosshair,
    title: "See the reveal",
    body: "The clip plays through, the server scores it, and your run keeps building.",
  },
];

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
  const poster = home?.recent_clips?.[0]?.poster_url;
  const stats = home?.stats || {};
  const weeklyLeaders = weeklyBoardQuery.data?.entries?.slice(0, 5) || [];
  const clipCount = mode?.clip_count ?? stats.published_clips;

  return (
    <main>
      <section className="relative overflow-hidden border-b border-line/60">
        <div className="absolute inset-0 grid-bg opacity-40" />
        <div className="pointer-events-none absolute -right-24 top-0 h-[420px] w-[420px] rounded-full bg-clutch/[0.07] blur-[120px]" />
        <div className="site-container relative py-16 sm:py-24">
          <p className="eyebrow flex items-center gap-2 text-signal">
            <span className="h-1.5 w-1.5 bg-signal" />
            VCT archive · One read
          </p>
          <h1 className="mt-4 display text-[clamp(48px,8vw,96px)] leading-[0.88] text-chalk">
            Clutch
            <span className="text-mute"> or </span>
            <span className="text-choke">Choke?</span>
          </h1>
          <p className="mt-5 max-w-xl text-sm leading-relaxed text-mute sm:text-base">
            Watch real VALORANT Champions Tour rounds and call the moment before it
            happens. Does the player close it out, or throw it away? Your read, your
            score, your rank.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link to="/play/clutch-or-choke" className="btn-primary">
              <Play className="h-4 w-4" />
              Start a run
            </Link>
            <Link to="/leaderboard" className="btn-outline">
              <Trophy className="h-4 w-4" />
              Leaderboard
            </Link>
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-mute">
              {clipCount ? `${formatNumber(clipCount)} clips in rotation` : "Guest play enabled"}
            </span>
          </div>
        </div>
      </section>

      <section className="site-container py-10 sm:py-14">
        <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
          <Link
            to="/play/clutch-or-choke"
            className="group relative flex min-h-[340px] flex-col justify-end overflow-hidden rounded-2xl border border-line/80 bg-ink-900 shadow-card"
          >
            {poster ? (
              <img
                src={poster}
                alt=""
                className="absolute inset-0 h-full w-full object-cover opacity-35 transition duration-700 group-hover:scale-[1.03] group-hover:opacity-45"
              />
            ) : null}
            <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/70 to-ink-950/10" />
            <div className="relative flex flex-col p-5 sm:p-7">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.16em] text-clutch">
                  <span className="h-1.5 w-1.5 bg-clutch" />
                  Live now
                </span>
                <span className="chip">{mode?.default_rounds || 5} clips per run</span>
              </div>
              <p className="eyebrow mt-10 text-mute">Watch · Call · Reveal</p>
              <h2 className="mt-2 font-display text-4xl uppercase leading-none text-chalk sm:text-5xl">
                Clutch or Choke?
              </h2>
              <p className="mt-3 max-w-md text-[13px] leading-relaxed text-white/70">
                {mode?.description ||
                  "Read the round, lock your prediction before the stop point, then watch how it ends."}
              </p>
              <span className="btn-primary btn-sm mt-5 w-fit">
                Play the game
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </div>
          </Link>

          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-line/70 bg-ink-900/40 shadow-soft">
              {[
                {
                  value:
                    stats.predictions_made != null
                      ? formatNumber(stats.predictions_made)
                      : "—",
                  label: "Predictions",
                },
                {
                  value: stats.accuracy != null ? `${stats.accuracy}%` : "—",
                  label: "Accuracy",
                },
                {
                  value: stats.games_played != null ? formatNumber(stats.games_played) : "—",
                  label: "Runs played",
                },
                {
                  value: clipCount != null ? formatNumber(clipCount) : "—",
                  label: "Clips",
                },
              ].map((stat, index) => (
                <div
                  key={stat.label}
                  className={cn(
                    "px-3 py-4 text-center",
                    index % 2 === 1 && "border-l border-line/60",
                    index > 1 && "border-t border-line/60",
                  )}
                >
                  <p className="font-display text-2xl leading-none text-chalk sm:text-3xl">
                    {stat.value}
                  </p>
                  <p className="mt-1.5 font-mono text-[8px] uppercase tracking-[0.12em] text-mute">
                    {stat.label}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex-1 rounded-xl border border-line/70 bg-ink-900/40 p-5 shadow-soft">
              <p className="eyebrow flex items-center gap-2 text-signal">
                <Zap className="h-3.5 w-3.5" /> How a run works
              </p>
              <ol className="mt-4 space-y-4">
                {steps.map(({ icon: Icon, title, body }, index) => (
                  <li key={title} className="flex gap-3">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center border border-line bg-ink-850 text-clutch">
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-chalk">
                        {String(index + 1).padStart(2, "0")} · {title}
                      </p>
                      <p className="mt-1 text-[12px] leading-relaxed text-mute">{body}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      <section className="border-t border-line/60 bg-ink-900/35">
        <div className="site-container grid gap-7 py-10 sm:py-14 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
          <div>
            <p className="eyebrow flex items-center gap-2 text-signal">
              <Trophy className="h-3.5 w-3.5" /> Weekly ladder
            </p>
            <h2 className="mt-3 display text-4xl text-chalk sm:text-5xl">Who read it right?</h2>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-mute">
              The best Clutch or Choke? runs from this week. Guest runs count for
              practice, but only signed-in players make the board.
            </p>
            <Link to="/leaderboard" className="btn-outline btn-sm mt-5 w-fit">
              Open the leaderboard <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="overflow-hidden rounded-xl border border-line bg-ink-950/70 shadow-soft">
            {weeklyBoardQuery.isLoading ? (
              <p className="px-4 py-8 text-center text-sm text-mute">Loading this week’s ladder…</p>
            ) : weeklyLeaders.length ? (
              <ol>
                {weeklyLeaders.map((entry) => (
                  <li
                    key={entry.username}
                    className="grid grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-3 border-b border-line/60 px-3 py-3 last:border-b-0 sm:grid-cols-[40px_minmax(0,1fr)_100px_100px] sm:px-4"
                  >
                    <span
                      className={
                        entry.rank === 1
                          ? "font-display text-xl text-signal"
                          : "font-mono text-xs text-mute"
                      }
                    >
                      {String(entry.rank).padStart(2, "0")}
                    </span>
                    <Link to={`/profile/${entry.username}`} className="flex min-w-0 items-center gap-2.5">
                      <Avatar
                        name={entry.display_name || entry.username}
                        src={entry.avatar_url}
                        size="xs"
                      />
                      <span className="truncate text-sm font-semibold text-chalk">
                        {entry.display_name || entry.username}
                      </span>
                    </Link>
                    <span className="hidden font-mono text-[10px] uppercase tracking-[0.08em] text-mute sm:block">
                      {Math.round(entry.accuracy)}% accuracy
                    </span>
                    <span className="text-right font-display text-xl tabular-nums text-chalk">
                      {formatNumber(entry.score)}{" "}
                      <span className="font-mono text-[9px] text-mute">PTS</span>
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="px-5 py-9 text-center">
                <p className="font-display text-2xl text-chalk">A clean slate.</p>
                <p className="mt-2 text-sm text-mute">
                  Real player runs will appear here. Demo scores are excluded.
                </p>
                <Link to="/play/clutch-or-choke" className="btn-primary btn-sm mt-4">
                  Play Clutch or Choke?
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="border-t border-line/60 bg-ink-950">
        <div className="site-container flex flex-col items-start justify-between gap-5 py-10 sm:flex-row sm:items-center sm:py-12">
          <div className="flex items-center gap-4">
            <span className="flex h-11 w-11 items-center justify-center border border-choke/30 bg-choke/[0.06] text-choke">
              <Flame className="h-5 w-5" />
            </span>
            <div>
              <p className="font-display text-2xl uppercase leading-none text-chalk">
                Think you can read the round?
              </p>
              <p className="mt-1.5 text-sm text-mute">
                {clipCount ? `${formatNumber(clipCount)} real VCT moments are waiting.` : "Real VCT moments are waiting."}
              </p>
            </div>
          </div>
          <Link to="/play/clutch-or-choke" className="btn-primary btn-sm">
            Start a run <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </section>
    </main>
  );
}
