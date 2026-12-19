import { Navigate, Link, useSearchParams } from "react-router-dom";
import {
  BarChart3,
  Database,
  Film,
  Gamepad2,
  ListChecks,
  Shield,
  ShieldAlert,
} from "lucide-react";
import { useAuth } from "../providers/AuthProvider";
import { Avatar } from "../components/Avatar";
import { LoadingState } from "../components/States";
import { cn } from "../lib/utils";
import { usePageTitle } from "../lib/usePageTitle";
import { AnalyticsPanel } from "../features/studio/AnalyticsPanel";
import { ClipsPanel } from "../features/studio/ClipsPanel";
import { ChallengesPanel } from "../features/studio/ChallengesPanel";
import { ModesPanel } from "../features/studio/ModesPanel";

const tabs = [
  { key: "overview", label: "Overview", icon: BarChart3, note: "Analytics" },
  { key: "clips", label: "Clips", icon: Film, note: "Content" },
  { key: "challenges", label: "Challenges", icon: ListChecks, note: "Playlists" },
  { key: "modes", label: "Modes", icon: Gamepad2, note: "Availability" },
];

export default function StudioPage() {
  const { user, isAuthenticated, isStaff, loading } = useAuth();
  usePageTitle("Control Room");
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get("tab");
  const activeTab = tabs.some((tab) => tab.key === requested) ? requested : "overview";

  if (loading) return <LoadingState label="Opening control room" full />;
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: "/studio" }} replace />;
  }
  if (!isStaff) {
    return (
      <div className="site-container py-20">
        <div className="mx-auto max-w-lg rounded-2xl border border-choke/25 bg-choke/[0.04] p-8 text-center shadow-card">
          <ShieldAlert className="mx-auto h-8 w-8 text-choke" />
          <h1 className="mt-4 font-display text-3xl uppercase text-chalk">Access denied</h1>
          <p className="mt-2 text-sm leading-relaxed text-mute">
            The Control Room is restricted to league administrators. Your account does not have
            staff permissions.
          </p>
          <Link to="/" className="btn-outline btn-sm mt-5">
            Return to the league
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <section className="relative overflow-hidden border-b border-line/60">
        <div className="absolute inset-0 grid-bg opacity-50" />
        <div className="pointer-events-none absolute right-0 top-0 h-[300px] w-[420px] rounded-full bg-signal/[0.05] blur-[110px]" />
        <div className="site-container relative py-8 sm:py-10">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 border border-signal/25 bg-signal/[0.06] px-2 py-1 font-mono text-[8px] uppercase tracking-[0.16em] text-signal">
                  <Shield className="h-3 w-3" /> Admin only
                </span>
                <span className="font-mono text-[8px] uppercase tracking-[0.14em] text-mute">
                  <Database className="mr-1 inline h-3 w-3" /> Live data
                </span>
              </div>
              <h1 className="mt-3 display text-4xl text-chalk sm:text-5xl">Control Room</h1>
              <p className="mt-2 max-w-xl text-xs leading-relaxed text-mute">
                Everything in the league — clips, timestamps, scoring, challenges, availability,
                and analytics — without touching application code.
              </p>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-right">
                <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-mute">Signed in</p>
                <p className="mt-1 text-sm font-semibold text-chalk">
                  {user?.profile?.display_name || user?.username}
                </p>
                <p className="font-mono text-[7px] uppercase tracking-[0.1em] text-signal">Staff access</p>
              </div>
              <Avatar name={user?.profile?.display_name || user?.username} src={user?.profile?.avatar_url} size="md" ring />
              <Link to="/" className="btn-ghost btn-sm">
                Exit to site
              </Link>
            </div>
          </div>

          <div className="mt-7 flex gap-1 overflow-x-auto border-t border-line/50 pt-3 no-scrollbar">
            {tabs.map(({ key, label, icon: Icon, note }) => (
              <button
                key={key}
                type="button"
                onClick={() => setSearchParams(key === "overview" ? {} : { tab: key })}
                className={cn("admin-tab", activeTab === key && "admin-tab-active")}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
                <span className="hidden font-mono text-[7px] uppercase tracking-[0.1em] text-mute/50 sm:inline">
                  {note}
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="site-container py-7 sm:py-9">
        <div className="animate-fade-up">
          {activeTab === "overview" ? <AnalyticsPanel /> : null}
          {activeTab === "clips" ? <ClipsPanel /> : null}
          {activeTab === "challenges" ? <ChallengesPanel /> : null}
          {activeTab === "modes" ? <ModesPanel /> : null}
        </div>
      </div>
    </div>
  );
}
