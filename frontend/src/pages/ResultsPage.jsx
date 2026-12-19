import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  Download,
  Home,
  Play,
  Share2,
  Trophy,
  XCircle,
} from "lucide-react";
import { api, getGuestToken, saveGuestToken } from "../lib/api";
import { useAuth } from "../providers/AuthProvider";
import { useToast } from "../providers/ToastProvider";
import { cn, formatNumber, ratingTone } from "../lib/utils";
import { createResultCard, resultShareText } from "../lib/shareCard";
import { usePageTitle } from "../lib/usePageTitle";
import { Avatar } from "../components/Avatar";
import { Modal } from "../components/Modal";
import { ErrorState, LoadingState, Spinner } from "../components/States";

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
        if (active) push({ title: "Could not build share card", tone: "error" });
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
    anchor.download = `vct-instinct-${results.total_score || 0}-points.png`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    push({ title: "Card downloaded", tone: "success" });
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(resultShareText(results));
      push({ title: "Result copied to clipboard", tone: "success" });
    } catch {
      push({ title: "Clipboard unavailable", description: "Download the PNG instead.", tone: "error" });
    }
  };

  const nativeShare = async () => {
    if (!navigator.share) {
      await copy();
      return;
    }
    try {
      const file = blob ? new File([blob], "vct-instinct.png", { type: "image/png" }) : null;
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: "VCT Instinct — Clutch or Choke?",
          text: resultShareText(results),
          files: [file],
        });
      } else {
        await navigator.share({
          title: "VCT Instinct — Clutch or Choke?",
          text: resultShareText(results),
          url: window.location.origin,
        });
      }
    } catch {
      /* user dismissed share sheet */
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Share your result"
      subtitle="1200 × 630 result card for Discord or social."
      width="max-w-3xl"
      footer={
        <>
          <button type="button" onClick={copy} className="btn-ghost btn-sm">
            <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Copy text
          </button>
          <button type="button" onClick={download} disabled={!ready} className="btn-outline btn-sm">
            <Download className="h-3.5 w-3.5" aria-hidden="true" /> Download PNG
          </button>
          <button type="button" onClick={nativeShare} disabled={!ready} className="btn-primary btn-sm">
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" /> Share
          </button>
        </>
      }
    >
      <div className="flex aspect-[1200/630] items-center justify-center overflow-hidden rounded-lg border border-line bg-ink-950">
        {busy || !imageUrl ? (
          <div className="flex flex-col items-center gap-3">
            <Spinner className="h-5 w-5 text-clutch" />
            <p className="text-xs text-mute">Building share card…</p>
          </div>
        ) : (
          <img src={imageUrl} alt="Shareable result card" className="max-h-full w-full object-contain" />
        )}
      </div>
    </Modal>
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
    resultsQuery.data ? `${resultsQuery.data.total_score} pts · Results` : "Results",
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

  if (resultsQuery.isLoading) return <LoadingState label="Loading results" full />;
  if (resultsQuery.isError) {
    return (
      <div className="site-container py-20">
        <ErrorState
          title={resultsQuery.error?.status === 403 ? "This result is private" : "Results unavailable"}
          message={
            resultsQuery.error?.status === 403
              ? "Guest results require the browser token from the run. Create an account to save history."
              : resultsQuery.error.message
          }
          onRetry={() => resultsQuery.refetch()}
        />
        <div className="mt-4 flex justify-center">
          <Link to="/play/clutch-or-choke" className="btn-primary">
            <Play className="h-4 w-4 fill-current" aria-hidden="true" /> Start a run
          </Link>
        </div>
      </div>
    );
  }

  const results = resultsQuery.data;
  const mode = results.mode;
  const rounds = results.rounds || [];
  const labelFor = (answer) =>
    answer === "positive" ? mode?.positive_label || "CLUTCH" : mode?.negative_label || "CHOKE";
  const playerName = results.player?.display_name || "Guest";

  // Per-outcome accuracy breakdown (Clutch clips vs Choke clips)
  const clutchRounds = rounds.filter((r) => r.prediction?.correct_answer === "positive");
  const chokeRounds = rounds.filter((r) => r.prediction?.correct_answer === "negative");
  const clutchHits = clutchRounds.filter((r) => r.prediction?.is_correct).length;
  const chokeHits = chokeRounds.filter((r) => r.prediction?.is_correct).length;

  return (
    <main>
      <section className="border-b border-line/70">
        <div className="site-container py-10 sm:py-14">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link to="/" className="inline-flex items-center gap-2 text-xs font-medium text-mute hover:text-chalk">
              <Home className="h-3.5 w-3.5" aria-hidden="true" /> Home
            </Link>
            {results.challenge ? (
              <span className="chip border-signal/35 text-signal">{results.challenge.name}</span>
            ) : null}
          </div>

          <div className="mt-6 grid gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:items-end">
            <div>
              <p className="eyebrow text-clutch">Run complete · {mode?.title}</p>
              <div className="mt-3 flex flex-wrap items-baseline gap-4">
                <p className="font-display text-[clamp(4rem,10vw,7.5rem)] leading-[0.88] tabular-nums text-chalk">
                  {formatNumber(results.total_score)}
                </p>
                <div>
                  <span className="block text-sm font-semibold text-clutch">points</span>
                  <span className="font-mono text-xs tabular-nums text-mute">
                    {results.correct_predictions}/{results.total_rounds} correct ({results.accuracy}%)
                  </span>
                </div>
              </div>
              <h1 className={cn("mt-3 font-display text-3xl uppercase", ratingTone(results.total_score))}>
                {results.rating}
              </h1>

              {/* Visual round-by-round hit/miss strip */}
              <div className="mt-5 flex flex-wrap gap-2" aria-label="Round results overview">
                {rounds.map((r) => {
                  const hit = r.prediction?.is_correct;
                  return (
                    <span
                      key={r.clip.id}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-mono text-xs font-semibold tabular-nums",
                        hit
                          ? "border-clutch/40 bg-clutch/10 text-clutch"
                          : "border-choke/40 bg-choke/10 text-choke",
                      )}
                    >
                      {hit ? (
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      R{r.order}
                    </span>
                  );
                })}
              </div>

              <div className="mt-7 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => playAgain.mutate(mode.slug)}
                  disabled={playAgain.isPending}
                  className="btn-primary"
                >
                  {playAgain.isPending ? (
                    <Spinner className="h-4 w-4" />
                  ) : (
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  )}
                  Play again
                </button>
                <button type="button" onClick={() => setShareOpen(true)} className="btn-outline">
                  <Share2 className="h-4 w-4" aria-hidden="true" /> Share result
                </button>
                <Link to="/leaderboard" className="btn-ghost">
                  <Trophy className="h-4 w-4" aria-hidden="true" /> Leaderboard
                </Link>
              </div>
            </div>

            <div className="rounded-xl border border-line bg-ink-900 p-5 sm:p-6">
              <div className="flex items-center gap-3 border-b border-line pb-4">
                <Avatar name={playerName} src={results.player?.avatar_url} size="sm" />
                <div>
                  <p className="text-sm font-semibold text-chalk">{playerName}</p>
                  <p className="text-xs text-mute">
                    {results.is_guest ? "Guest run (unranked)" : "Ranked run saved to profile"}
                  </p>
                </div>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-4">
                <div>
                  <dt className="text-xs text-mute">Clutch accuracy</dt>
                  <dd className="mt-1 font-mono text-lg font-bold tabular-nums text-clutch">
                    {clutchRounds.length
                      ? `${clutchHits}/${clutchRounds.length} (${Math.round((clutchHits / clutchRounds.length) * 100)}%)`
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-mute">Choke accuracy</dt>
                  <dd className="mt-1 font-mono text-lg font-bold tabular-nums text-choke">
                    {chokeRounds.length
                      ? `${chokeHits}/${chokeRounds.length} (${Math.round((chokeHits / chokeRounds.length) * 100)}%)`
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-mute">Best streak</dt>
                  <dd className="mt-1 font-mono text-lg font-bold tabular-nums text-chalk">
                    {results.best_streak}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-mute">Perfect bonus</dt>
                  <dd className="mt-1 font-mono text-lg font-bold tabular-nums text-signal">
                    +{results.score_breakdown?.perfect_bonus ?? 0}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </section>

      <div className="site-container py-10 sm:py-12">
        {results.is_guest ? (
          <div className="mb-8 flex flex-col justify-between gap-4 rounded-xl border border-signal/30 bg-signal/5 p-5 sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-semibold text-signal">Save your next run to the leaderboard</p>
              <p className="mt-1 text-xs leading-relaxed text-mute">
                Guest runs are great for practice, but only signed-in accounts keep XP and rankings.
              </p>
            </div>
            <Link to="/register" className="btn-primary btn-sm shrink-0">
              Create account <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <section>
            <div className="mb-4 flex items-baseline justify-between">
              <h2 className="display text-2xl text-chalk sm:text-3xl">Round breakdown</h2>
              <span className="font-mono text-xs tabular-nums text-mute">{rounds.length} clips</span>
            </div>
            <div className="divide-y divide-line/60 overflow-hidden rounded-xl border border-line bg-ink-900">
              {rounds.map((round) => {
                const prediction = round.prediction;
                const correct = prediction?.is_correct;
                return (
                  <div
                    key={round.clip.id}
                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-4"
                  >
                    <div className="relative h-16 w-28 shrink-0 overflow-hidden rounded-md border border-line bg-black">
                      {round.clip.poster_url ? (
                        <img
                          src={round.clip.poster_url}
                          alt=""
                          className="h-full w-full object-cover opacity-80"
                          loading="lazy"
                        />
                      ) : null}
                      <span className="absolute left-1.5 top-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-xs tabular-nums text-chalk">
                        {round.order}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-chalk">{round.clip.title}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-mute">
                        {round.clip.context?.map ? <span>{round.clip.context.map}</span> : null}
                        {round.clip.context?.players ? <span>· {round.clip.context.players}</span> : null}
                        <span className={correct ? "font-semibold text-clutch" : "font-semibold text-choke"}>
                          · Called {labelFor(prediction?.selected_answer)}
                        </span>
                        {!correct ? (
                          <span>· Outcome: {labelFor(prediction?.correct_answer)}</span>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3 sm:flex-col sm:items-end sm:gap-0.5">
                      <span
                        className={cn(
                          "font-mono text-base font-bold tabular-nums",
                          correct ? "text-clutch" : "text-choke",
                        )}
                      >
                        +{prediction?.points_awarded || 0}
                        {prediction?.bonus_points ? (
                          <span className="ml-1 text-xs text-signal">+{prediction.bonus_points}</span>
                        ) : null}
                      </span>
                      <span className="text-xs text-mute">{correct ? "Hit" : "Miss"}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <aside className="space-y-4">
            <div className="rounded-xl border border-line bg-ink-900 p-5">
              <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-mute">
                Score breakdown
              </h3>
              <dl className="mt-4 space-y-2.5 text-sm">
                <div className="flex justify-between text-mute">
                  <dt>Base points</dt>
                  <dd className="font-mono tabular-nums text-chalk">
                    {results.score_breakdown?.base_points ?? 0}
                  </dd>
                </div>
                <div className="flex justify-between text-mute">
                  <dt>Streak bonus</dt>
                  <dd className="font-mono tabular-nums text-chalk">
                    +{results.score_breakdown?.streak_bonus ?? 0}
                  </dd>
                </div>
                <div className="flex justify-between text-mute">
                  <dt>Perfect bonus</dt>
                  <dd className="font-mono tabular-nums text-chalk">
                    +{results.score_breakdown?.perfect_bonus ?? 0}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-line pt-2.5 font-semibold text-chalk">
                  <dt>Total</dt>
                  <dd className="font-mono tabular-nums text-clutch">
                    {formatNumber(results.total_score)}
                  </dd>
                </div>
              </dl>
            </div>

            {results.achievements?.length ? (
              <div className="rounded-xl border border-line bg-ink-900 p-5">
                <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-mute">
                  Achievements
                </h3>
                <ul className="mt-3 space-y-2">
                  {results.achievements.map((achievement) => (
                    <li
                      key={achievement.code}
                      className="flex items-start gap-2.5 rounded-lg border border-line/70 p-2.5"
                    >
                      <Trophy className="mt-0.5 h-4 w-4 shrink-0 text-signal" aria-hidden="true" />
                      <div>
                        <p className="text-xs font-semibold text-chalk">{achievement.name}</p>
                        <p className="mt-0.5 text-xs text-mute">{achievement.description}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {isAuthenticated && results.player?.username === user?.username ? (
              <Link to={`/profile/${user.username}`} className="btn-outline w-full">
                View your profile <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : null}
          </aside>
        </div>
      </div>

      <ShareModal open={shareOpen} onClose={() => setShareOpen(false)} results={results} />
    </main>
  );
}
