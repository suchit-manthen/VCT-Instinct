import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { api, ApiError, clearActiveSession, getGuestToken, saveGuestDaily, setActiveSession } from "../lib/api";
import { useAuth } from "../providers/AuthProvider";
import { useToast } from "../providers/ToastProvider";
import { cn } from "../lib/utils";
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
  const stageRef = useRef(null);
  const announcedAchievementsRef = useRef(false);

  const [roundIndex, setRoundIndex] = useState(null);
  const [phase, setPhase] = useState("setup");
  const [selected, setSelected] = useState(null);
  const [result, setResult] = useState(null);
  const [revealData, setRevealData] = useState(null);
  const [crowdSplit, setCrowdSplit] = useState(null);
  const [countdown, setCountdown] = useState(3);
  const [resumeKey, setResumeKey] = useState(0);
  const [replaySetupKey, setReplaySetupKey] = useState(0);
  const [newAchievements, setNewAchievements] = useState([]);
  const [lockError, setLockError] = useState(null);
  const [exitOpen, setExitOpen] = useState(false);
  const [displayScore, setDisplayScore] = useState(0);
  const [displayAnswered, setDisplayAnswered] = useState(0);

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
      clearActiveSession(sessionId);
      navigate(`/results/${sessionId}`, { replace: true });
      return;
    }
    const nextOpen = session.rounds.findIndex((item) => !item.prediction);
    if (nextOpen === -1) {
      clearActiveSession(sessionId);
      navigate(`/results/${sessionId}`, { replace: true });
      return;
    }
    setActiveSession(sessionId);
    setRoundIndex(nextOpen);
    setDisplayScore(session.total_score);
    setDisplayAnswered(session.answered_count);
  }, [session, sessionId, navigate]);

  // Defer score, progress bar advance, and achievement toasts strictly until reveal finishes (zero spoilers!).
  useEffect(() => {
    if (phase === "result" && session) {
      setDisplayScore(session.total_score);
      setDisplayAnswered(session.answered_count);
      if (newAchievements.length && !announcedAchievementsRef.current) {
        announcedAchievementsRef.current = true;
        newAchievements.forEach((achievement) => {
          push({
            title: `Achievement unlocked: ${achievement.name}`,
            description: achievement.description,
            tone: "success",
            duration: 5500,
          });
        });
      }
    }
  }, [phase, session, newAchievements, push]);

  useEffect(() => {
    if (roundIndex === null) return;
    announcedAchievementsRef.current = false;
    setPhase("setup");
    setSelected(null);
    setResult(null);
    setRevealData(null);
    setCrowdSplit(null);
    setNewAchievements([]);
    setLockError(null);
    setCountdown(3);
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
      setCrowdSplit(data.crowd_split || null);
      setRevealData(
        data.reveal ||
          (data.reveal_url
            ? { reveal_url: data.reveal_url, reveal_duration: data.reveal_duration }
            : null),
      );
      setNewAchievements(data.new_achievements || []);
      announcedAchievementsRef.current = false;
      setPhase("locked");
      setCountdown(3);
      queryClient.setQueryData(["session", sessionId], data.session);
    },
    onError: (error) => {
      setLockError(
        error instanceof ApiError ? error.message : "Could not save your prediction. Try again.",
      );
    },
  });

  const handlePick = useCallback(
    (answer) => {
      if (lockMutation.isPending || phase !== "predicting") return;
      setSelected(answer);
      setLockError(null);
      lockMutation.mutate(answer);
    },
    [lockMutation, phase],
  );

  const handleReplaySetup = useCallback(() => {
    if (phase !== "predicting") return;
    setPhase("setup");
    setReplaySetupKey((k) => k + 1);
  }, [phase]);

  const handleSkipCountdown = useCallback(() => {
    if (phase !== "locked") return;
    setCountdown(0);
  }, [phase]);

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

  const handleNext = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    announcedAchievementsRef.current = false;
    setPhase("setup");
    setSelected(null);
    setResult(null);
    setRevealData(null);
    setCrowdSplit(null);
    setNewAchievements([]);
    setLockError(null);
    setCountdown(3);
    if (isLast) {
      clearActiveSession(sessionId);
      if (!isAuthenticated && session?.session_type === "daily") {
        saveGuestDaily(sessionId, true);
      }
      navigate(`/results/${sessionId}`);
      return;
    }
    setRoundIndex((index) => index + 1);
  }, [isLast, navigate, sessionId, isAuthenticated, session?.session_type]);

  // Only clear saved active session on permanent authorization/missing errors, never transient offline errors.
  useEffect(() => {
    if (!sessionQuery.isError) return;
    const status = sessionQuery.error?.status;
    if (status === 403 || status === 404) {
      clearActiveSession(sessionId);
    }
  }, [sessionQuery.isError, sessionQuery.error, sessionId]);

  if (sessionQuery.isLoading) {
    return (
      <div className="flex min-h-screen flex-col bg-ink-900">
        <GameHeader
          mode={{ title: "Loading" }}
          round={1}
          total={5}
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
    const status = sessionQuery.error?.status;
    const forbidden = status === 403;
    const notFound = status === 404;
    return (
      <div className="flex min-h-screen flex-col bg-ink-900">
        <GameHeader
          mode={{ title: "Run unavailable" }}
          round={1}
          total={5}
          score={0}
          answered={0}
          isGuest={!isAuthenticated}
          username={user?.username}
          onExit={() => navigate("/")}
        />
        <div className="mx-auto w-full max-w-xl px-4 py-20">
          <ErrorState
            title={
              forbidden
                ? "This run is locked"
                : notFound
                  ? "Run not found"
                  : "Could not load the run"
            }
            message={
              forbidden
                ? "This run belongs to another player or has expired on this browser. Start a fresh run to play."
                : notFound
                  ? "This run could not be found. It may have been removed or the link is incomplete."
                  : sessionQuery.error.message
            }
            onRetry={notFound ? undefined : () => sessionQuery.refetch()}
          />
          <div className="mt-4 flex justify-center gap-2">
            <Link to="/play/clutch-or-choke" className="btn-outline btn-sm">
              Rules &amp; scoring
            </Link>
            <Link to="/" className="btn-primary btn-sm">
              Back home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!session || !round) {
    return (
      <div className="flex min-h-screen flex-col bg-ink-900">
        <LoadingState label="Preparing next round" full />
      </div>
    );
  }

  const mode = session.mode;
  const clip = round.clip;
  const totalRounds = session.total_rounds;
  const currentRoundNumber = round.order;

  const statusMeta = {
    setup: { label: "Watch the setup", tone: "border-line text-chalk" },
    predicting: { label: "Make your call", tone: "border-signal/50 text-signal" },
    locked: { label: "Locked — resuming", tone: "border-line text-mute" },
    reveal: { label: "Outcome playing", tone: "border-brand/50 text-brand" },
    result: result?.is_correct
      ? { label: "Called it.", tone: "border-clutch/50 text-clutch" }
      : { label: "Not this time.", tone: "border-brand/50 text-brand" },
  }[phase];

  return (
    <div className="min-h-screen bg-ink-900">
      <a
        href="#gameplay-stage"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-[3px] focus:bg-brand-solid focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-white"
      >
        Skip to video stage
      </a>

      <GameHeader
        mode={mode}
        round={currentRoundNumber}
        total={totalRounds}
        score={displayScore}
        answered={displayAnswered}
        onExit={() => setExitOpen(true)}
        isGuest={!isAuthenticated}
        username={user?.username}
        sessionType={session.session_type}
      />

      <main
        id="gameplay-stage"
        className="mx-auto w-full max-w-[min(1320px,calc((100dvh-144px)*16/9))] px-4 pb-4 pt-4 sm:px-8 sm:pb-6 sm:pt-5"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {clip.context?.map ? <span className="chip text-chalk">{clip.context.map}</span> : null}
            {clip.context?.players ? (
              <span className="chip border-brand/35 font-mono tabular-nums text-brand">
                {clip.context.players}
              </span>
            ) : null}
            {clip.context?.agent ? <span className="chip">{clip.context.agent}</span> : null}
            <DifficultyBadge difficulty={clip.difficulty} />
          </div>

          <span
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className={cn(
              "inline-flex items-center rounded-[3px] border bg-ink-850 px-3 py-1 text-xs font-semibold",
              statusMeta.tone,
            )}
          >
            {statusMeta.label}
          </span>
        </div>

        <div ref={stageRef} className="game-panel relative w-full">
          <div className="relative aspect-video w-full bg-black">
            <ClipPlayer
              key={clip.id}
              clip={clip}
              reveal={revealData || round.reveal || null}
              phase={phase}
              resumeKey={resumeKey}
              replaySetupKey={replaySetupKey}
              stageRef={stageRef}
              onSetupEnd={handleSetupEnd}
              onOutcomeEnd={handleOutcomeEnd}
              onReplaySetup={handleReplaySetup}
              shortcutsDisabled={exitOpen}
            />

            {phase === "locked" ? (
              <CountdownOverlay
                mode={mode}
                selected={result?.selected_answer || selected}
                count={countdown}
                onSkip={handleSkipCountdown}
                shortcutsDisabled={exitOpen}
              />
            ) : null}
          </div>

          {phase === "predicting" ? (
            <PredictionPanel
              mode={mode}
              selected={selected}
              onPick={handlePick}
              onReplaySetup={handleReplaySetup}
              isLocking={lockMutation.isPending}
              error={lockError}
              basePoints={session.scoring?.difficulty_points?.[clip.difficulty]}
              shortcutsDisabled={exitOpen}
            />
          ) : null}

          {phase === "result" ? (
            <ResultPanel
              mode={mode}
              clip={clip}
              reveal={revealData || round.reveal || null}
              result={result}
              crowdSplit={crowdSplit}
              session={session}
              newAchievements={newAchievements}
              onNext={handleNext}
              isLast={isLast}
              shortcutsDisabled={exitOpen}
            />
          ) : null}
        </div>
      </main>

      <Modal
        open={exitOpen}
        onClose={() => setExitOpen(false)}
        title="Leave this run?"
        subtitle="You can resume right where you left off from the home page."
        width="max-w-md"
        footer={
          <>
            <button type="button" className="btn-outline" onClick={() => setExitOpen(false)}>
              Keep playing
            </button>
            <button
              type="button"
              className="btn-outline border-brand/50 text-brand hover:border-brand hover:bg-brand/10"
              onClick={() => {
                setExitOpen(false);
                navigate("/");
              }}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Leave run
            </button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-mute">
          Leaving does not submit your current clip. Only completed runs count toward XP and
          leaderboards.
        </p>
        {!isAuthenticated ? (
          <p className="mt-3 rounded-[4px] border border-signal/30 bg-signal/5 p-3 text-xs leading-relaxed text-signal">
            Guest run: saved on this browser for 24 hours. Create an account to keep permanent
            match history.
          </p>
        ) : null}
        <div className="mt-4">
          <Link to="/leaderboard" className="btn-ghost btn-sm">
            Leaderboard <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </Modal>
    </div>
  );
}
