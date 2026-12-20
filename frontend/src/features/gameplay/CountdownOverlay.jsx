import { useEffect } from "react";
import { FastForward } from "lucide-react";
import { cn } from "../../lib/utils";

export function CountdownOverlay({ mode, selected, count, onSkip, shortcutsDisabled = false }) {
  const label =
    selected === "positive"
      ? mode?.positive_label || "CLUTCH"
      : mode?.negative_label || "CHOKE";
  const isPositive = selected === "positive";

  useEffect(() => {
    if (!onSkip || shortcutsDisabled) return undefined;
    const onKey = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      const target = event.target;
      if (target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"].includes(target?.tagName)) {
        return;
      }
      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        onSkip();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onSkip, shortcutsDisabled]);

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-center bg-gradient-to-t from-ink-950/90 via-ink-950/35 to-transparent px-4 pb-4 pt-12 sm:px-6 sm:pb-5"
    >
      <div
        className={cn(
          "pointer-events-auto flex items-center gap-4 rounded-[4px] border bg-ink-950/95 px-4 py-3 shadow-card backdrop-blur-sm sm:gap-5 sm:px-5",
          isPositive ? "border-clutch/60" : "border-brand/60",
        )}
      >
        <div>
          <span className="block text-xs font-semibold text-mute">Call locked</span>
          <p
            className={cn(
              "font-display text-2xl uppercase leading-none sm:text-3xl",
              isPositive ? "text-clutch" : "text-brand",
            )}
          >
            {label}
          </p>
        </div>

        <div className="h-9 w-px bg-line" aria-hidden="true" />

        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-[3px] border border-line bg-ink-850">
            <span
              key={count}
              className={cn(
                "animate-countdown font-mono text-2xl font-bold leading-none tabular-nums",
                isPositive ? "text-clutch" : "text-brand",
              )}
            >
              {count > 0 ? count : "GO"}
            </span>
          </div>

          {onSkip ? (
            <button
              type="button"
              onClick={onSkip}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[3px] border border-line bg-ink-850 px-3 py-1.5 text-xs font-semibold text-chalk transition-colors hover:border-chalk/40 hover:bg-ink-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              <FastForward className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reveal now</span>
              <kbd className="hidden rounded-[2px] border border-line px-1 py-0.5 font-mono text-xs text-mute sm:inline">
                Space
              </kbd>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
