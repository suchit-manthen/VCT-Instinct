import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { ChevronDown, LogOut, Menu, Shield, User, X } from "lucide-react";
import { useAuth } from "../../providers/AuthProvider";
import { Avatar } from "../Avatar";
import { Logo } from "../Logo";
import { cn } from "../../lib/utils";

const links = [
  { to: "/play/clutch-or-choke", label: "Clutch or Choke?", end: false },
  { to: "/games", label: "The run", end: false },
  { to: "/leaderboard", label: "Leaderboard", end: false },
];

export function Navbar() {
  const { user, isAuthenticated, isStaff, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const location = useLocation();

  useEffect(() => {
    setMobileOpen(false);
    setMenuOpen(false);
  }, [location.pathname, location.hash]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const close = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-50 border-b border-line/60 bg-ink-950/85 backdrop-blur-xl">
      <div className="site-container flex h-[68px] items-center justify-between gap-4">
        <div className="flex items-center gap-8">
          <Logo />
          <nav className="hidden items-center gap-6 lg:flex" aria-label="Primary">
            {links.map((link) =>
              link.anchor ? (
                <Link key={link.label} to={link.to} className="nav-link">
                  {link.label}
                </Link>
              ) : (
                <NavLink
                  key={link.label}
                  to={link.to}
                  className={({ isActive }) => cn("nav-link", isActive && "nav-link-active")}
                >
                  {link.label}
                </NavLink>
              ),
            )}
          </nav>
        </div>

        <div className="hidden items-center gap-3 lg:flex">
          {isAuthenticated ? (
            <>
              {isStaff ? (
                <Link
                  to="/studio"
                  className="flex items-center gap-1.5 rounded-lg border border-signal/25 bg-signal/5 px-3 py-2 font-mono text-[9px] uppercase tracking-[0.14em] text-signal transition-colors hover:bg-signal/10"
                >
                  <Shield className="h-3 w-3" />
                  Studio
                </Link>
              ) : null}
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((open) => !open)}
                  className="flex items-center gap-2 rounded-lg border border-line bg-ink-900 px-2 py-1.5 transition-colors hover:border-white/25 hover:bg-ink-800"
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                >
                  <Avatar
                    name={user?.profile?.display_name || user?.username}
                    src={user?.profile?.avatar_url}
                    size="xs"
                  />
                  <span className="max-w-[120px] truncate font-mono text-[10px] uppercase tracking-[0.1em] text-chalk">
                    {user?.profile?.display_name || user?.username}
                  </span>
                  <ChevronDown className="h-3 w-3 text-mute" />
                </button>
                {menuOpen ? (
                  <div
                    className="absolute right-0 top-[calc(100%+8px)] w-52 overflow-hidden rounded-xl border border-line bg-ink-850 p-1.5 shadow-card"
                    role="menu"
                  >
                    <Link
                      to={`/profile/${user.username}`}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs text-mute transition-colors hover:bg-white/5 hover:text-chalk"
                      role="menuitem"
                    >
                      <User className="h-3.5 w-3.5" />
                      My profile
                    </Link>
                    <Link
                      to="/leaderboard"
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs text-mute transition-colors hover:bg-white/5 hover:text-chalk"
                      role="menuitem"
                    >
                      <span className="h-3.5 w-3.5 text-center font-mono text-[10px] leading-[14px]">#</span>
                      Leaderboards
                    </Link>
                    <button
                      type="button"
                      onClick={logout}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs text-mute transition-colors hover:bg-white/5 hover:text-choke"
                      role="menuitem"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign out
                    </button>
                  </div>
                ) : null}
              </div>
            </>
          ) : (
            <>
              <Link to="/login" className="btn-ghost btn-sm">
                Sign in
              </Link>
              <Link to="/play/clutch-or-choke" className="btn-primary btn-sm">
                Play now
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((open) => !open)}
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-line text-chalk transition-colors hover:bg-white/5 lg:hidden"
          aria-label={mobileOpen ? "Close menu" : "Open menu"}
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      {mobileOpen ? (
        <div className="border-t border-line/60 bg-ink-950 px-5 pb-6 pt-4 lg:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile primary">
            {links.map((link) => (
              <Link
                key={link.label}
                to={link.to}
                className="border-b border-line/40 py-3 font-mono text-[11px] uppercase tracking-[0.16em] text-mute transition-colors hover:text-chalk"
              >
                {link.label}
              </Link>
            ))}
            {isStaff ? (
              <Link
                to="/studio"
                className="border-b border-line/40 py-3 font-mono text-[11px] uppercase tracking-[0.16em] text-signal"
              >
                Studio
              </Link>
            ) : null}
          </nav>
          <div className="mt-5 flex gap-2">
            {isAuthenticated ? (
              <>
                <Link to={`/profile/${user.username}`} className="btn-outline flex-1">
                  My profile
                </Link>
                <button type="button" onClick={logout} className="btn-ghost">
                  Sign out
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="btn-outline flex-1">
                  Sign in
                </Link>
                <Link to="/register" className="btn-primary flex-1">
                  Create account
                </Link>
              </>
            )}
          </div>
        </div>
      ) : null}
    </header>
  );
}
