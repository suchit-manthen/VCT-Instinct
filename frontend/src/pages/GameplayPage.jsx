import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  Lock,
  ScanLine,
  ShieldCheck,
  Swords,
} from "lucide-react";
import { api, ApiError, getGuestToken } from "../lib/api";
import { useAuth } from "../providers/AuthProvider";
import { useToast } from "../providers/ToastProvider";
import { cn, formatScore } from "../lib/utils";
import { usePageTitle } from "../lib/usePageTitle";
import { DifficultyBadge } from "../components/Badges";
import { Modal } from "../components/Modal";
import { ErrorState, LoadingState } from "../components/States";
import { GameHeader } from "../features/gameplay/GameHeader";
import { ClipPlayer } from "../features/gameplay/ClipPlayer";
import { PredictionPanel } from "../features/gameplay/PredictionPanel";
import { CountdownOverlay } from "../features/gameplay/CountdownOverlay";
import { ResultPanel } from "../features/gameplay/ResultPanel";

export default function GameplayPage() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, isAuthenticated } = useAuth();
  const { push } = useToast();
  const guestToken = getGuestToken(sessionId);
  const initialized = useRef(false);

  const [roundIndex, setRoundIndex] = useState(null);
  const [phase, setPhase] = useState("setup");
  const [selected, setSelected] = useState(null);
  const [result, setResult] = useState(null);
  const [revealData, setRevealData] = useState(null);
  const [countdown, setCountdown] = useState(3);
  const [resumeKey, setResumeKey] = useState(0);
  const [newAchievements, setNewAchievements] = useState([]);
  const [lockError, setLockError] = useState(null);
  const [exitOpen, setExitOpen] = useState(false);
  const [displayScore, setDisplayScore] = useState(0);
  const [displayCorrect, setDisplayCorrect] = useState(0);
  const videoPanelRef = useRef(null);
  const predictionRef = useRef(null);
  const resultRef = useRef(null);

  useEffect(() => {
    if (phase === "predicting") {
      const timer = setTimeout(() => {
        predictionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 120);
      return () => clearTimeout(timer);
    }
    if (phase === "locked") {
      const timer = setTimeout(() => {
        videoPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 80);
      return () => clearTimeout(timer);
    }
    if (phase === "result") {
      const timer = setTimeout(() => {
        resultRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 220);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [phase]);

  const sessionQuery = useQuery({
    queryKey: ["session", sessionId],
    queryFn: () => api(`/api/sessions/${sessionId}/`, { guestToken }),
    retry: false,
    refetchOnWindowFocus: false,
  });

  const session = sessionQuery.data;
  usePageTitle(session ? "Live Run" : "Gameplay");
  const round = session?.rounds?.[roundIndex];
  const isLast = session ? roundIndex + 1 >= session.total_rounds : false;

  useEffect(() => {
    if (!session || initialized.current) return;
    initialized.current = true;
    if (session.status === "completed") {
      navigate(`/results/${sessionId}`, { replace: true });
      return;
    }
    const nextOpen = session.rounds.findIndex((item) => !item.prediction);
    if (nextOpen === -1) {
      navigate(`/results/${sessionId}`, { replace: true });
      return;
    }
    setRoundIndex(nextOpen);
    setDisplayScore(session.total_score);
    setDisplayCorrect(session.correct_predictions);
  }, [session, sessionId, navigate]);

  // The header must not reveal whether the locked call was correct before the
  // reveal footage finishes. Only update the visible score at the result stage.
  useEffect(() => {
    if (phase === "result" && session) {
      setDisplayScore(session.total_score);
      setDisplayCorrect(session.correct_predictions);
    }
  }, [phase, session]);

  useEffect(() => {
    if (roundIndex === null) return;
    setPhase("setup");
    setSelected(null);
    setResult(null);
    setRevealData(null);
    setNewAchievements([]);
    setLockError(null);
    setCountdown(3);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [roundIndex]);

  const lockMutation = useMutation({
    mutationFn: (answer) =>
      api(`/api/sessions/${sessionId}/predictions/`, {
        method: "POST",
        guestToken,
        body: {
          clip_id: round.clip.id,
          selected_answer: answer,
        },
      }),
    onSuccess: (data) => {
      setResult(data.prediction);
      setRevealData(
        data.reveal ||
          (data.reveal_url
            ? { reveal_url: data.reveal_url, reveal_duration: data.reveal_duration }
            : null),
      );
      setNewAchievements(data.new_achievements || []);
      setPhase("locked");
      setCountdown(3);
      queryClient.setQueryData(["session", sessionId], data.session);
      if (data.new_achievements?.length) {
        data.new_achievements.forEach((achievement) => {
          push({
            title: `Achievement unlocked · ${achievement.name}`,
            description: achievement.description,
            tone: "success",
            duration: 6000,
          });
        });
      }
    },
    onError: (error) => {
      setLockError(
        error instanceof ApiError ? error.message : "Your prediction could not be locked.",
      );
    },
  });

  useEffect(() => {
    if (phase !== "locked") return undefined;
    if (countdown <= 0) {
      setPhase("reveal");
      setResumeKey((key) => key + 1);
      return undefined;
    }
    const timer = setTimeout(() => setCountdown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [phase, countdown]);

  const handleSetupEnd = useCallback(() => {
    setPhase((current) => (current === "setup" ? "predicting" : current));
  }, []);

  const handleOutcomeEnd = useCallback(() => {
    setPhase((current) => (current === "reveal" ? "result" : current));
  }, []);

  const handleNext = () => {
    setPhase("setup");
    setSelected(null);
    setResult(null);
    setRevealData(null);
    setNewAchievements([]);
    setLockError(null);
    setCountdown(3);
    if (isLast) {
      navigate(`/results/${sessionId}`);
      return;
    }
    setRoundIndex((index) => index + 1);
  };

  if (sessionQuery.isLoading) {
    return (
      <div className="flex min-h-screen flex-col bg-ink-950">
        <GameHeader
          mode={{ title: "Loading" }}
          round={1}
          total={10}
          score={0}
          answered={0}
          isGuest={!isAuthenticated}
          username={user?.username}
        />
        <LoadingState label="Loading your run" full />
      </div>
    );
  }

  if (sessionQuery.isError) {
    const forbidden = sessionQuery.error?.status === 403;
    return (
      <div className="flex min-h-screen flex-col bg-ink-950">
        <GameHeader
          mode={{ title: "Run unavailable" }}
          round={1}
          total={10}
          score={0}
          answered={0}
          isGuest={!isAuthenticated}
          username={user?.username}
          onExit={() => navigate("/games")}
        />
        <div className="mx-auto w-full max-w-xl px-4 py-20">
          <ErrorState
            title={forbidden ? "This run is locked" : "Could not load the run"}
            message={
              forbidden
                ? "This session belongs to another player, or its guest token is missing from this browser. Start a fresh run to play."
                : sessionQuery.error.message
            }
            onRetry={() => sessionQuery.refetch()}
          />
          <div className="mt-4 flex justify-center gap-2">
            <Link to="/games" className="btn-outline btn-sm">
              Game library
            </Link>
            <Link to="/play/clutch-or-choke" className="btn-primary btn-sm">
              Start a new run
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!session || !round) {
    return (
      <div className="flex min-h-screen flex-col bg-ink-950">
        <LoadingState label="Preparing next round" full />
      </div>
    );
  }

  const mode = session.mode;
  const clip = round.clip;
  const totalRounds = session.total_rounds;
  const currentRoundNumber = round.order;

  return (
    <div className="relative min-h-screen bg-ink-950">
      <div className="pointer-events-none fixed inset-0 grid-bg opacity-25" />
      <GameHeader
        mode={mode}
        round={currentRoundNumber}
        total={totalRounds}
        score={displayScore}
        answered={session.answered_count}
        onExit={() => setExitOpen(true)}
        isGuest={!isAuthenticated}
        username={user?.username}
      />

      <main className="relative mx-auto w-full max-w-[1180px] px-4 pb-16 pt-5 sm:px-6 sm:pt-7">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 font-mono text-[9px] uppercase tracking-[0.16em] text-mute">
              <ScanLine className="h-3.5 w-3.5 text-clutch" />
              Clip {String(currentRoundNumber).padStart(2, "0")} · {clip.context?.map || "VCT POV"}
              {clip.context?.site ? ` · ${clip.context.site}` : ""}
            </p>
            <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-mute/60">
              Watch the setup · the outcome stays hidden until you lock a read
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {clip.context?.agent ? (
              <span className="chip text-chalk/80">{clip.context.agent}</span>
            ) : null}
            {clip.context?.players ? (
              <span className="chip text-choke">{clip.context.players}</span>
            ) : null}
            {clip.context?.score ? (
              <span className="chip">Score {clip.context.score}</span>
            ) : null}
            <DifficultyBadge difficulty={clip.difficulty} />
          </div>
        </div>

        <div ref={videoPanelRef} className="game-panel relative aspect-video w-full overflow-hidden">
          <ClipPlayer
            key={clip.id}
            clip={clip}
            reveal={revealData || round.reveal || null}
            phase={phase}
            resumeKey={resumeKey}
            onSetupEnd={handleSetupEnd}
            onOutcomeEnd={handleOutcomeEnd}
          />

          {phase === "locked" ? (
            <CountdownOverlay mode={mode} selected={result?.selected_answer || selected} count={countdown} />
          ) : null}

          {phase === "result" ? (
            <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex justify-center pt-4">
              <span
                className={cn(
                  "border bg-black/60 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.18em] backdrop-blur",
                  result?.is_correct
                    ? "border-clutch/40 text-clutch"
                    : "border-choke/40 text-choke",
                )}
              >
                Reveal complete · {result?.is_correct ? "Read confirmed" : "Read denied"}
              </span>
            </div>
          ) : null}

          {phase === "predicting" ? (
            <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex justify-center pt-4">
              <span className="flex items-center gap-2 border border-signal/40 bg-black/65 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.18em] text-signal backdrop-blur">
                <Eye className="h-3 w-3" /> Paused for your read
              </span>
            </div>
          ) : null}

          {phase === "reveal" ? (
            <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex justify-center pt-4">
              <span className="flex items-center gap-2 border border-choke/40 bg-black/65 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.18em] text-choke backdrop-blur">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-choke" />
                Outcome playing
              </span>
            </div>
          ) : null}
        </div>

        {phase === "setup" ? (
          <div className="flex flex-col gap-3 border border-t-0 border-line bg-ink-850/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="flex items-center gap-3">
              <span className="flex h-7 w-7 items-center justify-center border border-clutch/30 text-clutch">
                <Eye className="h-3.5 w-3.5" />
              </span>
              <div>
                <p className="font-mono text-[9px] font-bold uppercase tracking-[0.16em] text-chalk">
                  Watch the setup
                </p>
                <p className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.12em] text-mute">
                  Auto-pauses at the prediction marker · {clip.context?.situation || "decisive moment"}
                </p>
              </div>
            </div>
            <span className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.13em] text-mute">
              <Lock className="h-3 w-3 text-signal" /> Prediction window opens automatically
            </span>
          </div>
        ) : null}

        {phase === "predicting" ? (
          <div ref={predictionRef}>
            <PredictionPanel
              mode={mode}
              clip={clip}
              roundNumber={currentRoundNumber}
              totalRounds={totalRounds}
              selected={selected}
              onSelect={(value) => {
                setSelected(value);
                setLockError(null);
              }}
              onLock={() => lockMutation.mutate(selected)}
              isLocking={lockMutation.isPending}
              error={lockError}
              basePoints={session.scoring?.difficulty_points?.[clip.difficulty]}
            />
          </div>
        ) : null}

        {phase === "locked" ? (
          <div className="border border-t-0 border-line bg-ink-850 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Lock className="h-4 w-4 text-signal" />
                <div>
                  <p className="font-mono text-[9px] font-bold uppercase tracking-[0.15em] text-chalk">
                    Prediction locked
                  </p>
                  <p className="mt-0.5 text-[11px] text-mute">
                    The footage will resume automatically. No edits, no re-rolls.
                  </p>
                </div>
              </div>
              <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-mute">
                Resuming in {Math.max(0, countdown)}s
              </span>
            </div>
          </div>
        ) : null}

        {phase === "reveal" ? (
          <div className="flex flex-col gap-2 border border-t-0 border-line bg-ink-850/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="flex items-center gap-3">
              <span className="flex h-7 w-7 items-center justify-center border border-choke/30 text-choke">
                <Swords className="h-3.5 w-3.5" />
              </span>
              <div>
                <p className="font-mono text-[9px] font-bold uppercase tracking-[0.16em] text-chalk">
                  Outcome playing
                </p>
                <p className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.12em] text-mute">
                  Watch the footage to the end. The result follows.
                </p>
              </div>
            </div>
            <span className="font-mono text-[8px] uppercase tracking-[0.13em] text-mute">
              Outcome in progress · watch to the end
            </span>
          </div>
        ) : null}

        {phase === "result" ? (
          <div ref={resultRef}>
            <ResultPanel
              mode={mode}
              clip={clip}
              reveal={revealData || round.reveal || null}
              result={result}
              session={session}
              newAchievements={newAchievements}
              onNext={handleNext}
              isLast={isLast}
            />
          </div>
        ) : null}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line/50 pt-4">
          <p className="flex items-center gap-2 font-mono text-[8px] uppercase tracking-[0.13em] text-mute/60">
            <ShieldCheck className="h-3.5 w-3.5" /> Server-scored · answers hidden until lock
          </p>
          <div className="flex items-center gap-2 font-mono text-[8px] uppercase tracking-[0.13em] text-mute/60">
            <span className="h-1.5 w-1.5 bg-clutch" /> {displayCorrect} correct
            <span className="ml-2 h-1.5 w-1.5 bg-line" /> {session.answered_count} locked
          </div>
        </div>
      </main>

      <Modal
        open={exitOpen}
        onClose={() => setExitOpen(false)}
        title="Leave this run?"
        subtitle="Your current session can be resumed from this browser while the run is active."
        width="max-w-md"
        footer={
          <>
            <button type="button" className="btn-outline" onClick={() => setExitOpen(false)}>
              Keep playing
            </button>
            <button
              type="button"
              className="btn-danger"
              onClick={() => {
                setExitOpen(false);
                navigate("/games");
              }}
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Leave run
            </button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-mute">
          Leaving does not submit your predictions or award points. Completed sessions alone count
          toward XP and official rankings.
        </p>
        {!isAuthenticated ? (
          <p className="mt-3 border border-signal/20 bg-signal/[0.04] p-3 text-xs leading-relaxed text-signal/90">
            Guest run: the session token lives in this browser tab. Closing the tab can make an
            unfinished guest run unrecoverable. Create an account to keep permanent history.
          </p>
        ) : null}
        <div className="mt-4 flex items-center gap-2">
          <Link to="/leaderboard" className="btn-ghost btn-sm">
            Leaderboard <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </Modal>
    </div>
  );
}
