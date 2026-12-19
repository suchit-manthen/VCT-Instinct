import { useEffect } from "react";
import { AlertTriangle, Check, Lock, Swords } from "lucide-react";
import { cn, difficultyLabel } from "../../lib/utils";
import { DifficultyBadge } from "../../components/Badges";
import { Spinner } from "../../components/States";

export function PredictionPanel({
  mode,
  clip,
  roundNumber,
  totalRounds,
  selected,
  onSelect,
  onLock,
  isLocking,
  error,
  basePoints,
}) {
  const positiveLabel = mode?.positive_label || "CLUTCH";
  const negativeLabel = mode?.negative_label || "CHOKE";
  const points = basePoints || 100;

  useEffect(() => {
    const onKey = (event) => {
      if (isLocking || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName)) return;
      if (event.key.toLowerCase() === "c") onSelect("positive");
      if (event.key.toLowerCase() === "k") onSelect("negative");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isLocking, onSelect]);

  const options = [
    {
      value: "positive",
      label: positiveLabel,
      hint: mode?.positive_hint || "She wins the round or completes the play.",
      key: "C",
      className:
        "border-clutch/40 bg-[linear-gradient(145deg,rgba(55,243,161,.1),rgba(55,243,161,.03))] hover:border-clutch hover:bg-clutch/[0.13]",
      selectedClass:
        "border-clutch bg-[linear-gradient(145deg,rgba(55,243,161,.2),rgba(55,243,161,.06))] shadow-[inset_0_0_0_1px_#37f3a1,0_0_40px_rgba(55,243,161,.12)]",
      text: "text-clutch",
      dot: "bg-clutch",
    },
    {
      value: "negative",
      label: negativeLabel,
      hint: mode?.negative_hint || "She loses the round or falls short.",
      key: "K",
      className:
        "border-choke/40 bg-[linear-gradient(145deg,rgba(255,64,87,.1),rgba(255,64,87,.03))] hover:border-choke hover:bg-choke/[0.13]",
      selectedClass:
        "border-choke bg-[linear-gradient(145deg,rgba(255,64,87,.2),rgba(255,64,87,.06))] shadow-[inset_0_0_0_1px_#ff4057,0_0_40px_rgba(255,64,87,.12)]",
      text: "text-choke",
      dot: "bg-choke",
    },
  ];

  return (
    <div className="animate-fade-up border border-line border-t-0 bg-ink-850 p-5 sm:p-7">
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 animate-pulse bg-signal" />
              <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-signal">
                Prediction window open
              </p>
            </div>
            <h2 className="mt-2 display text-4xl text-chalk sm:text-5xl">What happens next?</h2>
            <p className="mt-2 max-w-2xl text-sm text-mute">
              The clip is paused right before the decisive moment. Lock one read. There are no
              retakes.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="chip">
              Round {String(roundNumber).padStart(2, "0")} / {totalRounds}
            </span>
            <DifficultyBadge difficulty={clip?.difficulty} />
            <span className="chip text-signal">{points} pts base</span>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {options.map((option) => {
            const isSelected = selected === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => onSelect(option.value)}
                disabled={isLocking}
                aria-pressed={isSelected}
                className={cn(
                  "group relative overflow-hidden rounded-xl border px-5 py-6 text-left transition-all duration-200 sm:px-6 sm:py-7",
                  option.className,
                  isSelected && option.selectedClass,
                  isLocking && "cursor-wait opacity-80",
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={cn(
                        "flex h-6 w-6 items-center justify-center rounded-full border transition-colors",
                        isSelected
                          ? `${option.text} ${option.value === "positive" ? "border-clutch/60 bg-clutch/15" : "border-choke/60 bg-choke/15"}`
                          : "border-white/20 text-white/30",
                      )}
                    >
                      {isSelected ? <Check className="h-3.5 w-3.5" /> : <span className={cn("h-2 w-2 rounded-full", option.dot)} />}
                    </span>
                    <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-mute">
                      Your read
                    </span>
                  </div>
                  <kbd className="hidden border border-white/15 px-1.5 py-0.5 font-mono text-[8px] text-white/35 sm:block">
                    {option.key}
                  </kbd>
                </div>
                <p className={cn("mt-4 font-display text-4xl uppercase leading-none sm:text-5xl", option.text)}>
                  {option.label}
                </p>
                <p className="mt-3 max-w-xs text-xs leading-relaxed text-mute">{option.hint}</p>
                <span
                  className={cn(
                    "absolute bottom-0 left-0 h-[3px] transition-all duration-300",
                    isSelected ? "w-full" : "w-0 group-hover:w-full",
                    option.dot,
                  )}
                />
              </button>
            );
          })}
        </div>

        {error ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-choke/30 bg-choke/[0.06] px-4 py-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-choke" />
            <p className="text-xs leading-relaxed text-choke">{error}</p>
          </div>
        ) : null}

        <div className="flex flex-col gap-3 border-t border-line/60 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 font-mono text-[9px] uppercase leading-relaxed tracking-[0.12em] text-mute/70">
            <Lock className="h-3.5 w-3.5 text-choke" />
            Locked predictions cannot be changed or resubmitted
          </p>
          <button
            type="button"
            onClick={onLock}
            disabled={!selected || isLocking}
            className={cn(
              "btn min-w-[220px]",
              selected === "negative" ? "btn-danger" : "btn-primary",
              !selected && "border border-line bg-transparent text-mute shadow-none",
            )}
          >
            {isLocking ? (
              <>
                <Spinner className="h-4 w-4" /> Locking prediction
              </>
            ) : (
              <>
                <Swords className="h-4 w-4" />
                {selected
                  ? `Lock ${selected === "positive" ? positiveLabel : negativeLabel}`
                  : "Select a read"}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
