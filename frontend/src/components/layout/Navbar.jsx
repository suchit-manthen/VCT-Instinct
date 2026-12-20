import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { ChevronDown, LogOut, Menu, Play, Shield, User, X } from "lucide-react";
import { useAuth } from "../../providers/AuthProvider";
import { useStartRun } from "../../lib/useStartRun";
import { Avatar } from "../Avatar";
import { Logo } from "../Logo";
import { Spinner } from "../States";
import { cn } from "../../lib/utils";

const links = [
  { to: "/play/clutch-or-choke", label: "Rules & scoring" },
  { to: "/leaderboard", label: "Leaderboard" },
];

export function Navbar() {
  const { user, isAuthenticated, isStaff, logout } = useAuth();
  const startRun = useStartRun();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const menuTriggerRef = useRef(null);
  const mobileTriggerRef = useRef(null);
  const location = useLocation();

  useEffect(() => {
    setMobileOpen(false);
    setMenuOpen(false);
  }, [location.pathname, location.hash]);

  useEffect(() => {
    if (!menuOpen && !mobileOpen) return undefined;
    const closeOutside = (event) => {
      if (menuOpen && menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    };
    const onKey = (event) => {
      if (event.key === "Escape") {
        if (menuOpen) {
          setMenuOpen(false);
          menuTriggerRef.current?.focus();
        }
        if (mobileOpen) {
          setMobileOpen(false);
          mobileTriggerRef.current?.focus();
        }
      }
    };
    document.addEventListener("mousedown", closeOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", closeOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen, mobileOpen]);

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-ink-950/95 backdrop-blur-md">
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
          <button
            type="button"
            onClick={() => startRun.mutate({})}
            disabled={startRun.isPending}
            className="btn-primary btn-sm"
          >
            {startRun.isPending ? (
              <Spinner className="h-3.5 w-3.5" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            )}
            Play now
          </button>

          {isAuthenticated ? (
            <>
              {isStaff ? (
                <Link
                  to="/studio"
                  className="flex min-h-[36px] items-center gap-1.5 rounded-[3px] border border-signal/35 bg-signal/10 px-3 py-1.5 text-xs font-semibold text-signal transition-colors hover:bg-signal/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                  Studio
                </Link>
              ) : null}
              <div className="relative" ref={menuRef}>
                <button
                  ref={menuTriggerRef}
                  type="button"
                  onClick={() => setMenuOpen((open) => !open)}
                  className="flex min-h-[36px] items-center gap-2 rounded-[3px] border border-line bg-ink-850 px-2.5 py-1.5 text-xs font-semibold text-chalk transition-colors hover:border-chalk/30 hover:bg-ink-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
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
                      className="flex items-center gap-2.5 rounded-[3px] px-3 py-2 text-xs font-semibold text-mute transition-colors hover:bg-chalk/5 hover:text-chalk focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
                      role="menuitem"
                    >
                      <User className="h-3.5 w-3.5" aria-hidden="true" />
                      My profile
                    </Link>
                    <button
                      type="button"
                      onClick={logout}
                      className="flex w-full items-center gap-2.5 rounded-[3px] px-3 py-2 text-left text-xs font-semibold text-mute transition-colors hover:bg-chalk/5 hover:text-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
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
            <Link to="/login" className="btn-ghost btn-sm">
              Sign in
            </Link>
          )}
        </div>

        <button
          ref={mobileTriggerRef}
          type="button"
          onClick={() => setMobileOpen((open) => !open)}
          className="flex h-11 w-11 items-center justify-center rounded-[3px] border border-line text-chalk transition-colors hover:bg-chalk/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand lg:hidden"
          aria-label={mobileOpen ? "Close menu" : "Open menu"}
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? (
            <X className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Menu className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {mobileOpen ? (
        <div className="border-t border-line bg-ink-950 px-5 pb-6 pt-3 lg:hidden">
          <nav className="flex flex-col" aria-label="Mobile primary">
            {links.map((link) => (
              <NavLink
                key={link.label}
                to={link.to}
                className={({ isActive }) =>
                  cn(
                    "border-b border-line/60 py-3.5 text-sm font-semibold transition-colors",
                    isActive ? "border-brand/60 text-chalk" : "text-mute hover:text-chalk",
                  )
                }
              >
                {link.label}
              </NavLink>
            ))}
            {isStaff ? (
              <NavLink
                to="/studio"
                className={({ isActive }) =>
                  cn(
                    "border-b border-line/60 py-3.5 text-sm font-semibold",
                    isActive ? "border-signal/60 text-signal" : "text-signal/90",
                  )
                }
              >
                Studio
              </NavLink>
            ) : null}
          </nav>
          <div className="mt-4 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                startRun.mutate({});
              }}
              disabled={startRun.isPending}
              className="btn-primary w-full"
            >
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              Play now
            </button>
            <div className="flex gap-2">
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
                <Link to="/login" className="btn-outline flex-1">
                  Sign in
                </Link>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}
