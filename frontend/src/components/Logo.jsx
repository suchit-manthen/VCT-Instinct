import { Link } from "react-router-dom";
import { cn } from "../lib/utils";

export function Logo({ compact = false, className, to = "/" }) {
  return (
    <Link
      to={to}
      aria-label="VCT Instinct home"
      className={cn("group inline-flex items-center gap-2.5", className)}
    >
      <span className="relative flex h-8 w-8 items-center justify-center">
        <svg viewBox="0 0 36 36" className="h-8 w-8" aria-hidden="true">
          <path
            d="M4 7h27v6H10v10h21v6H4z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            className="text-clutch transition-colors group-hover:text-clutch-bright"
          />
          <path d="M15 17h15" stroke="currentColor" strokeWidth="2.2" className="text-choke" />
          <circle cx="18" cy="18" r="13.5" stroke="currentColor" strokeWidth="1" className="text-white/20" />
        </svg>
        <span className="absolute -right-1 -top-1 h-1.5 w-1.5 bg-signal" />
      </span>
      <span className="flex flex-col leading-none">
        <span className="font-display text-[17px] uppercase tracking-[0.04em] text-chalk">
          <span className="text-signal">VCT</span> INSTINCT
        </span>
        {!compact ? (
          <span className="mt-1 font-mono text-[7.5px] uppercase tracking-[0.28em] text-mute">
            Clutch or Choke?
          </span>
        ) : null}
      </span>
    </Link>
  );
}

export function LogoMark({ className }) {
  return (
    <svg viewBox="0 0 36 36" className={cn("h-10 w-10", className)} aria-hidden="true">
      <path d="M4 7h27v6H10v10h21v6H4z" fill="none" stroke="#37f3a1" strokeWidth="2.2" />
      <path d="M15 17h15" stroke="#ff4057" strokeWidth="2.2" />
      <circle cx="18" cy="18" r="13.5" stroke="rgba(243,245,240,.2)" strokeWidth="1" />
    </svg>
  );
}
