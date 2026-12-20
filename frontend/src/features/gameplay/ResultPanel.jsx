import { useEffect, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, Flame, Play, Trophy, XCircle } from "lucide-react";
import { Modal } from "../../components/Modal";
import { cn, formatNumber } from "../../lib/utils";

export function ReplayVideo({ clip, reveal = null, onClose }) {
  const [stage, setStage] = useState("setup");
  const setupRef = useRef(null);
  const revealRef = useRef(null);
  const revealUrl = reveal?.reveal_url || clip?.reveal_url || null;
  const setupUrl = clip?.setup_url || revealUrl || null;
  const hasSeparateReveal = Boolean(clip?.setup_url && revealUrl && revealUrl !== clip.setup_url);

  useEffect(() => {
    if (stage === "reveal" && revealRef.current) {
      try {
        revealRef.current.currentTime = 0;
      } catch {
        /* noop */
      }
      revealRef.current.play().catch(() => {});
    } else if (stage === "setup" && revealRef.current) {
      revealRef.current.pause();
    }
  }, [stage]);

  return (
    <Modal
      open
      onClose={onClose}
      title={reveal?.title || clip?.title || "Replay clip"}
      subtitle="Replays do not affect your score."
      width="max-w-3xl"
    >
      <div className="relative aspect-video overflow-hidden rounded-[4px] border border-line bg-black">
        <video
          ref={setupRef}
          src={setupUrl}
          poster={clip?.poster_url}
          className={cn(
            "absolute inset-0 h-full w-full object-contain",
            stage === "reveal" ? "pointer-events-none opacity-0" : "opacity-100",
          )}
          controls
          autoPlay
          playsInline
          onEnded={() => {
            if (hasSeparateReveal) setStage("reveal");
          }}
        />
        {hasSeparateReveal ? (
          <video
            ref={revealRef}
            src={revealUrl}
            preload="auto"
            className={cn(
              "absolute inset-0 h-full w-full object-contain",
              stage === "reveal" ? "opacity-100" : "pointer-events-none opacity-0",
            )}
            controls
            playsInline
          />
        ) : null}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 text-xs text-mute">
        <span>
          {clip?.context?.map || "VCT Round"} ·{" "}
          {!hasSeparateReveal
            ? "Playing full replay."
            : stage === "setup"
              ? "Playing setup (continues into reveal)."
              : "Playing reveal."}
        </span>
        {hasSeparateReveal && stage === "reveal" ? (
          <button
            type="button"
            onClick={() => {
              if (revealRef.current) {
                revealRef.current.pause();
                try {
                  revealRef.current.currentTime = 0;
                } catch {
                  /* noop */
                }
              }
              setStage("setup");
              if (setupRef.current) {
                try {
                  setupRef.current.currentTime = 0;
                } catch {
                  /* noop */
                }
                setupRef.current.play().catch(() => {});
              }
            }}
            className="font-semibold text-chalk underline decoration-line underline-offset-4 hover:decoration-brand"
          >
            Restart setup
          </button>
        ) : null}
      </div>
    </Modal>
  );
}

export function ResultPanel({
  mode,
  clip,
  reveal = null,
  result,
  crowdSplit = null,
  session,
  newAchievements = [],
  onNext,
  isLast,
  shortcutsDisabled = false,
}) {
  const [replayOpen, setReplayOpen] = useState(false);
  const correct = result?.is_correct;
  const correctLabel =
    result?.correct_answer === "positive"
      ? mode?.positive_label || "CLUTCH"
      : mode?.negative_label || "CHOKE";
  const selectedLabel =
    result?.selected_answer === "positive"
      ? mode?.positive_label || "CLUTCH"
      : mode?.negative_label || "CHOKE";
  const bonus = result?.bonus_points || 0;

  useEffect(() => {
    if (replayOpen || shortcutsDisabled) return undefined;
    const onKey = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      const target = event.target;
      if (
        target?.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"].includes(target?.tagName)
      ) {
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        onNext();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [replayOpen, shortcutsDisabled, onNext]);

  return (
    <>
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {correct
          ? `Called it. You picked ${selectedLabel} and nailed it. Plus ${result?.points_awarded || 0} points.`
          : `Not this time. You picked ${selectedLabel}. It ended as a ${correctLabel}. Plus 0 points.`}
      </div>
      {/* Overlaid inside 16:9 video on desktop (md+); docked cleanly below video on mobile (<md) so it never clips */}
      <div className="animate-fade-up border-t border-line bg-ink-850 p-4 md:absolute md:inset-0 md:z-20 md:flex md:flex-col md:items-center md:justify-center md:border-t-0 md:bg-transparent md:bg-gradient-to-t md:from-ink-950/95 md:via-ink-950/70 md:to-ink-950/35 md:p-6">
        <div
          className={cn(
            "w-full md:max-w-xl md:rounded-[4px] md:border md:bg-ink-900/95 md:p-6 md:shadow-lift md:backdrop-blur-md",
            correct ? "md:border-clutch/55" : "md:border-brand/55",
          )}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div
                className={cn(
                  "mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[3px] border",
                  correct
                    ? "border-clutch/45 bg-clutch/15 text-clutch"
                    : "border-brand/45 bg-brand/15 text-brand",
                )}
              >
                {correct ? (
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <XCircle className="h-5 w-5" aria-hidden="true" />
                )}
              </div>
              <div>
                <h2 className="display text-3xl text-chalk sm:text-4xl">
                  {correct ? "Called it." : "Not this time."}
                </h2>
                <p className="mt-1 text-sm text-mute">
                  {correct
                    ? `You picked ${selectedLabel} and nailed it.`
                    : `You picked ${selectedLabel} — it ended as a ${correctLabel}.`}
                </p>
                {reveal?.title ? (
                  <p className="mt-1.5 truncate text-xs font-medium text-chalk/80">
                    {reveal.title}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="shrink-0 text-right">
              <span
                className={cn(
                  "block font-mono text-2xl font-bold leading-none tabular-nums sm:text-3xl",
                  correct ? "text-clutch" : "text-brand",
                )}
              >
                {correct ? `+${formatNumber(result?.points_awarded || 0)}` : "+0"}
              </span>
              <span className="mt-1 block text-xs text-mute">
                {bonus > 0 ? `+${bonus} streak` : "points"}
              </span>
            </div>
          </div>

          {crowdSplit ? (
            <div className="mt-4 border-t border-line pt-3.5">
              {crowdSplit.total <= 1 ? (
                <p className="text-xs text-mute">You&apos;re the first to call this round.</p>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-clutch">
                      {mode?.positive_label || "CLUTCH"}{" "}
                      <span className="font-mono tabular-nums">{crowdSplit.clutch_pct}%</span>
                    </span>
                    <span className="text-mute">
                      <span className="font-mono font-bold tabular-nums text-chalk">
                        {crowdSplit.correct_pct}%
                      </span>{" "}
                      got it right
                    </span>
                    <span className="font-semibold text-brand">
                      <span className="font-mono tabular-nums">{crowdSplit.choke_pct}%</span>{" "}
                      {mode?.negative_label || "CHOKE"}
                    </span>
                  </div>
                  <div
                    className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-[2px] bg-ink-800"
                    role="img"
                    aria-label={`${crowdSplit.clutch_pct}% called ${mode?.positive_label || "Clutch"}, ${crowdSplit.choke_pct}% called ${mode?.negative_label || "Choke"}`}
                  >
                    <div
                      className="h-full bg-clutch transition-all duration-300"
                      style={{ width: `${crowdSplit.clutch_pct}%` }}
                    />
                    <div
                      className="h-full bg-brand transition-all duration-300"
                      style={{ width: `${crowdSplit.choke_pct}%` }}
                    />
                  </div>
                </>
              )}
            </div>
          ) : null}

          {((session?.current_streak || 0) >= 2 || newAchievements.length > 0) ? (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3.5 text-xs">
              {(session?.current_streak || 0) >= 2 ? (
                <span className="chip border-signal/40 text-signal">
                  <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="font-mono tabular-nums">{session.current_streak}</span> streak
                </span>
              ) : null}
              {newAchievements.map((achievement) => (
                <span key={achievement.code || achievement.name} className="chip border-signal/40 text-signal">
                  <Trophy className="h-3.5 w-3.5" aria-hidden="true" /> {achievement.name}
                </span>
              ))}
            </div>
          ) : null}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={() => setReplayOpen(true)}
              className="btn-outline btn-sm"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" /> Watch again
            </button>
            <button
              type="button"
              onClick={onNext}
              className="btn-primary min-w-[164px]"
            >
              <span>{isLast ? "Final results" : "Next clip"}</span>
              <kbd className="hidden rounded-[2px] border border-white/30 px-1.5 py-0.5 font-mono text-xs text-white/90 sm:inline">
                ↵
              </kbd>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {replayOpen ? (
        <ReplayVideo clip={clip} reveal={reveal} onClose={() => setReplayOpen(false)} />
      ) : null}
    </>
  );
}
