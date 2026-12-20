import { AlertTriangle, Loader2, RefreshCw, SearchX } from "lucide-react";
import { cn } from "../lib/utils";

export function Spinner({ className }) {
  return <Loader2 className={cn("h-5 w-5 animate-spin", className)} aria-hidden="true" />;
}

export function LoadingState({ label = "Loading", className, full = false }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex flex-col items-center justify-center gap-3 py-20 text-center",
        full && "min-h-[60vh]",
        className,
      )}
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-[4px] border border-line bg-ink-850">
        <Spinner className="h-5 w-5 text-brand" />
      </div>
      <p className="text-xs font-semibold text-mute">{label}</p>
    </div>
  );
}

export function ErrorState({
  title = "Couldn't load this page",
  message = "We couldn't load this right now.",
  onRetry,
  headingLevel = "h2",
  className,
}) {
  const Heading = headingLevel;
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center gap-4 rounded-[4px] border border-brand/35 bg-ink-850 px-6 py-14 text-center",
        className,
      )}
    >
      <AlertTriangle className="h-7 w-7 text-brand" aria-hidden="true" />
      <div>
        <Heading className="font-display text-2xl uppercase text-chalk">{title}</Heading>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-mute">{message}</p>
      </div>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="btn-outline btn-sm">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({
  title = "Nothing here yet",
  message,
  action,
  headingLevel = "h2",
  className,
}) {
  const Heading = headingLevel;
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-4 rounded-[4px] border border-line bg-ink-850 px-6 py-14 text-center",
        className,
      )}
    >
      <SearchX className="h-6 w-6 text-mute" aria-hidden="true" />
      <div>
        <Heading className="font-display text-xl uppercase text-chalk">{title}</Heading>
        {message ? <p className="mx-auto mt-2 max-w-md text-sm text-mute">{message}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Skeleton({ className }) {
  return <div className={cn("animate-pulse rounded-[4px] bg-ink-850", className)} />;
}
