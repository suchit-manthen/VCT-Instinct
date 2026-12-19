import { cn, difficultyTone } from "../lib/utils";

export function DifficultyBadge({ difficulty, className }) {
  if (!difficulty) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[9px] font-medium uppercase tracking-[0.12em]",
        difficultyTone[difficulty] || difficultyTone.medium,
        className,
      )}
    >
      <span className="h-1 w-1 rounded-full bg-current" />
      {difficulty}
    </span>
  );
}

export function StatusBadge({ comingSoon, clipCount, className }) {
  if (comingSoon) {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md border border-line bg-ink-950/70 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.12em] text-mute",
          className,
        )}
      >
        <span className="h-1 w-1 rounded-full bg-mute" />
        In development
      </span>
    );
  }
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border border-clutch/30 bg-clutch/5 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.12em] text-clutch",
        className,
      )}
    >
      <span className="h-1 w-1 rounded-full bg-clutch shadow-[0_0_8px_#37f3a1]" />
      Live · {clipCount ?? 0} clips
    </span>
  );
}

export function RankBadge({ rank, className }) {
  const tone =
    rank === 1
      ? "border-signal/50 bg-signal/10 text-signal"
      : rank === 2
        ? "border-white/25 bg-white/5 text-chalk"
        : rank === 3
          ? "border-orange-400/40 bg-orange-400/10 text-orange-300"
          : "border-line bg-ink-900 text-mute";
  return (
    <span
      className={cn(
        "inline-flex h-7 w-7 items-center justify-center rounded-md border font-mono text-[10px] font-bold tabular-nums",
        tone,
        className,
      )}
    >
      {String(rank).padStart(2, "0")}
    </span>
  );
}
