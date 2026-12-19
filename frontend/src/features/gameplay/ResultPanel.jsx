import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, Flame, Play, Trophy, XCircle } from "lucide-react";
import { Modal } from "../../components/Modal";
import { cn, formatScore } from "../../lib/utils";

function ReplayVideo({ clip, reveal, onClose }) {
  const [stage, setStage] = useState("setup");
  const src = stage === "reveal" && reveal?.reveal_url ? reveal.reveal_url : clip.setup_url;

  return (
    <Modal
      open
      onClose={onClose}
      title={reveal?.title || clip.title || "Replay clip"}
      subtitle="Replays do not affect your score."
      width="max-w-3xl"
    >
      <div className="aspect-video overflow-hidden rounded-lg bg-black">
        <video
          key={`${stage}-${src}`}
          src={src}
          poster={stage === "setup" ? clip.poster_url : undefined}
          className="h-full w-full"
          controls
          autoPlay
          playsInline
          onEnded={() => {
            if (stage === "setup" && reveal?.reveal_url) {
              setStage("reveal");
            }
          }}
        />
      </div>
      <p className="mt-3 text-xs text-mute">
        {clip.context?.map || "VCT Round"} ·{" "}
        {stage === "setup" ? "Playing setup (continues into reveal)." : "Playing reveal."}
      </p>
    </Modal>
  );
}

export function ResultPanel({
  mode,
  clip,
  reveal = null,
  result,
  session,
  newAchievements = [],
  onNext,
  isLast,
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
    if (replayOpen) return undefined;
    const onKey = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"].includes(event.target?.tagName)) return;
      if (event.key === "Enter") {
        event.preventDefault();
        onNext();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [replayOpen, onNext]);

  return (
    <>
      {/* Overlaid directly inside the 16:9 video screen so zero scrolling is ever needed */}
      <div className="animate-fade-up absolute inset-0 z-20 flex flex-col justify-end bg-gradient-to-t from-ink-950/95 via-ink-950/70 to-ink-950/35 p-4 sm:items-center sm:justify-center sm:p-6">
        <div
          className={cn(
            "w-full max-w-xl rounded-xl border bg-ink-900/95 p-5 shadow-lift backdrop-blur-md sm:p-6",
            correct ? "border-clutch/50" : "border-choke/50",
          )}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div
                className={cn(
                  "mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border",
                  correct
                    ? "border-clutch/45 bg-clutch/15 text-clutch"
                    : "border-choke/45 bg-choke/15 text-choke",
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
              </div>
            </div>

            <div className="shrink-0 text-right">
              <span
                className={cn(
                  "block font-mono text-2xl font-bold leading-none tabular-nums sm:text-3xl",
                  correct ? "text-clutch" : "text-choke",
                )}
              >
                +{result?.total_points || 0}
              </span>
              <span className="mt-1 block font-mono text-xs tabular-nums text-mute">
                Run {formatScore(session?.total_score || 0)}
              </span>
            </div>
          </div>

          {reveal?.title ? (
            <p className="mt-3 truncate border-t border-line/70 pt-3 text-xs font-medium text-chalk/90">
              {reveal.title}
            </p>
          ) : null}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="chip">Your call: {selectedLabel}</span>
            <span
              className={cn(
                "chip",
                result?.correct_answer === "positive"
                  ? "border-clutch/40 text-clutch"
                  : "border-choke/40 text-choke",
              )}
            >
              Outcome: {correctLabel}
            </span>
            {bonus > 0 ? (
              <span className="chip border-signal/40 text-signal">
                <Flame className="h-3.5 w-3.5" aria-hidden="true" /> +{bonus} streak
              </span>
            ) : null}
            {newAchievements.map((achievement) => (
              <span key={achievement.code} className="chip border-clutch/40 text-clutch">
                <Trophy className="h-3.5 w-3.5" aria-hidden="true" /> {achievement.name}
              </span>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-4">
            <button type="button" onClick={() => setReplayOpen(true)} className="btn-outline btn-sm">
              <Play className="h-3.5 w-3.5" aria-hidden="true" /> Watch again
            </button>
            <button type="button" onClick={onNext} className="btn-primary btn-sm min-w-[148px]">
              {isLast ? "Final results" : "Next clip"}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {replayOpen ? <ReplayVideo clip={clip} reveal={reveal} onClose={() => setReplayOpen(false)} /> : null}
    </>
  );
}
