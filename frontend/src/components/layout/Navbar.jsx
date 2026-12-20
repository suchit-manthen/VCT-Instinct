import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { ChevronDown, LogOut, Menu, Shield, User, X } from "lucide-react";
import { useAuth } from "../../providers/AuthProvider";
import { Avatar } from "../Avatar";
import { Logo } from "../Logo";
import { cn } from "../../lib/utils";

const links = [
  { to: "/play/clutch-or-choke", label: "Play" },
  { to: "/games", label: "Modes" },
  { to: "/leaderboard", label: "Leaderboard" },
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
    <header className="sticky top-0 z-50 border-b border-line bg-ink-950/92 backdrop-blur-md">
      <div className="site-container flex min-h-16 items-center justify-between gap-4 py-2">
        <div className="flex items-center gap-8">
          <Logo />
          <nav className="hidden items-center gap-6 lg:flex" aria-label="Primary">
            {links.map((link) => (
              <NavLink
                key={link.label}
                to={link.to}
                className={({ isActive }) => cn("nav-link", isActive && "nav-link-active")}
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="hidden items-center gap-3 lg:flex">
          {isAuthenticated ? (
            <>
              {isStaff ? (
                <Link
                  to="/studio"
                  className="flex items-center gap-1.5 rounded-[3px] border border-signal/35 bg-signal/10 px-3 py-1.5 text-xs font-semibold text-signal transition-colors hover:bg-signal/15"
                >
                  <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                  Studio
                </Link>
              ) : null}
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((open) => !open)}
                  className="flex items-center gap-2 rounded-[3px] border border-line bg-ink-850 px-2.5 py-1.5 text-xs font-medium text-chalk transition-colors hover:border-chalk/30 hover:bg-ink-800"
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                >
                  <Avatar
                    name={user?.profile?.display_name || user?.username}
                    src={user?.profile?.avatar_url}
                    size="xs"
                  />
                  <span className="max-w-[130px] truncate">
                    {user?.profile?.display_name || user?.username}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-mute" aria-hidden="true" />
                </button>
                {menuOpen ? (
                  <div
                    className="absolute right-0 top-[calc(100%+8px)] w-52 overflow-hidden rounded-[4px] border border-line bg-ink-850 p-1.5 shadow-card"
                    role="menu"
                  >
                    <Link
                      to={`/profile/${user.username}`}
                      className="flex items-center gap-2.5 rounded-[3px] px-3 py-2 text-xs font-medium text-mute transition-colors hover:bg-chalk/5 hover:text-chalk"
                      role="menuitem"
                    >
                      <User className="h-3.5 w-3.5" aria-hidden="true" />
                      My profile
                    </Link>
                    <button
                      type="button"
                      onClick={logout}
                      className="flex w-full items-center gap-2.5 rounded-[3px] px-3 py-2 text-left text-xs font-medium text-mute transition-colors hover:bg-chalk/5 hover:text-brand"
                      role="menuitem"
                    >
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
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
          {mobileOpen ? <X className="h-4 w-4" aria-hidden="true" /> : <Menu className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>

      {mobileOpen ? (
        <div className="border-t border-line bg-ink-950 px-5 pb-6 pt-3 lg:hidden">
          <nav className="flex flex-col" aria-label="Mobile primary">
            {links.map((link) => (
              <Link
                key={link.label}
                to={link.to}
                className="border-b border-line/50 py-3 text-sm font-medium text-mute transition-colors hover:text-chalk"
              >
                {link.label}
              </Link>
            ))}
            {isStaff ? (
              <Link
                to="/studio"
                className="border-b border-line/50 py-3 text-sm font-semibold text-signal"
              >
                Studio
              </Link>
            ) : null}
          </nav>
          <div className="mt-4 flex gap-2">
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
