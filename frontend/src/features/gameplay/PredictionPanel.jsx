import { useEffect } from "react";
import { AlertTriangle, CheckCircle2, RotateCcw, XCircle } from "lucide-react";
import { cn } from "../../lib/utils";
import { Spinner } from "../../components/States";

export function PredictionPanel({
  mode,
  selected,
  onPick,
  onReplaySetup,
  isLocking,
  error,
  basePoints,
  shortcutsDisabled = false,
}) {
  const positiveLabel = mode?.positive_label || "CLUTCH";
  const negativeLabel = mode?.negative_label || "CHOKE";
  const points = basePoints || 100;

  useEffect(() => {
    if (shortcutsDisabled) return undefined;
    const onKey = (event) => {
      if (isLocking || event.metaKey || event.ctrlKey || event.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      const target = event.target;
      if (
        target?.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"].includes(target?.tagName)
      ) {
        return;
      }
      const k = event.key.toLowerCase();
      if (k === "c" || event.key === "ArrowLeft") {
        event.preventDefault();
        onPick("positive");
      } else if (k === "x" || event.key === "ArrowRight") {
        event.preventDefault();
        onPick("negative");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isLocking, onPick, shortcutsDisabled]);

  return (
    <div
      className="animate-fade-up border-t border-line bg-ink-850 p-4 md:absolute md:inset-x-0 md:bottom-0 md:z-20 md:border-t-0 md:bg-transparent md:bg-gradient-to-t md:from-ink-950/95 md:via-ink-950/80 md:to-transparent md:px-6 md:pb-6 md:pt-24"
      role="group"
      aria-label="Make your prediction"
    >
      <div className="mx-auto max-w-2xl">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-chalk sm:text-lg">What happens next?</h2>
          <div className="flex items-center gap-3">
            {onReplaySetup ? (
              <button
                type="button"
                onClick={onReplaySetup}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-mute transition-colors hover:text-chalk focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand md:hidden"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Replay setup
              </button>
            ) : null}
            <span className="font-mono text-xs font-bold tabular-nums text-mute">
              +{points} pts
            </span>
          </div>
        </div>

        {error ? (
          <div
            role="alert"
            className="mb-3 flex items-center gap-2 rounded-[3px] border border-brand/50 bg-ink-950/95 px-3 py-2 text-xs text-brand"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={isLocking}
            onClick={() => onPick("positive")}
            className={cn(
              "flex min-h-[56px] items-center justify-between gap-3 rounded-[4px] border px-4 py-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clutch sm:px-5",
              "border-clutch/65 bg-ink-950/95 text-chalk hover:border-clutch hover:bg-clutch hover:text-[#071A14]",
              selected === "positive" && isLocking && "border-clutch bg-clutch text-[#071A14]",
            )}
          >
            <span className="flex items-center gap-2.5">
              {selected === "positive" && isLocking ? (
                <Spinner className="h-5 w-5" />
              ) : (
                <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              )}
              <span className="font-display text-2xl uppercase tracking-wide sm:text-3xl">
                {positiveLabel}
              </span>
            </span>
            <kbd className="hidden rounded-[2px] border border-current/25 px-1.5 py-0.5 font-mono text-xs opacity-75 sm:inline">
              C / ←
            </kbd>
          </button>

          <button
            type="button"
            disabled={isLocking}
            onClick={() => onPick("negative")}
            className={cn(
              "flex min-h-[56px] items-center justify-between gap-3 rounded-[4px] border px-4 py-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:px-5",
              "border-brand/65 bg-ink-950/95 text-chalk hover:border-brand hover:bg-brand-solid hover:text-white",
              selected === "negative" && isLocking && "border-brand bg-brand-solid text-white",
            )}
          >
            <span className="flex items-center gap-2.5">
              {selected === "negative" && isLocking ? (
                <Spinner className="h-5 w-5" />
              ) : (
                <XCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
              )}
              <span className="font-display text-2xl uppercase tracking-wide sm:text-3xl">
                {negativeLabel}
              </span>
            </span>
            <kbd className="hidden rounded-[2px] border border-current/25 px-1.5 py-0.5 font-mono text-xs opacity-75 sm:inline">
              X / →
            </kbd>
          </button>
        </div>
      </div>
    </div>
  );
}
