import { useMemo } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Flame,
  Lock,
  Play,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserRound,
} from "lucide-react";
import { api, ApiError, saveGuestToken } from "../lib/api";
import { useAuth } from "../providers/AuthProvider";
import { useToast } from "../providers/ToastProvider";
import { cn, difficultyLabel } from "../lib/utils";
import { usePageTitle } from "../lib/usePageTitle";
import { DifficultyBadge, StatusBadge } from "../components/Badges";
import { ErrorState, LoadingState, Spinner } from "../components/States";

const fallbackPoints = { easy: 100, medium: 125, hard: 150, insane: 200 };

export default function StartGamePage() {
  const { slug } = useParams();
  const [searchParams] = useSearchParams();
  const challengeSlug = searchParams.get("challenge");
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const { push } = useToast();

  const gameQuery = useQuery({
    queryKey: ["game", slug],
    queryFn: () => api(`/api/games/${slug}/`),
    retry: false,
  });
  const challengesQuery = useQuery({
    queryKey: ["challenges", slug],
    queryFn: () => api(`/api/challenges/?game_mode=${slug}`),
    staleTime: 60_000,
  });
  const homeQuery = useQuery({
    queryKey: ["home"],
    queryFn: () => api("/api/home/"),
    staleTime: 60_000,
  });

  const game = gameQuery.data;
  usePageTitle(game ? game.title : "Run Briefing");
  const challenge = useMemo(() => {
    if (!challengeSlug) return null;
    return (challengesQuery.data || []).find((item) => item.slug === challengeSlug) || null;
  }, [challengeSlug, challengesQuery.data]);
  const poster = homeQuery.data?.recent_clips?.[0]?.poster_url;
  const challengeMissing = Boolean(
    challengeSlug && !challengesQuery.isLoading && !challenge,
  );

  const startMutation = useMutation({
    mutationFn: () =>
      api("/api/sessions/start/", {
        method: "POST",
        body: {
          game_mode: slug,
          ...(challenge ? { challenge: challenge.slug } : {}),
        },
      }),
    onSuccess: (session) => {
      if (session.guest_token) saveGuestToken(session.id, session.guest_token);
      navigate(`/session/${session.id}`, { replace: true });
    },
    onError: (error) => {
      const message =
        error instanceof ApiError ? error.message : "Could not start this run.";
      push({ title: "Run not started", description: message, tone: "error" });
    },
  });

  if (gameQuery.isLoading) return <LoadingState label="Opening briefing" full />;
  if (gameQuery.isError) {
    return (
      <div className="site-container py-20">
        <ErrorState
          title="Mode unavailable"
          message={
            gameQuery.error?.status === 404
              ? "That game mode does not exist or has been retired."
              : gameQuery.error.message
          }
          onRetry={() => gameQuery.refetch()}
        />
      </div>
    );
  }

  const unavailable = game.is_coming_soon || game.clip_count === 0;
  const scoring = game.scoring || {};
  const basePoints = scoring.difficulty_points || fallbackPoints;
  const pointValues = Object.values(basePoints);
  const baseLow = pointValues.length ? Math.min(...pointValues) : 100;
  const baseHigh = pointValues.length ? Math.max(...pointValues) : 200;
  const streakThree = scoring.streak_bonus?.["3"] ?? 25;
  const streakFive = scoring.streak_bonus?.["5"] ?? 75;
  const perfectBonus = scoring.perfect_bonus ?? 250;
  const rounds = challenge?.rounds || game.default_rounds;

  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 grid-bg opacity-40" />
      <div className="pointer-events-none absolute -left-40 top-20 h-[500px] w-[500px] rounded-full bg-clutch/[0.05] blur-[110px]" />
      <div className="pointer-events-none absolute -right-20 bottom-0 h-[400px] w-[400px] rounded-full bg-choke/[0.05] blur-[100px]" />

      <div className="site-container relative py-8 sm:py-12">
        <Link
          to="/games"
          className="inline-flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.16em] text-mute transition-colors hover:text-chalk"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to library
        </Link>

        <div className="mt-8 grid gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:gap-14">
          <div className="animate-fade-up">
            <div className="flex flex-wrap items-center gap-2">
              <span className="border border-clutch/25 bg-clutch/[0.06] px-2.5 py-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-clutch">
                Run briefing
              </span>
              {challenge ? (
                <span className="border border-signal/25 bg-signal/[0.06] px-2.5 py-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-signal">
                  Challenge run
                </span>
              ) : null}
              <StatusBadge comingSoon={game.is_coming_soon} clipCount={game.clip_count} />
            </div>

            <h1 className="mt-6 display text-5xl text-chalk sm:text-7xl lg:text-[92px]">
              {game.title}
            </h1>
            <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.22em] text-clutch">
              {game.question}
            </p>
            <p className="mt-5 max-w-xl text-sm leading-relaxed text-mute sm:text-base">
              {game.description}
            </p>

            <div className="mt-8 grid gap-3 sm:grid-cols-3">
              {[
                {label: "Rounds", value: rounds, icon: Flame },
                { label: "Difficulty", value: difficultyLabel[game.difficulty] || game.difficulty, icon: ShieldCheck },
                { label: "Archive", value: game.clip_count, icon: Sparkles },
              ].map(({ label, value, icon: Icon }) => (
                <div key={label} className="rounded-xl border border-line bg-ink-850/70 p-4">
                  <Icon className="h-4 w-4 text-clutch" />
                  <p className="mt-3 font-display text-2xl uppercase text-chalk">{value}</p>
                  <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.14em] text-mute">
                    {label}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-8">
              <p className="eyebrow">Rules of engagement</p>
              <ul className="mt-4 space-y-3">
                {[
                  "The setup plays automatically and pauses before the decisive moment.",
                  "Pick CLUTCH or CHOKE, then lock it. Your answer cannot be changed.",
                  "The footage resumes after a short countdown. Your score updates instantly.",
                  "Complete all rounds to post a result. Guests can play, but only accounts rank.",
                ].map((line) => (
                  <li key={line} className="flex items-start gap-3 text-sm text-mute">
                    <span className="mt-1 flex h-4 w-4 shrink-0 items-center justify-center border border-clutch/30 text-clutch">
                      <Check className="h-2.5 w-2.5" />
                    </span>
                    {line}
                  </li>
                ))}
              </ul>
            </div>

            {poster ? (
              <div className="relative mt-9 max-w-xl overflow-hidden rounded-2xl border border-line shadow-card">
                <img src={poster} alt="" className="aspect-video w-full object-cover opacity-60" />
                <div className="absolute inset-0 video-shade" />
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-4">
                  <div>
                    <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-clutch">
                      First read
                    </p>
                    <p className="mt-1 font-display text-xl uppercase text-chalk">
                      {homeQuery.data?.recent_clips?.[0]?.title || "The setup starts here"}
                    </p>
                  </div>
                  <span className="chip border-white/10 bg-black/40 text-white/60">Setup only</span>
                </div>
              </div>
            ) : null}
          </div>

          <aside className="animate-fade-up animate-delay-2">
            <div className="sticky top-24 overflow-hidden rounded-2xl border border-line bg-ink-850/90 shadow-card">
              <div className="flex items-center justify-between border-b border-line/70 px-5 py-4">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-chalk">
                  Run config
                </span>
                <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-mute">
                  {challenge ? "Challenge" : "Standard"}
                </span>
              </div>

              <div className="space-y-4 p-5">
                {challenge ? (
                  <div className="rounded-xl border border-signal/25 bg-signal/[0.04] p-4">
                    <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-signal">
                      Featured challenge
                    </p>
                    <p className="mt-1.5 font-display text-xl uppercase text-chalk">{challenge.name}</p>
                    <p className="mt-1 text-xs leading-relaxed text-mute">{challenge.description}</p>
                  </div>
                ) : null}

                <div className="divide-y divide-line/50 border-y border-line/60">
                  <div className="flex items-center justify-between py-3">
                    <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-mute">
                      Round count
                    </span>
                    <span className="font-display text-lg text-chalk">
                      {rounds}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-3">
                    <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-mute">
                      Base points
                    </span>
                    <span className="font-display text-lg text-chalk">
                      {baseLow}–{baseHigh}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-3">
                    <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-mute">
                      Streak bonuses
                    </span>
                    <span className="font-display text-lg text-chalk">
                      +{streakThree} / +{streakFive}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-3">
                    <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-mute">
                      Perfect {rounds} bonus
                    </span>
                    <span className="font-display text-lg text-signal">+{perfectBonus}</span>
                  </div>
                </div>

                <div className="rounded-xl border border-line/70 bg-ink-950/60 p-3.5">
                  <div className="flex items-start gap-2.5">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-choke" />
                    <p className="text-[11px] leading-relaxed text-mute">
                      Scores are calculated by the server. Correct answers are never sent to the
                      browser before your prediction is locked.
                    </p>
                  </div>
                </div>

                {!isAuthenticated ? (
                  <div className="rounded-xl border border-signal/20 bg-signal/[0.04] p-3.5">
                    <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.14em] text-signal">
                      <UserRound className="h-3.5 w-3.5" /> Guest run
                    </p>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-mute">
                      You can play immediately. Guest scores are not saved to your profile or the
                      official leaderboards.{" "}
                      <Link to="/login" state={{ from: `/play/${slug}` }} className="text-chalk underline decoration-line underline-offset-4 hover:decoration-clutch">
                        Sign in
                      </Link>{" "}
                      to keep permanent progress.
                    </p>
                  </div>
                ) : (
                  <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.13em] text-clutch">
                    <Check className="h-3.5 w-3.5" /> Signed in as {user?.username} · progress saved
                  </p>
                )}

                {challengeMissing && !challengesQuery.isLoading ? (
                  <p className="rounded-lg border border-choke/20 bg-choke/[0.04] p-3 text-[11px] leading-relaxed text-choke">
                    The requested challenge is no longer live. This will start a standard run
                    instead.
                  </p>
                ) : null}

                <button
                  type="button"
                  onClick={() => startMutation.mutate()}
                  disabled={
                    unavailable ||
                    startMutation.isPending ||
                    (Boolean(challengeSlug) && challengesQuery.isLoading)
                  }
                  className={cn("btn-primary w-full", unavailable && "opacity-50")}
                >
                  {startMutation.isPending ? (
                    <>
                      <Spinner className="h-4 w-4" /> Preparing clips
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4 fill-current" /> Start run
                    </>
                  )}
                </button>
                {unavailable ? (
                  <p className="text-center font-mono text-[9px] uppercase tracking-[0.12em] text-mute">
                    This mode needs published clips before it can go live.
                  </p>
                ) : (
                  <p className="text-center font-mono text-[9px] uppercase tracking-[0.12em] text-mute/60">
                    No retakes · {rounds} calls · one score
                  </p>
                )}
              </div>
              <div className="flex items-center justify-between border-t border-line/60 bg-ink-900/60 px-5 py-3">
                <span className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.13em] text-mute">
                  <Trophy className="h-3 w-3" /> Official rankings require an account
                </span>
                <Link to="/leaderboard" className="text-mute hover:text-chalk" aria-label="Leaderboard">
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
