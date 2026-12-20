import { LogOut } from "lucide-react";
import { Logo } from "../../components/Logo";
import { cn, formatScore } from "../../lib/utils";

export function GameHeader({ mode, round, total, score, answered, onExit, isGuest, username }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-ink-950/95 backdrop-blur-md">
      <div className="mx-auto flex min-h-14 max-w-[1320px] items-center justify-between gap-4 px-4 py-2 sm:px-8">
        <div className="flex items-center gap-4">
          <Logo compact />
          <div className="hidden h-5 border-l border-line sm:block" />
          <span className="hidden text-xs font-semibold text-mute sm:inline">
            {mode?.title || "Clutch or Choke?"}
          </span>
        </div>

        <div className="flex flex-1 items-center justify-center gap-3 px-2 sm:gap-4">
          <span className="font-mono text-sm font-semibold tabular-nums text-chalk">
            {round}
            <span className="text-mute">/{total}</span>
          </span>
          <div className="hidden w-[min(22vw,200px)] sm:flex sm:gap-1.5" aria-label={`Round ${round} of ${total}`}>
            {Array.from({ length: total }).map((_, index) => (
              <span
                key={index}
                className={cn(
                  "h-1.5 flex-1 rounded-full transition-colors",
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

        <div className="flex items-center gap-3 sm:gap-4">
          <div className="text-right">
            <span className="block text-xs text-mute">Score</span>
            <span
              key={score}
              className="animate-score-pop block font-mono text-base font-bold leading-tight tabular-nums text-clutch"
            >
              {formatScore(score)}
            </span>
          </div>
          <span className="hidden border-l border-line pl-3 text-xs text-mute md:inline">
            {isGuest ? "Guest" : username || "Player"}
          </span>
          <button
            type="button"
            onClick={onExit}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-mute transition-colors hover:border-choke/50 hover:text-choke focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clutch"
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
              "h-0.5 flex-1 rounded-full",
              index < answered ? "bg-clutch" : index === answered ? "bg-chalk" : "bg-line",
            )}
          />
        ))}
      </div>
    </header>
  );
}
