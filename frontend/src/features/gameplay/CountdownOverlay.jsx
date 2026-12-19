import { cn } from "../../lib/utils";

export function CountdownOverlay({ mode, selected, count }) {
  const label =
    selected === "positive"
      ? mode?.positive_label || "CLUTCH"
      : mode?.negative_label || "CHOKE";
  const isPositive = selected === "positive";

  return (
    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-ink-950/75 px-6 text-center backdrop-blur-[2px]">
      <span className="text-xs font-semibold uppercase tracking-[0.12em] text-mute">
        Your call
      </span>
      <p
        className={cn(
          "mt-1 font-display text-4xl uppercase sm:text-5xl",
          isPositive ? "text-clutch" : "text-choke",
        )}
      >
        {label}
      </p>
      <div className="mt-5 flex h-24 w-24 items-center justify-center rounded-full border border-line bg-ink-950/80 sm:h-28 sm:w-28">
        <span
          key={count}
          className={cn(
            "animate-countdown font-display text-6xl leading-none tabular-nums sm:text-7xl",
            isPositive ? "text-clutch" : "text-choke",
          )}
        >
          {count > 0 ? count : "GO"}
        </span>
      </div>
    </div>
  );
}
