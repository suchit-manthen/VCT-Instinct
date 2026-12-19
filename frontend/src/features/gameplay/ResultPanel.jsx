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
      <div
        className={cn(
          "animate-fade-up mt-4 rounded-xl border bg-ink-900 p-5 sm:p-6",
          correct ? "border-clutch/40" : "border-choke/40",
        )}
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <div
              className={cn(
                "mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border",
                correct
                  ? "border-clutch/40 bg-clutch/10 text-clutch"
                  : "border-choke/40 bg-choke/10 text-choke",
              )}
            >
              {correct ? (
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              ) : (
                <XCircle className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div>
              <h2 className="display text-3xl text-chalk">
                {correct ? "Called it." : "Not this time."}
              </h2>
              <p className="mt-1 text-sm text-mute">
                {correct
                  ? `You picked ${selectedLabel} and nailed it.`
                  : `You picked ${selectedLabel}; it ended as a ${correctLabel}.`}
                {reveal?.title ? ` · ${reveal.title}` : ""}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="chip">Your call: {selectedLabel}</span>
                <span
                  className={cn(
                    "chip",
                    result?.correct_answer === "positive"
                      ? "border-clutch/35 text-clutch"
                      : "border-choke/35 text-choke",
                  )}
                >
                  Outcome: {correctLabel}
                </span>
                {bonus > 0 ? (
                  <span className="chip border-signal/35 text-signal">
                    <Flame className="h-3.5 w-3.5" aria-hidden="true" /> +{bonus} streak
                  </span>
                ) : null}
                {newAchievements.map((achievement) => (
                  <span key={achievement.code} className="chip border-clutch/35 text-clutch">
                    <Trophy className="h-3.5 w-3.5" aria-hidden="true" /> {achievement.name}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-4 sm:border-t-0 sm:pt-0">
            <div className="text-left sm:text-right">
              <span className="block text-xs text-mute">Round points</span>
              <span
                className={cn(
                  "font-mono text-2xl font-bold tabular-nums",
                  correct ? "text-clutch" : "text-choke",
                )}
              >
                +{result?.total_points || 0}
              </span>
              <span className="block font-mono text-xs tabular-nums text-mute">
                Run: {formatScore(session?.total_score || 0)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setReplayOpen(true)} className="btn-outline btn-sm">
                <Play className="h-3.5 w-3.5" aria-hidden="true" /> Watch again
              </button>
              <button type="button" onClick={onNext} className="btn-primary btn-sm min-w-[136px]">
                {isLast ? "Final results" : "Next clip"}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {replayOpen ? <ReplayVideo clip={clip} reveal={reveal} onClose={() => setReplayOpen(false)} /> : null}
    </>
  );
}
