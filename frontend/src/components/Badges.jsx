import { cn, difficultyTone } from "../lib/utils";

export function DifficultyBadge({ difficulty, className }) {
  if (!difficulty) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-[3px] border px-2 py-0.5 text-xs font-semibold capitalize",
        difficultyTone[difficulty] || difficultyTone.medium,
        className,
      )}
    >
      {difficulty}
    </span>
  );
}

export function StatusBadge({ comingSoon, className }) {
  if (comingSoon) {
    return (
      <span
        className={cn(
          "inline-flex items-center rounded-[3px] border border-line bg-ink-900 px-2.5 py-0.5 text-xs font-semibold text-mute",
          className,
        )}
      >
        Coming soon
      </span>
    );
  }
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-[3px] border border-clutch/40 bg-clutch/10 px-2.5 py-0.5 text-xs font-semibold text-clutch",
        className,
      )}
    >
      Live
    </span>
  );
}

export function RankBadge({ rank, className }) {
  const tone =
    rank === 1
      ? "border-signal/50 bg-signal/10 text-signal"
      : rank === 2
        ? "border-chalk/35 bg-chalk/10 text-chalk"
        : rank === 3
          ? "border-orange-400/40 bg-orange-400/10 text-orange-300"
          : "border-line bg-ink-900 text-mute";
  return (
    <span
      className={cn(
        "inline-flex min-h-7 min-w-7 items-center justify-center rounded-[3px] border px-1.5 font-mono text-xs font-bold tabular-nums",
        tone,
        className,
      )}
    >
      {rank}
    </span>
  );
}
