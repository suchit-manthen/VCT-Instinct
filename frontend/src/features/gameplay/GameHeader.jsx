import { useEffect, useRef, useState } from "react";
import { HelpCircle, LogOut } from "lucide-react";
import { Logo } from "../../components/Logo";
import { cn, formatScore } from "../../lib/utils";

export function GameHeader({
  mode,
  round,
  total,
  score,
  answered,
  onExit,
  isGuest,
  username,
  sessionType = "solo",
}) {
  const [helpOpen, setHelpOpen] = useState(false);
  const helpRef = useRef(null);
  const helpTriggerRef = useRef(null);

  useEffect(() => {
    if (!helpOpen) return undefined;
    const onDocClick = (event) => {
      if (helpRef.current && !helpRef.current.contains(event.target)) setHelpOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") {
        setHelpOpen(false);
        helpTriggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [helpOpen]);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-ink-950/95 backdrop-blur-md">
      <div className="mx-auto flex min-h-14 max-w-[1320px] items-center justify-between gap-4 px-4 py-2 sm:px-8">
        <div className="flex items-center gap-4">
          <Logo compact onClick={onExit} />
          <div className="hidden h-5 border-l border-line sm:block" />
          <span className="hidden text-xs font-semibold text-mute sm:inline">
            {mode?.title || "Clutch or Choke?"}
          </span>
          {sessionType === "daily" ? (
            <span className="hidden rounded-[3px] border border-signal/40 bg-signal/10 px-2 py-0.5 text-xs font-bold text-signal sm:inline">
              Daily
            </span>
          ) : null}
        </div>

        <div className="flex flex-1 items-center justify-center gap-3 px-2 sm:gap-4">
          <span className="font-mono text-sm font-bold tabular-nums text-chalk">
            {round}
            <span className="text-mute">/{total}</span>
          </span>
          <div
            className="hidden w-[min(22vw,200px)] sm:flex sm:gap-1.5"
            aria-label={`Round ${round} of ${total}`}
          >
            {Array.from({ length: total }).map((_, index) => (
              <span
                key={index}
                className={cn(
                  "h-1.5 flex-1 rounded-[2px] transition-colors",
                  index < answered
                    ? "bg-clutch"
                    : index === answered
                      ? "bg-chalk"
                      : "bg-line",
                )}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3.5">
          <div className="text-right">
            <span className="block text-xs text-mute">Score</span>
            <span
              key={score}
              className="animate-score-pop block font-mono text-base font-bold leading-tight tabular-nums text-chalk"
            >
              {formatScore(score)}
            </span>
          </div>
          <span className="hidden border-l border-line pl-3 text-xs text-mute md:inline">
            {isGuest ? "Guest" : username || "Player"}
          </span>

          <div className="relative" ref={helpRef}>
            <button
              ref={helpTriggerRef}
              type="button"
              onClick={() => setHelpOpen((open) => !open)}
              className="flex h-10 w-10 items-center justify-center rounded-[3px] border border-line text-mute transition-colors hover:border-chalk/40 hover:text-chalk focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              aria-label="Shortcuts and scoring help"
              aria-expanded={helpOpen}
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
            </button>
            {helpOpen ? (
              <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-72 rounded-[4px] border border-line bg-ink-850 p-4 text-xs shadow-card">
                <p className="font-bold text-chalk">Shortcuts &amp; scoring</p>
                <dl className="mt-3 space-y-2 text-mute">
                  <div className="flex items-center justify-between gap-2">
                    <dt>Call Clutch / Choke</dt>
                    <dd className="font-mono text-chalk">C / X or ← / →</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt>Play / Pause · Mute</dt>
                    <dd className="font-mono text-chalk">Space · M</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt>Replay setup</dt>
                    <dd className="font-mono text-chalk">R</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt>Next round</dt>
                    <dd className="font-mono text-chalk">Enter</dd>
                  </div>
                </dl>
                <p className="mt-3 border-t border-line pt-2.5 leading-relaxed text-mute">
                  Earn <span className="font-mono text-chalk">100–200</span> pts per clip by
                  difficulty, plus streak bonuses (<span className="font-mono text-chalk">+25</span>{" "}
                  at 3, <span className="font-mono text-chalk">+75</span> at 5) and{" "}
                  <span className="font-mono text-signal">+250</span> for a perfect run.
                </p>
              </div>
            ) : null}
          </div>

          <button
            type="button"
            onClick={onExit}
            className="flex h-10 w-10 items-center justify-center rounded-[3px] border border-line text-mute transition-colors hover:border-brand/60 hover:text-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            aria-label="Leave run"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="flex gap-1 px-4 pb-1 sm:hidden">
        {Array.from({ length: total }).map((_, index) => (
          <span
            key={index}
            className={cn(
              "h-0.5 flex-1",
              index < answered ? "bg-clutch" : index === answered ? "bg-chalk" : "bg-line",
            )}
          />
        ))}
      </div>
    </header>
  );
}
