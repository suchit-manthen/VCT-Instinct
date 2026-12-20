import { useState } from "react";
import { Link } from "react-router-dom";
import { LogoMark } from "../Logo";
import { SuggestClipModal } from "../../features/submissions/SuggestClipModal";

const links = [
  { label: "Home", to: "/" },
  { label: "Rules & scoring", to: "/play/clutch-or-choke" },
  { label: "Leaderboard", to: "/leaderboard" },
];

export function Footer() {
  const [suggestOpen, setSuggestOpen] = useState(false);

  return (
    <>
      <footer className="border-t border-line/70 bg-ink-950">
        <div className="site-container flex flex-col gap-5 py-8 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <LogoMark className="h-6 w-6" />
            <span className="font-display text-sm uppercase tracking-[0.06em] text-chalk">
              VCT Instinct
            </span>
          </div>

          <nav className="flex flex-wrap items-center gap-x-6 gap-y-2" aria-label="Footer">
            {links.map((link) => (
              <Link
                key={link.label}
                to={link.to}
                className="text-xs font-medium text-mute transition-colors hover:text-chalk"
              >
                {link.label}
              </Link>
            ))}
            <button
              type="button"
              onClick={() => setSuggestOpen(true)}
              className="text-xs font-medium text-mute transition-colors hover:text-chalk"
            >
              Suggest a clip
            </button>
          </nav>

          <p className="text-xs text-mute">© {new Date().getFullYear()} VCT Instinct</p>
        </div>

        <div className="site-container pb-6">
          <p className="max-w-3xl text-xs leading-relaxed text-mute">
            Unofficial fan project built around VALORANT Champions Tour clips. Not affiliated with or
            endorsed by Riot Games.
          </p>
        </div>
      </footer>
      <SuggestClipModal open={suggestOpen} onClose={() => setSuggestOpen(false)} />
    </>
  );
}
