import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import {
  CalendarDays,
  CheckCircle2,
  Crosshair,
  Crown,
  Flame,
  Gem,
  Medal,
  Pencil,
  Play,
  Radio,
  Shield,
  Sparkles,
  Target,
  Trophy,
  Zap,
} from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../providers/AuthProvider";
import { useToast } from "../providers/ToastProvider";
import { cn, formatDate, formatDateTime, formatNumber } from "../lib/utils";
import { usePageTitle } from "../lib/usePageTitle";
import { Avatar } from "../components/Avatar";
import { Modal } from "../components/Modal";
import { EmptyState, ErrorState, LoadingState, Spinner } from "../components/States";

const icons = {
  crosshair: Crosshair,
  flame: Flame,
  zap: Zap,
  crown: Crown,
  medal: Medal,
  target: Target,
  shield: Shield,
  gem: Gem,
  radio: Radio,
};

function AchievementCard({ achievement }) {
  const Icon = icons[achievement.icon] || Trophy;
  return (
    <div
      className={cn(
        "relative rounded-xl border p-4 shadow-soft",
        achievement.unlocked
          ? "border-signal/25 bg-signal/[0.035]"
          : "border-line/60 bg-ink-900/30 opacity-55",
      )}
    >
      <div className="flex items-start justify-between">
        <span
          className={cn(
            "flex h-9 w-9 items-center justify-center border",
            achievement.unlocked
              ? "border-signal/30 text-signal"
              : "border-line text-mute",
          )}
        >
          <Icon className="h-4 w-4" />
        </span>
        {achievement.unlocked ? (
          <span className="font-mono text-[7px] uppercase tracking-[0.12em] text-signal">Unlocked</span>
        ) : (
          <span className="font-mono text-[7px] uppercase tracking-[0.12em] text-mute">Locked</span>
        )}
      </div>
      <p className="mt-4 font-mono text-[9px] font-bold uppercase tracking-[0.1em] text-chalk">
        {achievement.name}
      </p>
      <p className="mt-1.5 text-[11px] leading-relaxed text-mute">{achievement.description}</p>
      {achievement.unlocked_at ? (
        <p className="mt-2 font-mono text-[7px] uppercase tracking-[0.1em] text-mute/60">
          {formatDate(achievement.unlocked_at, { year: "numeric" })}
        </p>
      ) : null}
    </div>
  );
}

function EditProfileModal({ open, onClose, profile }) {
  const queryClient = useQueryClient();
  const { refreshUser } = useAuth();
  const { push } = useToast();
  const fileRef = useRef(null);
  const [displayName, setDisplayName] = useState(profile.display_name || "");
  const [bio, setBio] = useState(profile.bio || "");
  const [avatar, setAvatar] = useState(null);

  useEffect(() => {
    if (open) {
      setDisplayName(profile.display_name || "");
      setBio(profile.bio || "");
      setAvatar(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  }, [open, profile]);

  const mutation = useMutation({
    mutationFn: async () => {
      const form = new FormData();
      form.append("display_name", displayName);
      form.append("bio", bio);
      if (avatar) form.append("avatar", avatar);
      return api("/api/auth/me/", { method: "PATCH", body: form, form: true });
    },
    onSuccess: async (user) => {
      push({ title: "Profile updated", tone: "success" });
      await refreshUser();
      queryClient.invalidateQueries({ queryKey: ["profile", user.username] });
      onClose();
    },
    onError: (error) => push({ title: "Could not save profile", description: error.message, tone: "error" }),
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit profile"
      subtitle="Your public identity in the league."
      width="max-w-lg"
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={() => mutation.mutate()} disabled={mutation.isPending}>
            {mutation.isPending ? <Spinner className="h-4 w-4" /> : null}
            Save changes
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="label" htmlFor="display-name">
            Display name
          </label>
          <input
            id="display-name"
            className="input"
            value={displayName}
            maxLength={40}
            onChange={(event) => setDisplayName(event.target.value)}
            placeholder={profile.username}
          />
        </div>
        <div>
          <label className="label" htmlFor="bio">
            Bio
          </label>
          <textarea
            id="bio"
            className="input min-h-[90px] resize-y"
            value={bio}
            maxLength={180}
            onChange={(event) => setBio(event.target.value)}
            placeholder="One line about your read."
          />
          <p className="mt-1 text-right font-mono text-[8px] text-mute">{bio.length}/180</p>
        </div>
        <div>
          <label className="label" htmlFor="avatar">
            Avatar
          </label>
          <input
            id="avatar"
            ref={fileRef}
            type="file"
            accept="image/*"
            className="block w-full cursor-pointer border border-line bg-ink-950/60 px-3 py-2 text-xs text-mute file:mr-3 file:border-0 file:bg-ink-800 file:px-3 file:py-1.5 file:font-mono file:text-[9px] file:uppercase file:tracking-[0.1em] file:text-chalk"
            onChange={(event) => setAvatar(event.target.files?.[0] || null)}
          />
          <p className="mt-1 font-mono text-[8px] text-mute">JPG, PNG, or WebP · max 4 MB</p>
        </div>
      </div>
    </Modal>
  );
}

export default function ProfilePage() {
  const { username } = useParams();
  const [editOpen, setEditOpen] = useState(false);
  const { push } = useToast();

  const profileQuery = useQuery({
    queryKey: ["profile", username],
    queryFn: () => api(`/api/profiles/${username}/`),
    retry: false,
  });
  usePageTitle(profileQuery.data?.profile?.display_name || "Player Profile");

  if (profileQuery.isLoading) return <LoadingState label="Loading player dossier" full />;
  if (profileQuery.isError) {
    return (
      <div className="site-container py-20">
        <ErrorState
          title={profileQuery.error?.status === 404 ? "Player not found" : "Dossier unavailable"}
          message={
            profileQuery.error?.status === 404
              ? "That username is not in the league."
              : profileQuery.error.message
          }
          onRetry={() => profileQuery.refetch()}
        />
      </div>
    );
  }

  const { profile, achievements, mode_progress: modeProgress, recent_sessions: recent, is_self: isSelf } = profileQuery.data;
  const unlocked = achievements.filter((item) => item.unlocked);
  const currentTier =
    profile.best_score >= 900
      ? "Absolute Prediction Machine"
      : profile.best_score >= 700
        ? "Clutch Expert"
        : profile.best_score >= 500
          ? "Certified Gamer"
          : profile.best_score >= 300
            ? "Average Chat Member"
            : "Spectator";

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      push({ title: "Profile link copied", tone: "success" });
    } catch {
      push({ title: "Clipboard unavailable", tone: "error" });
    }
  };

  return (
    <div>
      <section className="relative overflow-hidden border-b border-line/60">
        <div className="absolute inset-0 grid-bg opacity-50" />
        <div className="pointer-events-none absolute left-1/3 top-0 h-[420px] w-[420px] rounded-full bg-clutch/[0.06] blur-[110px]" />
        <div className="site-container relative py-10 sm:py-16">
          <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              <div className="relative">
                <Avatar
                  name={profile.display_name || profile.username}
                  src={profile.avatar_url}
                  size="2xl"
                  ring
                />
                <span className="absolute -bottom-2 right-0 rounded-md border border-line bg-ink-900 px-2 py-1 font-mono text-[8px] uppercase tracking-[0.12em] text-signal">
                  #{profile.rank}
                </span>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-mute">@{profile.username}</p>
                  {isSelf ? (
                    <span className="chip border-clutch/25 text-clutch">Your profile</span>
                  ) : null}
                  <span className="chip border-signal/25 text-signal">{currentTier}</span>
                </div>
                <h1 className="mt-2 display text-5xl text-chalk sm:text-6xl">
                  {profile.display_name || profile.username}
                </h1>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-mute">
                  {profile.bio || "No bio. Just reads."}
                </p>
                <p className="mt-3 flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.12em] text-mute/60">
                  <CalendarDays className="h-3 w-3" /> Joined {formatDate(profile.joined_at, { year: "numeric" })}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {isSelf ? (
                <button type="button" className="btn-outline btn-sm" onClick={() => setEditOpen(true)}>
                  <Pencil className="h-3.5 w-3.5" /> Edit profile
                </button>
              ) : null}
              <button type="button" className="btn-ghost btn-sm" onClick={copyLink}>
                Copy link
              </button>
              <Link to="/play/clutch-or-choke" className="btn-primary btn-sm">
                <Play className="h-3 w-3" /> Play
              </Link>
            </div>
          </div>

          <div className="mt-9 grid grid-cols-2 overflow-hidden rounded-xl border border-line bg-ink-850/60 shadow-soft md:grid-cols-6">
            {[
              { label: "Total XP", value: formatNumber(profile.total_xp), icon: Sparkles, accent: "text-signal" },
              { label: "Games", value: profile.games_played, icon: CheckCircle2, accent: "text-clutch" },
              { label: "Accuracy", value: `${profile.accuracy}%`, icon: Target, accent: "text-clutch" },
              { label: "Best score", value: formatNumber(profile.best_score), icon: Trophy, accent: "text-signal" },
              { label: "Best streak", value: profile.best_streak, icon: Flame, accent: "text-orange-400" },
              { label: "Predictions", value: formatNumber(profile.predictions_made), icon: Crosshair, accent: "text-cyan-300" },
            ].map(({ label, value, icon: Icon, accent }, index) => (
              <div
                key={label}
                className={cn(
                  "p-4",
                  index > 0 && "border-l border-line/60",
                  index >= 3 && "max-md:border-t",
                  index === 3 && "max-md:border-l-0",
                )}
              >
                <Icon className={cn("h-3.5 w-3.5", accent)} />
                <p className="mt-2 font-display text-2xl text-chalk sm:text-3xl">{value}</p>
                <p className="mt-1 font-mono text-[7px] uppercase tracking-[0.12em] text-mute">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="site-container py-10 sm:py-14">
        <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
          <section>
            <div className="mb-4 flex items-end justify-between">
              <div>
                <p className="eyebrow">Trophy case</p>
                <h2 className="mt-2 display text-3xl text-chalk">Achievements</h2>
              </div>
              <span className="font-mono text-[9px] uppercase tracking-[0.13em] text-mute">
                {unlocked.length}/{achievements.length} unlocked
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {achievements.map((achievement) => (
                <AchievementCard key={achievement.code} achievement={achievement} />
              ))}
            </div>

            <div className="mb-4 mt-10 flex items-end justify-between">
              <div>
                <p className="eyebrow">Match history</p>
                <h2 className="mt-2 display text-3xl text-chalk">Recent activity</h2>
              </div>
              <span className="font-mono text-[9px] uppercase tracking-[0.13em] text-mute">Last 5 runs</span>
            </div>
            {recent.length ? (
              <div className="divide-y divide-line/50 overflow-hidden rounded-xl border border-line bg-ink-850/60 shadow-soft">
                {recent.map((session) => {
                  const row = (
                    <div className="flex flex-col gap-3 px-4 py-4 transition-colors hover:bg-white/[0.025] sm:flex-row sm:items-center">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 items-center justify-center border border-line text-mute">
                          <Crosshair className="h-4 w-4" />
                        </span>
                        <div>
                          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-chalk">
                            {session.mode?.title || "Run"}
                          </p>
                          <p className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.1em] text-mute">
                            {formatDateTime(session.completed_at)} · {session.answered_count}/{session.total_rounds} rounds
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-1 flex-wrap items-center justify-between gap-4 sm:justify-end sm:gap-8">
                        <div className="text-right">
                          <p className="font-mono text-[7px] uppercase tracking-[0.1em] text-mute">Accuracy</p>
                          <p className="mt-0.5 font-display text-lg text-chalk">{session.accuracy}%</p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono text-[7px] uppercase tracking-[0.1em] text-mute">Streak</p>
                          <p className="mt-0.5 font-display text-lg text-chalk">{session.best_streak}</p>
                        </div>
                        <div className="min-w-[70px] text-right">
                          <p className="font-mono text-[7px] uppercase tracking-[0.1em] text-mute">Score</p>
                          <p className="mt-0.5 font-display text-xl text-clutch">{formatNumber(session.total_score)}</p>
                        </div>
                        {isSelf ? (
                          <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-mute">View →</span>
                        ) : null}
                      </div>
                    </div>
                  );
                  return isSelf ? (
                    <Link key={session.id} to={`/results/${session.id}`} className="block">
                      {row}
                    </Link>
                  ) : (
                    <div key={session.id}>{row}</div>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                title="No completed runs"
                message={isSelf ? "Your match history will appear here after a full session." : "This player hasn't completed a run yet."}
                action={
                  isSelf ? (
                    <Link to="/play/clutch-or-choke" className="btn-primary btn-sm">
                      Start a run
                    </Link>
                  ) : null
                }
              />
            )}
          </section>

          <aside className="space-y-4">
            <div className="rounded-xl border border-line bg-ink-850/70 p-5 shadow-soft">
              <div className="flex items-center justify-between">
                <p className="eyebrow">Personal best</p>
                <Trophy className="h-4 w-4 text-signal" />
              </div>
              <p className="mt-4 font-display text-5xl text-chalk">{formatNumber(profile.best_score)}</p>
              <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.12em] text-mute">Best single-run score</p>
              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line/60 pt-4">
                <div>
                  <p className="font-mono text-[8px] uppercase tracking-[0.11em] text-mute">Best streak</p>
                  <p className="mt-1 font-display text-2xl text-chalk">{profile.best_streak}</p>
                </div>
                <div>
                  <p className="font-mono text-[8px] uppercase tracking-[0.11em] text-mute">Accuracy</p>
                  <p className="mt-1 font-display text-2xl text-chalk">{profile.accuracy}%</p>
                </div>
              </div>
            </div>

            {modeProgress?.length ? (
              <div className="rounded-xl border border-line bg-ink-850/70 p-5 shadow-soft">
                <div className="flex items-center justify-between">
                  <p className="eyebrow">Mode mastery</p>
                  <Target className="h-4 w-4 text-clutch" />
                </div>
                <div className="mt-4 space-y-3">
                  {modeProgress.map((entry) => (
                    <div key={entry.mode_slug}>
                      <div className="flex items-center justify-between gap-3">
                        <p className="truncate text-xs font-semibold text-chalk">{entry.mode_title}</p>
                        <p className="font-mono text-[8px] uppercase tracking-[0.1em] text-mute">
                          {entry.games_played} runs
                        </p>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between">
                        <p className="font-mono text-[8px] uppercase tracking-[0.1em] text-mute">
                          {entry.accuracy}% accuracy · {entry.best_streak} streak
                        </p>
                        <p className="font-display text-base text-clutch">{formatNumber(entry.best_score)}</p>
                      </div>
                      <div className="mt-1.5 h-1 bg-line">
                        <div className="h-full bg-clutch" style={{ width: `${Math.max(3, entry.accuracy)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="rounded-xl border border-line bg-ink-850/70 p-5 shadow-soft">
              <p className="eyebrow">Player card</p>
              <div className="mt-4 flex items-center gap-4">
                <Avatar name={profile.display_name || profile.username} src={profile.avatar_url} size="lg" />
                <div>
                  <p className="font-display text-xl uppercase text-chalk">{profile.display_name || profile.username}</p>
                  <p className="font-mono text-[8px] uppercase tracking-[0.1em] text-mute">Rank #{profile.rank} · {currentTier}</p>
                </div>
              </div>
              <div className="mt-4 border-t border-line/60 pt-4">
                <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-mute/60">
                  Joined {formatDate(profile.joined_at, { year: "numeric" })}
                </p>
              </div>
            </div>

            {isSelf ? (
              <div className="rounded-xl border border-clutch/25 bg-clutch/[0.035] p-5">
                <p className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-clutch">Keep climbing</p>
                <p className="mt-2 text-xs leading-relaxed text-mute">
                  Your completed runs feed XP, achievements, and official leaderboards. Streaks reset
                  on any miss — protect the run.
                </p>
                <Link to="/play/clutch-or-choke" className="btn-primary btn-sm mt-4 w-full">
                  <Play className="h-3 w-3" /> Next run
                </Link>
              </div>
            ) : (
              <div className="rounded-xl border border-line bg-ink-900/40 p-5">
                <p className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-chalk">Challenge them</p>
                <p className="mt-2 text-xs leading-relaxed text-mute">
                  Beat {profile.display_name || profile.username} on the board. Post a better run.
                </p>
                <Link to="/play/clutch-or-choke" className="btn-outline btn-sm mt-4 w-full">
                  Take a run
                </Link>
              </div>
            )}
          </aside>
        </div>
      </div>

      {isSelf ? (
        <EditProfileModal open={editOpen} onClose={() => setEditOpen(false)} profile={profile} />
      ) : null}
    </div>
  );
}
