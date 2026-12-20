import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  Download,
  Film,
  Home,
  Image,
  Play,
  Share2,
  Trophy,
  XCircle,
} from "lucide-react";
import { api, getGuestToken } from "../lib/api";
import { useStartRun } from "../lib/useStartRun";
import { useAuth } from "../providers/AuthProvider";
import { useToast } from "../providers/ToastProvider";
import { cn, formatNumber, ratingTone } from "../lib/utils";
import { createResultCard, resultShareText } from "../lib/shareCard";
import { usePageTitle } from "../lib/usePageTitle";
import { Avatar } from "../components/Avatar";
import { Modal } from "../components/Modal";
import { ErrorState, LoadingState, Spinner } from "../components/States";
import { ReplayVideo } from "../features/gameplay/ResultPanel";
import { SuggestClipModal } from "../features/submissions/SuggestClipModal";

function ShareModal({ open, onClose, results }) {
  const { push } = useToast();
  const [blob, setBlob] = useState(null);
  const [imageUrl, setImageUrl] = useState(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  const canNativeShare = typeof navigator !== "undefined" && Boolean(navigator.share);
  const canCopyImage =
    typeof navigator !== "undefined" &&
    typeof window !== "undefined" &&
    Boolean(navigator.clipboard?.write && window.ClipboardItem);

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

  const copySummary = async () => {
    try {
      await navigator.clipboard.writeText(resultShareText(results));
      push({ title: "Result summary copied", description: "Paste straight into Discord or chat.", tone: "success" });
    } catch {
      push({ title: "Clipboard unavailable", description: "Download the PNG instead.", tone: "error" });
    }
  };

  const copyImage = async () => {
    if (!blob || !canCopyImage) {
      download();
      return;
    }
    try {
      await navigator.clipboard.write([new window.ClipboardItem({ "image/png": blob })]);
      push({ title: "Card image copied", description: "Ctrl+V straight into Discord.", tone: "success" });
    } catch {
      download();
    }
  };

  const nativeShare = async () => {
    if (!canNativeShare) return;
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
      subtitle="1200 × 630 spoiler-free scorecard for Discord or social."
      width="max-w-3xl"
      footer={
        <>
          <button type="button" onClick={copySummary} className="btn-ghost btn-sm">
            <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Copy summary
          </button>
          <button type="button" onClick={download} disabled={!ready} className="btn-outline btn-sm">
            <Download className="h-3.5 w-3.5" aria-hidden="true" /> Download PNG
          </button>
          {canCopyImage ? (
            <button
              type="button"
              onClick={copyImage}
              disabled={!ready}
              className={canNativeShare ? "btn-outline btn-sm" : "btn-primary btn-sm"}
            >
              <Image className="h-3.5 w-3.5" aria-hidden="true" /> Copy image
            </button>
          ) : null}
          {canNativeShare ? (
            <button type="button" onClick={nativeShare} disabled={!ready} className="btn-primary btn-sm">
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" /> Share
            </button>
          ) : null}
        </>
      }
    >
      <div className="flex aspect-[1200/630] items-center justify-center overflow-hidden rounded-[4px] border border-line bg-ink-950">
        {busy || !imageUrl ? (
          <div className="flex flex-col items-center gap-3">
            <Spinner className="h-5 w-5 text-brand" />
            <p className="text-xs text-mute">Building share card…</p>
          </div>
        ) : (
          <img
            src={imageUrl}
            alt="Shareable VCT Instinct result card"
            className="max-h-full w-full object-contain"
          />
        )}
      </div>
    </Modal>
  );
}

export default function ResultsPage() {
  const { sessionId } = useParams();
  const { isAuthenticated, user } = useAuth();
  const startRun = useStartRun();
  const [shareOpen, setShareOpen] = useState(false);
  const [replayRound, setReplayRound] = useState(null);
  const [suggestOpen, setSuggestOpen] = useState(false);

  const resultsQuery = useQuery({
    queryKey: ["results", sessionId],
    queryFn: () =>
      api(`/api/sessions/${sessionId}/results/`, { guestToken: getGuestToken(sessionId) }),
    retry: false,
    refetchOnWindowFocus: false,
  });

  usePageTitle(
    resultsQuery.data ? `${resultsQuery.data.total_score} pts · Results` : "Results",
  );

  if (resultsQuery.isLoading) return <LoadingState label="Loading results" full />;
  if (resultsQuery.isError) {
    return (
      <div className="site-container py-20">
        <ErrorState
          title={resultsQuery.error?.status === 403 ? "This result is private" : "Results unavailable"}
          message={
            resultsQuery.error?.status === 403
              ? "Guest results are only viewable on the browser where the run was played. Create an account to save permanent history."
              : resultsQuery.error.message
          }
          onRetry={() => resultsQuery.refetch()}
        />
        <div className="mt-5 flex justify-center">
          <button
            type="button"
            onClick={() => startRun.mutate({})}
            disabled={startRun.isPending}
            className="btn-primary"
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" /> Start a run
          </button>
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

  const clutchRounds = rounds.filter(
    (r) => (r.reveal?.correct_answer || r.prediction?.correct_answer) === "positive",
  );
  const chokeRounds = rounds.filter(
    (r) => (r.reveal?.correct_answer || r.prediction?.correct_answer) === "negative",
  );
  const clutchHits = clutchRounds.filter((r) => r.prediction?.is_correct).length;
  const chokeHits = chokeRounds.filter((r) => r.prediction?.is_correct).length;
  const strongRun = (results.accuracy || 0) >= 60;

  return (
    <div>
      <section className="border-b border-line bg-ink-900">
        <div className="site-container py-10 sm:py-14">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-xs font-semibold text-mute hover:text-chalk"
            >
              <Home className="h-3.5 w-3.5" aria-hidden="true" /> Home
            </Link>
            {results.session_type === "daily" ? (
              <span className="chip border-signal/40 bg-signal/10 text-signal">
                Daily Challenge
              </span>
            ) : results.challenge ? (
              <span className="chip border-signal/35 text-signal">{results.challenge.name}</span>
            ) : null}
          </div>

          <div className="mt-6 grid gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:items-end">
            <div>
              <div className="flex flex-wrap items-baseline gap-4">
                <p className="font-display text-[clamp(4rem,10vw,7.5rem)] leading-[0.88] tabular-nums text-chalk">
                  {formatNumber(results.total_score)}
                </p>
                <div>
                  <span className="block text-sm font-bold text-brand">points</span>
                  <span className="text-xs text-mute">
                    <span className="font-mono tabular-nums">
                      {results.correct_predictions}/{results.total_rounds}
                    </span>{" "}
                    correct (
                    <span className="font-mono tabular-nums">{results.accuracy}%</span>)
                  </span>
                </div>
              </div>
              <h1
                className={cn(
                  "mt-3 font-display text-3xl uppercase",
                  ratingTone(results.total_score),
                )}
              >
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
                        "inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-1.5 font-mono text-xs font-bold tabular-nums",
                        hit
                          ? "border-clutch/45 bg-clutch/10 text-clutch"
                          : "border-brand/45 bg-brand/10 text-brand",
                      )}
                    >
                      {hit ? (
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      R{r.order}
                      <span className="sr-only"> {hit ? "Hit" : "Miss"}</span>
                    </span>
                  );
                })}
              </div>

              <div className="mt-7 flex flex-wrap gap-2.5">
                {results.session_type === "daily" ? (
                  <Link to="/leaderboard" className="btn-primary">
                    <Trophy className="h-4 w-4" aria-hidden="true" /> Daily leaderboard
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => startRun.mutate({ slug: mode?.slug || "clutch-or-choke" })}
                    disabled={startRun.isPending}
                    className="btn-primary"
                  >
                    {startRun.isPending ? (
                      <Spinner className="h-4 w-4" />
                    ) : (
                      <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                    )}
                    Play again
                  </button>
                )}
                <button type="button" onClick={() => setShareOpen(true)} className="btn-outline">
                  <Share2 className="h-4 w-4" aria-hidden="true" /> Share result
                </button>
                {results.session_type === "daily" ? (
                  <Link to="/" className="btn-ghost">
                    <Home className="h-4 w-4" aria-hidden="true" /> New clips at 00:00 UTC
                  </Link>
                ) : (
                  <Link to="/leaderboard" className="btn-ghost">
                    <Trophy className="h-4 w-4" aria-hidden="true" /> Leaderboard
                  </Link>
                )}
              </div>
            </div>

            <div className="rounded-[4px] border border-line bg-ink-850 p-5 sm:p-6">
              <div className="flex items-center gap-3 border-b border-line pb-4">
                <Avatar name={playerName} src={results.player?.avatar_url} size="sm" />
                <div>
                  <p className="text-sm font-bold text-chalk">{playerName}</p>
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
                  <dd className="mt-1 font-mono text-lg font-bold tabular-nums text-brand">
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
          <div className="mb-8 flex flex-col justify-between gap-4 rounded-[4px] border border-signal/35 bg-signal/5 p-5 sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-bold text-signal">
                {results.session_type === "daily"
                  ? "Save today's score to your account"
                  : "Save your next run to the leaderboard"}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-mute">
                {results.session_type === "daily"
                  ? "Create an account or sign in and this exact run moves straight into your profile and leaderboard — no replays today."
                  : "Guest runs work right away for practice, while signed-in accounts keep permanent XP and rankings."}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Link to="/login" state={{ from: `/results/${sessionId}` }} className="btn-outline btn-sm">
                Sign in
              </Link>
              <Link to="/register" state={{ from: `/results/${sessionId}` }} className="btn-primary btn-sm">
                Create account <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        ) : null}

        <div className="mb-8 flex flex-col justify-between gap-4 rounded-[4px] border border-brand/40 bg-ink-850 p-5 sm:flex-row sm:items-center sm:p-6">
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[3px] border border-brand/45 bg-brand/10 text-brand">
              <Film className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="display text-2xl text-chalk">Drop an iconic VCT round</h2>
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-mute">
                Think a crazy clutch or choke deserves a spot in a future daily run? Share the
                match and round — takes 15 seconds, and we verify and trim every clip before it goes
                live.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSuggestOpen(true)}
            className="btn-primary shrink-0"
          >
            Suggest a clip <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <section>
            <div className="mb-4 flex items-baseline justify-between">
              <h2 className="display text-2xl text-chalk sm:text-3xl">Round breakdown</h2>
              <span className="text-xs text-mute">
                <span className="font-mono tabular-nums">{rounds.length}</span> rounds
              </span>
            </div>
            <div className="divide-y divide-line/70 overflow-hidden rounded-[4px] border border-line bg-ink-850">
              {rounds.map((round) => {
                const prediction = round.prediction;
                const correct = prediction?.is_correct;
                const actualAnswer = round.reveal?.correct_answer || prediction?.correct_answer;
                return (
                  <div
                    key={round.clip.id}
                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-4"
                  >
                    <div className="relative h-16 w-28 shrink-0 overflow-hidden rounded-[3px] border border-line bg-black">
                      {round.clip.poster_url ? (
                        <img
                          src={round.clip.poster_url}
                          alt=""
                          className="h-full w-full object-cover opacity-85"
                          loading="lazy"
                        />
                      ) : null}
                      <span className="absolute left-1.5 top-1.5 rounded-[2px] bg-ink-950/85 px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums text-chalk">
                        {round.order}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-chalk">
                        {round.reveal?.title || round.clip.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-mute">
                        {round.clip.context?.map ? <span>{round.clip.context.map}</span> : null}
                        {round.clip.context?.players ? (
                          <span className="font-mono tabular-nums">· {round.clip.context.players}</span>
                        ) : null}
                        <span className={correct ? "font-semibold text-clutch" : "font-semibold text-brand"}>
                          · Called {labelFor(prediction?.selected_answer)}
                        </span>
                        {!correct && actualAnswer ? (
                          <span>· Outcome: {labelFor(actualAnswer)}</span>
                        ) : null}
                        {round.crowd_split?.total >= 2 ? (
                          <span>
                            ·{" "}
                            <span className="font-mono tabular-nums text-chalk">
                              {round.crowd_split.correct_pct}%
                            </span>{" "}
                            right
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      {round.clip?.setup_url || round.clip?.reveal_url || round.reveal?.reveal_url ? (
                        <button
                          type="button"
                          onClick={() => setReplayRound(round)}
                          className="btn-outline btn-sm min-h-[40px] sm:min-h-[36px]"
                          aria-label={`Watch round ${round.order} replay`}
                        >
                          <Play className="h-3.5 w-3.5" aria-hidden="true" /> Watch
                        </button>
                      ) : null}
                      <div className="flex shrink-0 items-center gap-3 sm:min-w-[64px] sm:flex-col sm:items-end sm:gap-0.5">
                        <span
                          className={cn(
                            "font-mono text-base font-bold tabular-nums",
                            correct ? "text-clutch" : "text-brand",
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
                  </div>
                );
              })}
            </div>
          </section>

          <aside className="space-y-4">
            <div className="rounded-[4px] border border-line bg-ink-850 p-5">
              <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-mute">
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
                <div className="flex justify-between border-t border-line pt-2.5 font-bold text-chalk">
                  <dt>Total</dt>
                  <dd
                    className={cn(
                      "font-mono tabular-nums",
                      strongRun ? "text-clutch" : "text-chalk",
                    )}
                  >
                    {formatNumber(results.total_score)}
                  </dd>
                </div>
              </dl>
            </div>

            {results.achievements?.length ? (
              <div className="rounded-[4px] border border-line bg-ink-850 p-5">
                <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-mute">
                  Achievements
                </h3>
                <ul className="mt-3 space-y-2">
                  {results.achievements.map((achievement) => (
                    <li
                      key={achievement.code}
                      className="flex items-start gap-2.5 rounded-[3px] border border-line p-2.5"
                    >
                      <Trophy className="mt-0.5 h-4 w-4 shrink-0 text-signal" aria-hidden="true" />
                      <div>
                        <p className="text-xs font-bold text-chalk">{achievement.name}</p>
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
      <SuggestClipModal open={suggestOpen} onClose={() => setSuggestOpen(false)} />
      {replayRound ? (
        <ReplayVideo
          clip={replayRound.clip}
          reveal={replayRound.reveal || null}
          onClose={() => setReplayRound(null)}
        />
      ) : null}
    </div>
  );
}
