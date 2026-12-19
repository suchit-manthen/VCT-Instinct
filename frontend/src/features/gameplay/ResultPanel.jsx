import { useState } from "react";
import { ArrowRight, CheckCircle2, Flame, Play, RotateCcw, Trophy, XCircle } from "lucide-react";
import { Modal } from "../../components/Modal";
import { cn, formatScore } from "../../lib/utils";

function ReplayVideo({ clip, reveal, onClose }) {
  const [stage, setStage] = useState("setup");
  const src = stage === "reveal" && reveal?.reveal_url ? reveal.reveal_url : clip.setup_url;

  return (
    <Modal open onClose={onClose} title="Replay the clip" subtitle="Replays do not affect your score." width="max-w-3xl">
      <div className="aspect-video bg-black">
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
      <p className="mt-3 text-xs leading-relaxed text-mute">
        {reveal?.title || clip.title || "VCT Round"} · {clip.context?.map || "Unknown map"} ·{" "}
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

  return (
    <>
      <div
        className={cn(
          "animate-fade-up rounded-b-xl border border-t-0 bg-ink-850",
          correct ? "border-clutch/35" : "border-choke/35",
        )}
      >
        <div
          className={cn(
            "flex flex-col gap-5 p-5 sm:flex-row sm:items-start sm:justify-between sm:p-7",
            correct ? "bg-clutch/[0.045]" : "bg-choke/[0.045]",
          )}
        >
          <div className="flex items-start gap-4">
            <div
              className={cn(
                "mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center border",
                correct
                  ? "border-clutch/40 bg-clutch/10 text-clutch"
                  : "border-choke/40 bg-choke/10 text-choke",
              )}
            >
              {correct ? <CheckCircle2 className="h-5 w-5" /> : <XCircle className="h-5 w-5" />}
            </div>
            <div>
              <p
                className={cn(
                  "font-mono text-[9px] uppercase tracking-[0.2em]",
                  correct ? "text-clutch" : "text-choke",
                )}
              >
                {correct ? "Prediction hit" : "Prediction missed"}
              </p>
              <h2 className="mt-2 display text-3xl text-chalk sm:text-4xl">
                {correct ? "Called it." : "The read was wrong."}
              </h2>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-mute">
                {correct
                  ? `You called ${selectedLabel}. The tape agrees.`
                  : `You called ${selectedLabel}. The outcome was ${correctLabel}.`}{" "}
                {clip?.context?.agent ? `${clip.context.agent} on ${clip.context.map}.` : ""}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <span className="chip">Your call · {selectedLabel}</span>
                <span
                  className={cn(
                    "chip",
                    result?.correct_answer === "positive"
                      ? "border-clutch/30 text-clutch"
                      : "border-choke/30 text-choke",
                  )}
                >
                  Outcome · {correctLabel}
                </span>
                <button
                  type="button"
                  onClick={() => setReplayOpen(true)}
                  className="chip transition-colors hover:border-white/30 hover:text-chalk"
                >
                  <RotateCcw className="h-3 w-3" /> Replay clip
                </button>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-4 border-t border-line/50 pt-4 sm:flex-col sm:items-end sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
            <div className="text-left sm:text-right">
              <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-mute">Points earned</p>
              <p
                className={cn(
                  "mt-1 font-display text-4xl tabular-nums",
                  correct ? "text-clutch" : "text-choke",
                )}
              >
                +{result?.total_points || 0}
              </p>
              <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-mute">
                {result?.points_awarded || 0} base{bonus ? ` + ${bonus} streak` : ""}
              </p>
            </div>
            <div className="border-l border-line/50 pl-4 text-left sm:border-l-0 sm:border-t sm:pl-0 sm:pt-3 sm:text-right">
              <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-mute">Run score</p>
              <p className="mt-1 font-display text-2xl text-chalk">
                {formatScore(session?.total_score || 0)}
              </p>
              <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-mute">
                {session?.current_streak || 0} streak
              </p>
            </div>
          </div>
        </div>

        {bonus > 0 || newAchievements?.length ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-line/60 bg-ink-900/50 px-5 py-3 sm:px-7">
            {bonus > 0 ? (
              <span className="inline-flex items-center gap-1.5 border border-signal/30 bg-signal/[0.06] px-2 py-1 font-mono text-[8px] uppercase tracking-[0.13em] text-signal">
                <Flame className="h-3 w-3" /> Streak bonus +{bonus}
              </span>
            ) : null}
            {newAchievements.map((achievement) => (
              <span
                key={achievement.code}
                className="inline-flex items-center gap-1.5 border border-clutch/30 bg-clutch/[0.06] px-2 py-1 font-mono text-[8px] uppercase tracking-[0.13em] text-clutch"
              >
                <Trophy className="h-3 w-3" /> {achievement.name}
              </span>
            ))}
          </div>
        ) : null}

        <div className="flex flex-col-reverse gap-3 border-t border-line/60 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7">
          <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-mute/70">
            {correct ? "The community is not impressed by luck." : "Run it back. Trust the read next time."}
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setReplayOpen(true)} className="btn-outline btn-sm">
              <Play className="h-3 w-3" /> Watch again
            </button>
            <button type="button" onClick={onNext} className="btn-primary btn-sm min-w-[150px]">
              {isLast ? "Final results" : "Next clip"}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
      {replayOpen ? <ReplayVideo clip={clip} reveal={reveal} onClose={() => setReplayOpen(false)} /> : null}
    </>
  );
}
