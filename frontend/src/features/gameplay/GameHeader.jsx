import { LogOut, ShieldCheck } from "lucide-react";
import { Logo } from "../../components/Logo";
import { cn, formatScore } from "../../lib/utils";

export function GameHeader({ mode, round, total, score, answered, onExit, isGuest, username }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-ink-950/92 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1180px] items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-4 sm:gap-6">
          <Logo compact />
          <div className="hidden h-8 border-l border-line/70 sm:block" />
          <div className="hidden sm:block">
            <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-mute">Mode</p>
            <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-chalk">
              {mode?.short_title || mode?.title}
            </p>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center gap-3 px-1 sm:gap-5 sm:px-4">
          <div className="text-right">
            <p className="font-mono text-[7px] uppercase tracking-[0.14em] text-mute sm:text-[8px]">
              Round
            </p>
            <p className="font-display text-lg leading-none text-chalk sm:text-xl">
              {String(round).padStart(2, "0")}
              <span className="text-mute">/{total}</span>
            </p>
          </div>
          <div className="hidden w-[min(24vw,220px)] sm:block">
            <div className="flex gap-1">
              {Array.from({ length: total }).map((_, index) => (
                <span
                  key={index}
                  className={cn(
                    "h-1.5 flex-1 transition-colors",
                    index < answered
                      ? "bg-clutch"
                      : index === answered
                        ? "animate-pulse bg-signal"
                        : "bg-line",
                  )}
                />
              ))}
            </div>
            <p className="mt-1.5 text-center font-mono text-[7px] uppercase tracking-[0.14em] text-mute">
              {answered} of {total} locked
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 sm:gap-5">
          <div className="text-right">
            <p className="font-mono text-[7px] uppercase tracking-[0.14em] text-mute sm:text-[8px]">
              Score
            </p>
            <p key={score} className="animate-score-pop font-display text-lg leading-none text-clutch sm:text-xl">
              {formatScore(score)}
            </p>
          </div>
          <div className="hidden items-center gap-1.5 border-l border-line/70 pl-4 md:flex">
            <ShieldCheck className="h-3.5 w-3.5 text-mute" />
            <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-mute">
              {isGuest ? "Guest run" : username || "Verified"}
            </span>
          </div>
          <button
            type="button"
            onClick={onExit}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-mute transition-colors hover:border-choke/40 hover:text-choke"
            aria-label="Leave run"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="absolute inset-x-0 bottom-0 flex gap-0.5 px-4 pb-0.5 sm:hidden">
        {Array.from({ length: total }).map((_, index) => (
          <span
            key={index}
            className={cn(
              "h-0.5 flex-1",
              index < answered ? "bg-clutch" : index === answered ? "bg-signal" : "bg-line/80",
            )}
          />
        ))}
      </div>
    </header>
  );
}
