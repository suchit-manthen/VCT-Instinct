import { AlertTriangle, Loader2, RefreshCw, SearchX } from "lucide-react";
import { cn } from "../lib/utils";

export function Spinner({ className }) {
  return <Loader2 className={cn("h-5 w-5 animate-spin", className)} aria-hidden="true" />;
}

export function LoadingState({ label = "Loading", className, full = false }) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-4 py-20 text-center",
        full && "min-h-[60vh]",
        className,
      )}
    >
      <div className="relative flex h-12 w-12 items-center justify-center">
        <span className="absolute inset-0 rounded-full border border-clutch/30" />
        <span className="absolute inset-0 animate-ping rounded-full border border-clutch/20" />
        <Spinner className="h-5 w-5 text-clutch" />
      </div>
      <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-mute">{label}</p>
    </div>
  );
}

export function ErrorState({
  title = "Signal lost",
  message = "We couldn't load this right now.",
  onRetry,
  className,
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-4 rounded-xl border border-choke/20 bg-choke/[0.03] px-6 py-16 text-center", className)}>
      <AlertTriangle className="h-7 w-7 text-choke" />
      <div>
        <h3 className="font-display text-2xl uppercase text-chalk">{title}</h3>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-mute">{message}</p>
      </div>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="btn-outline btn-sm">
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({ title = "Nothing here yet", message, action, className }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-4 rounded-xl border border-line bg-ink-900/50 px-6 py-14 text-center", className)}>
      <SearchX className="h-6 w-6 text-mute" />
      <div>
        <h3 className="font-display text-xl uppercase text-chalk">{title}</h3>
        {message ? <p className="mx-auto mt-2 max-w-md text-sm text-mute">{message}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Skeleton({ className }) {
  return (
    <div
      className={cn(
        "animate-shimmer rounded-lg bg-[length:200%_100%] bg-[linear-gradient(90deg,#101317_25%,#181d21_50%,#101317_75%)]",
        className,
      )}
    />
  );
}
