import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  Download,
  Flame,
  Home,
  Play,
  Share2,
  Target,
  Trophy,
  XCircle,
  Zap,
} from "lucide-react";
import { api, getGuestToken, saveGuestToken } from "../lib/api";
import { useAuth } from "../providers/AuthProvider";
import { useToast } from "../providers/ToastProvider";
import {
  cn,
  formatNumber,
  ratingTone,
} from "../lib/utils";
import { createResultCard, resultShareText } from "../lib/shareCard";
import { usePageTitle } from "../lib/usePageTitle";
import { Avatar } from "../components/Avatar";
import { DifficultyBadge } from "../components/Badges";
import { Modal } from "../components/Modal";
import { ErrorState, LoadingState, Spinner } from "../components/States";

const ratings = [
  { label: "Spectator", min: 0, max: 299, tone: "text-mute", border: "border-line" },
  { label: "Average Chat Member", min: 300, max: 499, tone: "text-orange-300", border: "border-orange-400/30" },
  { label: "Certified Gamer", min: 500, max: 699, tone: "text-cyan-300", border: "border-cyan-400/30" },
  { label: "Clutch Expert", min: 700, max: 899, tone: "text-clutch", border: "border-clutch/30" },
  { label: "Absolute Prediction Machine", min: 900, max: Infinity, tone: "text-signal", border: "border-signal/30" },
];

function AccuracyRing({ accuracy }) {
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - Math.min(100, accuracy || 0) / 100);
  return (
    <div className="relative flex h-32 w-32 items-center justify-center">
      <svg viewBox="0 0 100 100" className="h-32 w-32 -rotate-90">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="#22272c" strokeWidth="6" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke="#37f3a1"
          strokeWidth="6"
          strokeLinecap="square"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-1000"
        />
      </svg>
      <div className="absolute text-center">
        <p className="font-display text-3xl text-chalk">{accuracy}%</p>
        <p className="font-mono text-[7px] uppercase tracking-[0.14em] text-mute">Accuracy</p>
      </div>
    </div>
  );
}

function ShareModal({ open, onClose, results }) {
  const { push } = useToast();
  const [blob, setBlob] = useState(null);
  const [imageUrl, setImageUrl] = useState(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    let url;
    setBusy(true);
    setReady(false);
    createResultCard(results)
      .then((created) => {
        if (!active || !created) return;
        setBlob(created);
        url = URL.createObjectURL(created);
        setImageUrl(url);
        setReady(true);
      })
      .catch(() => {
        if (active) push({ title: "Could not build card", tone: "error" });
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, results]);

  const download = () => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `clutch-or-choke-${results.total_score || 0}-points.png`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    push({ title: "Card downloaded", description: "Drop it in Discord or your group chat.", tone: "success" });
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(resultShareText(results));
      push({ title: "Result copied", tone: "success" });
    } catch {
      push({ title: "Clipboard unavailable", description: "Download the card instead.", tone: "error" });
    }
  };

  const nativeShare = async () => {
    if (!navigator.share) {
      await copy();
      return;
    }
    try {
      const file = blob ? new File([blob], "clutch-or-choke.png", { type: "image/png" }) : null;
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: "CLUTCH OR CHOKE?",
          text: resultShareText(results),
          files: [file],
        });
      } else {
        await navigator.share({
          title: "CLUTCH OR CHOKE?",
          text: resultShareText(results),
          url: window.location.origin,
        });
      }
    } catch {
      /* the user dismissed the share sheet */
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Share your result"
      subtitle="A 1200 × 630 card for Discord and social."
      width="max-w-3xl"
      footer={
        <>
          <button type="button" onClick={copy} className="btn-ghost btn-sm">
            <Copy className="h-3.5 w-3.5" /> Copy text
          </button>
          <button type="button" onClick={download} disabled={!ready} className="btn-outline btn-sm">
            <Download className="h-3.5 w-3.5" /> Download PNG
          </button>
          <button type="button" onClick={nativeShare} disabled={!ready} className="btn-primary btn-sm">
            <Share2 className="h-3.5 w-3.5" /> Share
          </button>
        </>
      }
    >
      <div className="flex aspect-[1200/630] items-center justify-center border border-line bg-ink-950">
        {busy || !imageUrl ? (
          <div className="flex flex-col items-center gap-3">
            <Spinner className="h-5 w-5 text-clutch" />
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-mute">Building share card</p>
          </div>
        ) : (
          <img src={imageUrl} alt="Shareable result card" className="max-h-full w-full object-contain" />
        )}
      </div>
              <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-mute/60">
                Session result links are private by design. Share the image, not a session URL.
              </p>
    </Modal>
  );
}

function StatBlock({ label, value, sub, icon: Icon, accent }) {
  return (
    <div className="rounded-xl border border-line bg-ink-850/70 p-4 shadow-soft">
      <div className="flex items-center justify-between">
        <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-mute">{label}</p>
        {Icon ? <Icon className={cn("h-3.5 w-3.5", accent || "text-mute")} /> : null}
      </div>
      <p className="mt-3 font-display text-3xl leading-none text-chalk">{value}</p>
      {sub ? <p className="mt-1.5 font-mono text-[8px] uppercase tracking-[0.11em] text-mute">{sub}</p> : null}
    </div>
  );
}

export default function ResultsPage() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuth();
  const { push } = useToast();
  const [shareOpen, setShareOpen] = useState(false);

  const resultsQuery = useQuery({
    queryKey: ["results", sessionId],
    queryFn: () => api(`/api/sessions/${sessionId}/results/`, { guestToken: getGuestToken(sessionId) }),
    retry: false,
    refetchOnWindowFocus: false,
  });

  usePageTitle(
    resultsQuery.data ? `${resultsQuery.data.total_score} points · Results` : "Results",
  );

  const playAgain = useMutation({
    mutationFn: (modeSlug) =>
      api("/api/sessions/start/", {
        method: "POST",
        body: { game_mode: modeSlug },
      }),
    onSuccess: (session) => {
      if (session.guest_token) saveGuestToken(session.id, session.guest_token);
      navigate(`/session/${session.id}`, { replace: true });
    },
    onError: (error) => {
      push({ title: "Could not start another run", description: error.message, tone: "error" });
    },
  });

  if (resultsQuery.isLoading) return <LoadingState label="Calculating final report" full />;
  if (resultsQuery.isError) {
    return (
      <div className="site-container py-20">
        <ErrorState
          title={resultsQuery.error?.status === 403 ? "This result is private" : "Report unavailable"}
          message={
            resultsQuery.error?.status === 403
              ? "Guest results require the browser token from the run. Create an account to keep permanent history."
              : resultsQuery.error.message
          }
          onRetry={() => resultsQuery.refetch()}
        />
        <div className="mt-4 flex justify-center">
          <Link to="/play/clutch-or-choke" className="btn-primary">
            <Play className="h-3.5 w-3.5" /> Start a run
          </Link>
        </div>
      </div>
    );
  }

  const results = resultsQuery.data;
  const mode = results.mode;
  const rounds = results.rounds || [];
  const correctLabel = (answer) =>
    answer === "positive" ? mode?.positive_label || "CLUTCH" : mode?.negative_label || "CHOKE";
  const wrong = results.total_rounds - results.correct_predictions;
  const currentRatingIndex = ratings.findIndex((rating) => results.total_score >= rating.min && results.total_score <= rating.max);
  const playerName = results.player?.display_name || "Guest";

  return (
    <div>
      <section className="relative overflow-hidden border-b border-line/60">
        <div className="absolute inset-0 grid-bg opacity-50" />
        <div className="pointer-events-none absolute -right-24 top-0 h-[500px] w-[500px] rounded-full bg-clutch/[0.07] blur-[120px]" />
        <div className="pointer-events-none absolute left-0 top-40 h-[300px] w-[300px] rounded-full bg-choke/[0.06] blur-[100px]" />
        <div className="site-container relative py-10 sm:py-16">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Link to="/games" className="inline-flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.16em] text-mute hover:text-chalk">
              <Home className="h-3.5 w-3.5" /> Game library
            </Link>
            <div className="flex items-center gap-2">
              {results.challenge ? (
                <span className="chip border-signal/25 text-signal">{results.challenge.name}</span>
              ) : null}
              <span className="chip">Final report</span>
            </div>
          </div>

          <div className="mt-8 grid gap-10 lg:grid-cols-[1.2fr_0.8fr] lg:items-end">
            <div className="animate-fade-up">
              <p className="eyebrow flex items-center gap-2 text-clutch">
                <span className="h-px w-7 bg-clutch" /> Run complete · {mode?.title}
              </p>
              <div className="mt-4 flex flex-wrap items-end gap-x-5 gap-y-2">
                <p className="font-display text-[clamp(88px,15vw,190px)] leading-[0.82] text-chalk">
                  {formatNumber(results.total_score)}
                </p>
                <div className="pb-2">
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-clutch">Points</p>
                  <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.13em] text-mute">
                    {results.correct_predictions} correct · {wrong} missed
                  </p>
                </div>
              </div>
              <h1 className={cn("mt-4 font-display text-3xl uppercase leading-none sm:text-4xl", ratingTone(results.total_score))}>
                {results.rating}
              </h1>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Avatar name={playerName} src={results.player?.avatar_url} size="sm" />
                <div>
                  <p className="text-sm font-semibold text-chalk">{playerName}</p>
                  <p className="font-mono text-[8px] uppercase tracking-[0.13em] text-mute">
                    {results.is_guest ? "Guest run · unranked" : "Verified run · saved to profile"}
                  </p>
                </div>
              </div>

              <div className="mt-7 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => playAgain.mutate(mode.slug)}
                  disabled={playAgain.isPending}
                  className="btn-primary"
                >
                  {playAgain.isPending ? <Spinner className="h-4 w-4" /> : <Play className="h-3.5 w-3.5 fill-current" />}
                  Play again
                </button>
                <button type="button" onClick={() => setShareOpen(true)} className="btn-outline">
                  <Share2 className="h-3.5 w-3.5" /> Share result
                </button>
                <Link to="/leaderboard" className="btn-ghost">
                  <Trophy className="h-3.5 w-3.5" /> Leaderboard
                </Link>
              </div>
            </div>

            <div className="animate-fade-up animate-delay-2 rounded-2xl border border-line bg-ink-850/80 p-5 shadow-card sm:p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="eyebrow">Performance card</p>
                  <p className="mt-2 font-display text-2xl uppercase text-chalk">The verdict</p>
                </div>
                <span className="font-mono text-[8px] uppercase tracking-[0.14em] text-mute">
                  {results.best_streak} streak
                </span>
              </div>
              <div className="mt-5 flex items-center gap-6">
                <AccuracyRing accuracy={results.accuracy} />
                <div className="flex-1 space-y-3">
                  <div>
                    <p className="font-mono text-[8px] uppercase tracking-[0.13em] text-mute">Correct calls</p>
                    <p className="mt-1 font-display text-2xl text-clutch">
                      {results.correct_predictions}<span className="text-mute">/{results.total_rounds}</span>
                    </p>
                  </div>
                  <div>
                    <p className="font-mono text-[8px] uppercase tracking-[0.13em] text-mute">Highest round</p>
                    <p className="mt-1 font-display text-2xl text-chalk">+{results.highest_round_score}</p>
                  </div>
                </div>
              </div>
              <div className="mt-6 border-t border-line/60 pt-4">
                <div className="flex justify-between font-mono text-[8px] uppercase tracking-[0.12em] text-mute">
                  <span>Read quality</span>
                  <span>{results.accuracy >= 80 ? "Sharp" : results.accuracy >= 60 ? "Above average" : "Needs work"}</span>
                </div>
                <div className="mt-2 h-1.5 bg-line">
                  <div className="h-full bg-clutch" style={{ width: `${Math.max(3, results.accuracy)}%` }} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="site-container py-10 sm:py-14">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <StatBlock label="Correct" value={results.correct_predictions} sub={`of ${results.total_rounds}`} icon={CheckCircle2} accent="text-clutch" />
          <StatBlock label="Incorrect" value={wrong} sub="no points" icon={XCircle} accent="text-choke" />
          <StatBlock label="Accuracy" value={`${results.accuracy}%`} sub="run average" icon={Target} accent="text-signal" />
          <StatBlock label="Best streak" value={results.best_streak} sub="consecutive hits" icon={Flame} accent="text-orange-400" />
          <StatBlock label="Highest round" value={`+${results.highest_round_score}`} sub="single clip" icon={Zap} accent="text-cyan-300" />
          <StatBlock label="Perfect bonus" value={`+${results.score_breakdown?.perfect_bonus ?? 0}`} sub={results.score_breakdown?.perfect_bonus ? `flawless ${results.total_rounds}` : "not earned"} icon={Trophy} accent="text-signal" />
        </div>

        {results.is_guest ? (
          <div className="mt-4 flex flex-col justify-between gap-4 rounded-xl border border-signal/25 bg-signal/[0.04] p-5 sm:flex-row sm:items-center">
            <div>
              <p className="font-mono text-[9px] font-bold uppercase tracking-[0.15em] text-signal">
                This run is not on the board
              </p>
              <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-mute">
                Guest scores are not saved to a profile or official rankings. Create an account
                before your next run to keep XP, achievements, and leaderboard placement.
              </p>
            </div>
            <Link to="/register" className="btn-primary btn-sm shrink-0">
              Create account <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : null}

        <div className="mt-10 grid gap-6 lg:grid-cols-[1fr_340px]">
          <section>
            <div className="mb-4 flex items-end justify-between">
              <div>
                <p className="eyebrow">Round by round</p>
                <h2 className="mt-2 display text-3xl text-chalk sm:text-4xl">The tape doesn't lie</h2>
              </div>
              <span className="font-mono text-[9px] uppercase tracking-[0.13em] text-mute">
                {rounds.length} clips
              </span>
            </div>
            <div className="divide-y divide-line/50 overflow-hidden rounded-xl border border-line bg-ink-850/60 shadow-soft">
              {rounds.map((round) => {
                const prediction = round.prediction;
                const correct = prediction?.is_correct;
                return (
                  <div
                    key={round.clip.id}
                    className={cn(
                      "flex flex-col gap-3 p-3.5 transition-colors sm:flex-row sm:items-center sm:gap-4",
                      correct ? "hover:bg-clutch/[0.025]" : "hover:bg-choke/[0.025]",
                    )}
                  >
                    <div className="relative h-16 w-28 shrink-0 overflow-hidden border border-line/70 bg-ink-900">
                      {round.clip.poster_url ? (
                        <img src={round.clip.poster_url} alt="" className="h-full w-full object-cover opacity-70" loading="lazy" />
                      ) : null}
                      <span className="absolute left-1 top-1 bg-black/60 px-1 py-0.5 font-mono text-[7px] text-white/60">
                        {String(round.order).padStart(2, "0")}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-base uppercase text-chalk">{round.clip.title}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[8px] uppercase tracking-[0.1em] text-mute">
                        <span>{round.clip.context?.agent || "—"}</span>
                        <span className="text-line">/</span>
                        <span>{round.clip.context?.map || round.clip.context?.type || "VCT POV"}</span>
                        <span className="text-line">/</span>
                        <span className={correct ? "text-clutch" : "text-choke"}>
                          Called {correctLabel(prediction?.selected_answer)}
                        </span>
                        {!correct ? (
                          <>
                            <span className="text-line">/</span>
                            <span className="text-mute">Actually {correctLabel(prediction?.correct_answer)}</span>
                          </>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3 sm:flex-col sm:items-end sm:gap-1">
                      <span className={cn("font-display text-xl", correct ? "text-clutch" : "text-choke")}>
                        +{prediction?.points_awarded || 0}
                        {prediction?.bonus_points ? (
                          <span className="ml-1 font-mono text-[8px] text-signal">+{prediction.bonus_points}</span>
                        ) : null}
                      </span>
                      <span className="flex items-center gap-1 font-mono text-[8px] uppercase tracking-[0.1em] text-mute">
                        {correct ? <CheckCircle2 className="h-3 w-3 text-clutch" /> : <XCircle className="h-3 w-3 text-choke" />}
                        {correct ? "Hit" : "Miss"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <aside className="space-y-4">
            <div className="rounded-xl border border-line bg-ink-850/70 p-5 shadow-soft">
              <p className="eyebrow">Rating ladder</p>
              <div className="mt-4 space-y-1.5">
                {ratings.map((rating, index) => {
                  const active = index === currentRatingIndex;
                  return (
                    <div
                      key={rating.label}
                      className={cn(
                        "flex items-center justify-between border px-3 py-2.5",
                        active ? `${rating.border} bg-white/[0.035]` : "border-transparent",
                      )}
                    >
                      <span className={cn("font-mono text-[9px] uppercase tracking-[0.1em]", active ? rating.tone : "text-mute/60")}>
                        {rating.label}
                      </span>
                      <span className="font-mono text-[8px] text-mute">
                        {rating.max === Infinity ? "900+" : `${rating.min}–${rating.max}`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-line bg-ink-850/70 p-5 shadow-soft">
              <div className="flex items-center justify-between">
                <p className="eyebrow">Score anatomy</p>
                <Trophy className="h-4 w-4 text-signal" />
              </div>
              <div className="mt-4 space-y-2.5 font-mono text-[10px] uppercase tracking-[0.1em]">
                <div className="flex justify-between text-mute">
                  <span>Base points</span>
                  <span className="text-chalk">{results.score_breakdown?.base_points ?? 0}</span>
                </div>
                <div className="flex justify-between text-mute">
                  <span>Streak bonuses</span>
                  <span className="text-chalk">+{results.score_breakdown?.streak_bonus ?? 0}</span>
                </div>
                <div className="flex justify-between text-mute">
                  <span>Perfect bonus</span>
                  <span className="text-chalk">+{results.score_breakdown?.perfect_bonus ?? 0}</span>
                </div>
                <div className="flex justify-between border-t border-line/60 pt-2.5 text-chalk">
                  <span>Total</span>
                  <span className="text-clutch">{results.total_score}</span>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-line bg-ink-850/70 p-5 shadow-soft">
              <div className="flex items-center justify-between">
                <p className="eyebrow">Achievements</p>
                <Trophy className="h-4 w-4 text-signal" />
              </div>
              {results.achievements?.length ? (
                <div className="mt-3 space-y-2">
                  {results.achievements.map((achievement) => (
                    <div key={achievement.code} className="flex items-start gap-2.5 rounded-lg border border-line/60 p-2.5">
                      <Trophy className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal" />
                      <div>
                        <p className="text-xs font-semibold text-chalk">{achievement.name}</p>
                        <p className="mt-0.5 text-[10px] leading-relaxed text-mute">{achievement.description}</p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-xs leading-relaxed text-mute">
                  {results.is_guest
                    ? "Achievements unlock on signed-in accounts."
                    : "No achievements yet. Keep calling rounds."}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-line bg-ink-850/70 p-5 shadow-soft">
              <p className="eyebrow">Next move</p>
              <div className="mt-3 space-y-2">
                <button
                  type="button"
                  onClick={() => playAgain.mutate(mode.slug)}
                  disabled={playAgain.isPending}
                  className="btn-primary w-full"
                >
                  <Play className="h-3.5 w-3.5 fill-current" /> Run it again
                </button>
                <button type="button" onClick={() => setShareOpen(true)} className="btn-outline w-full">
                  <Share2 className="h-3.5 w-3.5" /> Share card
                </button>
                {isAuthenticated && results.player?.username === user?.username ? (
                  <Link to={`/profile/${user.username}`} className="btn-ghost w-full">
                    View profile <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                ) : null}
              </div>
            </div>
          </aside>
        </div>
      </div>

      <ShareModal open={shareOpen} onClose={() => setShareOpen(false)} results={results} />
    </div>
  );
}
