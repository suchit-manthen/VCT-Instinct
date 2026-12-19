import { Link } from "react-router-dom";
import { LogoMark } from "../Logo";

const links = [
  { label: "Clutch or Choke?", to: "/play/clutch-or-choke" },
  { label: "The run", to: "/games" },
  { label: "Leaderboards", to: "/leaderboard" },
];

export function Footer() {
  return (
    <footer className="border-t border-line/60 bg-ink-950">
      <div className="site-container flex flex-col gap-6 py-8 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <LogoMark className="h-6 w-6" />
          <span className="font-display text-sm uppercase tracking-[0.08em] text-chalk">
            VCT Instinct
          </span>
        </div>

        <nav
          className="flex flex-wrap items-center gap-x-6 gap-y-2"
          aria-label="Footer"
        >
          {links.map((link) => (
            <Link
              key={link.label}
              to={link.to}
              className="font-mono text-[9px] uppercase tracking-[0.14em] text-mute transition-colors hover:text-chalk"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-mute/60">
          © {new Date().getFullYear()} VCT Instinct
        </p>
      </div>

      <div className="site-container pb-6">
        <p className="max-w-3xl text-[10px] leading-relaxed text-mute/50">
          An independent, unofficial fan project built around clips from the
          VALORANT Champions Tour. Not affiliated with or endorsed by Riot Games.
          VALORANT and related marks belong to Riot Games.
        </p>
      </div>
    </footer>
  );
}
