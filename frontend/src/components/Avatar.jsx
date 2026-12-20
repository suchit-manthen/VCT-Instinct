import { cn } from "../lib/utils";

function initials(name = "?") {
  return (
    name
      .replace(/[^a-zA-Z0-9 ]/g, "")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "?"
  );
}

const palettes = [
  ["#ECE8E1", "#1C2C3D"],
  ["#FF4655", "#2B141A"],
  ["#10D9A0", "#0C2922"],
  ["#F2C94C", "#2B2511"],
  ["#7CC4FA", "#122638"],
  ["#E0A9FF", "#231933"],
];

function paletteFor(name = "") {
  const hash = [...name].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return palettes[hash % palettes.length];
}

export function Avatar({ name, src, size = "md", className, ring = false, decorative = true }) {
  const sizes = {
    xs: "h-7 w-7 text-xs",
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
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[3px] border border-line font-display uppercase tracking-wide shadow-soft",
        sizes[size],
        ring && "ring-2 ring-brand/60 ring-offset-2 ring-offset-ink-900",
        className,
      )}
      style={{ background: src ? "#0B131B" : bg }}
      aria-hidden={decorative ? "true" : undefined}
      aria-label={decorative ? undefined : name}
    >
      {src ? (
        <img src={src} alt="" className="h-full w-full object-cover" loading="lazy" />
      ) : (
        <span style={{ color: fg }}>{initials(name)}</span>
      )}
    </span>
  );
}
