import { cn } from "../lib/utils";

function initials(name = "?") {
  return name
    .replace(/[^a-zA-Z0-9 ]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase() || "?";
}

const palettes = [
  ["#37f3a1", "#0d2b21"],
  ["#ffd84d", "#2a230c"],
  ["#69d9ff", "#0b242d"],
  ["#ff4057", "#2c0e14"],
  ["#a78bfa", "#1b1530"],
  ["#ff9f43", "#2a180b"],
];

function paletteFor(name = "") {
  const hash = [...name].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return palettes[hash % palettes.length];
}

export function Avatar({ name, src, size = "md", className, ring = false }) {
  const sizes = {
    xs: "h-7 w-7 text-[10px]",
    sm: "h-9 w-9 text-xs",
    md: "h-11 w-11 text-sm",
    lg: "h-16 w-16 text-lg",
    xl: "h-24 w-24 text-2xl",
    "2xl": "h-32 w-32 text-4xl",
  };
  const [fg, bg] = paletteFor(name);
  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 font-display uppercase tracking-wide shadow-soft",
        sizes[size],
        ring && "ring-2 ring-clutch/50 ring-offset-2 ring-offset-ink-950",
        className,
      )}
      style={{ background: src ? "#0b0d0f" : `linear-gradient(145deg, ${bg}, #0a0c0e)` }}
      aria-label={name}
    >
      {src ? (
        <img src={src} alt="" className="h-full w-full object-cover" loading="lazy" />
      ) : (
        <span style={{ color: fg }}>{initials(name)}</span>
      )}
    </span>
  );
}
