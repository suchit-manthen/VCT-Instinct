import { Link } from "react-router-dom";
import { cn } from "../lib/utils";

export function Logo({ compact = false, className, to = "/" }) {
  return (
    <Link
      to={to}
      aria-label="VCT Instinct home"
      className={cn("group inline-flex items-center gap-2.5", className)}
    >
      <LogoMark className="h-7 w-7 shrink-0" />
      <span className="flex flex-col leading-none">
        <span className="font-display text-lg uppercase tracking-[0.05em] text-chalk">
          <span className="text-brand">VCT</span> INSTINCT
        </span>
        {!compact ? (
          <span className="mt-0.5 font-sans text-xs font-medium tracking-[0.04em] text-mute">
            Clutch or Choke
          </span>
        ) : null}
      </span>
    </Link>
  );
}

export function LogoMark({ className }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("h-8 w-8", className)} aria-hidden="true">
      <rect x="1.5" y="1.5" width="29" height="29" rx="2" fill="#152230" stroke="#2A3B4C" strokeWidth="1.5" />
      <path d="M7.5 9.5L13.5 22.5H17.2L11.2 9.5H7.5Z" fill="#ECE8E1" />
      <path d="M24.5 9.5L19.4 20.4H15.8L20.9 9.5H24.5Z" fill="#FF4655" />
    </svg>
  );
}
