import { Lock } from "lucide-react";
import { cn } from "../../lib/utils";

export function CountdownOverlay({ mode, selected, count }) {
  const label =
    selected === "positive"
      ? mode?.positive_label || "CLUTCH"
      : mode?.negative_label || "CHOKE";
  const isPositive = selected === "positive";
  return (
    <div
      className={cn(
        "absolute inset-0 z-20 flex flex-col items-center justify-center px-6 text-center backdrop-blur-sm",
        isPositive ? "bg-clutch/[0.07]" : "bg-choke/[0.07]",
      )}
    >
      <div className="absolute inset-0 bg-ink-950/70" />
      <div className="relative flex flex-col items-center">
        <span className="flex items-center gap-2 border border-white/15 bg-black/40 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.18em] text-white/60">
          <Lock className="h-3 w-3" /> Prediction locked
        </span>
        <p
          className={cn(
            "mt-6 font-display text-4xl uppercase sm:text-6xl",
            isPositive ? "text-clutch" : "text-choke",
          )}
        >
          {label}
        </p>
        <p className="mt-2 font-mono text-[9px] uppercase tracking-[0.18em] text-white/50">
          No take-backs. The tape resumes.
        </p>
        <div className="relative mt-7 flex h-28 w-28 items-center justify-center sm:h-36 sm:w-36">
          <span
            className={cn(
              "absolute inset-0 rounded-full border",
              isPositive ? "border-clutch/25" : "border-choke/25",
            )}
          />
          <span
            className={cn(
              "absolute inset-3 rounded-full border",
              isPositive ? "border-clutch/10" : "border-choke/10",
            )}
          />
          <span
            key={count}
            className={cn(
              "animate-countdown font-display text-8xl leading-none sm:text-9xl",
              isPositive ? "text-clutch" : "text-choke",
            )}
          >
            {count > 0 ? count : "GO"}
          </span>
        </div>
        <p className="mt-6 font-mono text-[8px] uppercase tracking-[0.2em] text-white/30">
          Do not look away
        </p>
      </div>
    </div>
  );
}
