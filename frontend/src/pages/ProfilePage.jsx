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
import { useStartRun } from "../lib/useStartRun";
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

const MAX_AVATAR_BYTES = 4 * 1024 * 1024;

function AchievementCard({ achievement }) {
  const Icon = icons[achievement.icon] || Trophy;
  return (
    <div
      className={cn(
        "rounded-[4px] border p-4 shadow-soft",
        achievement.unlocked
          ? "border-signal/35 bg-signal/[0.05]"
          : "border-line bg-ink-850/70",
      )}
    >
      <div className="flex items-start justify-between">
        <span
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-[3px] border",
            achievement.unlocked
              ? "border-signal/40 text-signal"
              : "border-line text-mute",
          )}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        {achievement.unlocked ? (
          <span className="text-xs font-bold text-signal">Unlocked</span>
        ) : (
          <span className="text-xs font-semibold text-mute">Locked</span>
        )}
      </div>
      <p className="mt-4 text-sm font-bold text-chalk">{achievement.name}</p>
      <p className="mt-1 text-xs leading-relaxed text-mute">{achievement.description}</p>
      {achievement.unlocked_at ? (
        <p className="mt-2 text-xs text-mute">
          Unlocked {formatDate(achievement.unlocked_at, { year: "numeric" })}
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
  const [fileError, setFileError] = useState("");

  useEffect(() => {
    if (open) {
      setDisplayName(profile.display_name || "");
      setBio(profile.bio || "");
      setAvatar(null);
      setFileError("");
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
    onError: (error) =>
      push({ title: "Could not save profile", description: error.message, tone: "error" }),
  });

  const handleFileChange = (event) => {
    setFileError("");
    const file = event.target.files?.[0] || null;
    if (!file) {
      setAvatar(null);
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setFileError("Avatar must be 4 MB or smaller.");
      event.target.value = "";
      setAvatar(null);
      return;
    }
    setAvatar(file);
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!mutation.isPending) mutation.mutate();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit profile"
      subtitle="Update your public display name, bio, and avatar."
      width="max-w-lg"
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            form="edit-profile-form"
            className="btn-primary"
            disabled={mutation.isPending}
          >
            {mutation.isPending ? <Spinner className="h-4 w-4" /> : null}
            Save changes
          </button>
        </>
      }
    >
      <form id="edit-profile-form" onSubmit={handleSubmit} className="space-y-4">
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
          <p className="mt-1 text-right font-mono text-xs tabular-nums text-mute">
            {bio.length}/180
          </p>
        </div>
        <div>
          <label className="label" htmlFor="avatar">
            Avatar
          </label>
          <input
            id="avatar"
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="block w-full cursor-pointer rounded-[3px] border border-line bg-ink-950 px-3 py-2 text-xs text-mute file:mr-3 file:rounded-[2px] file:border-0 file:bg-ink-800 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-chalk"
            onChange={handleFileChange}
          />
          {fileError ? (
            <p role="alert" className="mt-1 text-xs text-brand">
              {fileError}
            </p>
          ) : (
            <p className="mt-1 text-xs text-mute">JPG, PNG, or WebP · max 4 MB</p>
          )}
        </div>
      </form>
    </Modal>
  );
}

export default function ProfilePage() {
  const { username } = useParams();
  const [editOpen, setEditOpen] = useState(false);
  const { push } = useToast();
  const startRun = useStartRun();

  const profileQuery = useQuery({
    queryKey: ["profile", username],
    queryFn: () => api(`/api/profiles/${username}/`),
    retry: false,
  });
  usePageTitle(profileQuery.data?.profile?.display_name || "Player Profile");

  if (profileQuery.isLoading) return <LoadingState label="Loading profile" full />;
  if (profileQuery.isError) {
    return (
      <div className="site-container py-20">
        <ErrorState
          title={profileQuery.error?.status === 404 ? "Player not found" : "Profile unavailable"}
          message={
            profileQuery.error?.status === 404
              ? "That username does not exist on VCT Instinct."
              : profileQuery.error.message
          }
          onRetry={() => profileQuery.refetch()}
        />
      </div>
    );
  }

  const {
    profile,
    achievements,
    mode_progress: modeProgress,
    recent_sessions: recent,
    is_self: isSelf,
  } = profileQuery.data;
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

  const statItems = [
    { label: "Total XP", value: formatNumber(profile.total_xp), icon: Sparkles, accent: "text-signal" },
    { label: "Runs", value: profile.games_played, icon: CheckCircle2, accent: "text-clutch" },
    { label: "Accuracy", value: `${profile.accuracy}%`, icon: Target, accent: "text-clutch" },
    { label: "Best score", value: formatNumber(profile.best_score), icon: Trophy, accent: "text-signal" },
    { label: "Best streak", value: profile.best_streak, icon: Flame, accent: "text-brand" },
    { label: "Calls made", value: formatNumber(profile.predictions_made), icon: Crosshair, accent: "text-chalk" },
  ];

  return (
    <div>
      <section className="border-b border-line bg-ink-900">
        <div className="site-container py-10 sm:py-14">
          <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              <div className="relative w-fit">
                <Avatar
                  name={profile.display_name || profile.username}
                  src={profile.avatar_url}
                  size="2xl"
                  ring
                />
                <span className="absolute -bottom-2 right-0 rounded-[3px] border border-line bg-ink-950 px-2 py-1 font-mono text-xs font-bold tabular-nums text-signal">
                  #{profile.rank}
                </span>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs font-semibold text-mute">@{profile.username}</p>
                  {isSelf ? (
                    <span className="chip border-brand/40 text-brand">Your profile</span>
                  ) : null}
                  <span className="chip border-signal/35 text-signal">{currentTier}</span>
                </div>
                <h1 className="mt-2 display text-5xl text-chalk sm:text-6xl">
                  {profile.display_name || profile.username}
                </h1>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-mute">
                  {profile.bio || "No bio yet."}
                </p>
                <p className="mt-3 flex items-center gap-1.5 text-xs text-mute">
                  <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" /> Joined{" "}
                  {formatDate(profile.joined_at, { year: "numeric" })}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {isSelf ? (
                <button type="button" className="btn-outline btn-sm" onClick={() => setEditOpen(true)}>
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit profile
                </button>
              ) : null}
              <button type="button" className="btn-ghost btn-sm" onClick={copyLink}>
                Copy link
              </button>
              <button
                type="button"
                onClick={() => startRun.mutate({})}
                disabled={startRun.isPending}
                className="btn-primary btn-sm"
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" /> Play
              </button>
            </div>
          </div>

          <div className="mt-9 grid grid-cols-2 overflow-hidden rounded-[4px] border border-line bg-ink-850 shadow-soft md:grid-cols-6">
            {statItems.map(({ label, value, icon: Icon, accent }, index) => (
              <div
                key={label}
                className={cn(
                  "p-4",
                  index % 2 === 1 && "max-md:border-l max-md:border-line",
                  index >= 2 && "max-md:border-t max-md:border-line",
                  index > 0 && "md:border-l md:border-line",
                )}
              >
                <Icon className={cn("h-4 w-4", accent)} aria-hidden="true" />
                <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-chalk sm:text-3xl">
                  {value}
                </p>
                <p className="mt-1 text-xs font-medium text-mute">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="site-container py-10 sm:py-14">
        <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
          <section>
            <div className="mb-4 flex items-end justify-between">
              <h2 className="display text-3xl text-chalk">Achievements</h2>
              <span className="text-xs text-mute">
                <span className="font-mono tabular-nums">
                  {unlocked.length}/{achievements.length}
                </span>{" "}
                unlocked
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {achievements.map((achievement) => (
                <AchievementCard key={achievement.code} achievement={achievement} />
              ))}
            </div>

            <div className="mb-4 mt-10 flex items-end justify-between">
              <h2 className="display text-3xl text-chalk">Recent activity</h2>
              <span className="text-xs font-semibold text-mute">Last 5 runs</span>
            </div>
            {recent.length ? (
              <div className="divide-y divide-line/60 overflow-hidden rounded-[4px] border border-line bg-ink-850 shadow-soft">
                {recent.map((session) => {
                  const row = (
                    <div className="flex flex-col gap-3 px-4 py-4 transition-colors hover:bg-chalk/[0.03] sm:flex-row sm:items-center">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 items-center justify-center rounded-[3px] border border-line text-mute">
                          <Crosshair className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div>
                          <p className="text-sm font-bold text-chalk">
                            {session.mode?.title || "Clutch or Choke?"}
                          </p>
                          <p className="mt-0.5 text-xs text-mute">
                            {formatDateTime(session.completed_at)} ·{" "}
                            <span className="font-mono tabular-nums">
                              {session.answered_count}/{session.total_rounds}
                            </span>{" "}
                            rounds
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-1 flex-wrap items-center justify-between gap-4 sm:justify-end sm:gap-8">
                        <div className="text-right">
                          <p className="text-xs text-mute">Accuracy</p>
                          <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-chalk">
                            {session.accuracy}%
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-mute">Streak</p>
                          <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-chalk">
                            {session.best_streak}
                          </p>
                        </div>
                        <div className="min-w-[70px] text-right">
                          <p className="text-xs text-mute">Score</p>
                          <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-chalk">
                            {formatNumber(session.total_score)}
                          </p>
                        </div>
                        {isSelf ? (
                          <span className="text-xs font-semibold text-brand">View →</span>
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
                message={
                  isSelf
                    ? "Your match history will appear here after your first full run."
                    : "This player hasn't completed a run yet."
                }
                headingLevel="h3"
                action={
                  isSelf ? (
                    <button
                      type="button"
                      onClick={() => startRun.mutate({})}
                      disabled={startRun.isPending}
                      className="btn-primary btn-sm"
                    >
                      Start a run
                    </button>
                  ) : null
                }
              />
            )}
          </section>

          <aside className="space-y-4">
            {modeProgress?.length ? (
              <div className="rounded-[4px] border border-line bg-ink-850 p-5 shadow-soft">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-mute">
                    Mode mastery
                  </h3>
                  <Target className="h-4 w-4 text-brand" aria-hidden="true" />
                </div>
                <div className="mt-4 space-y-4">
                  {modeProgress.map((entry) => (
                    <div key={entry.mode_slug}>
                      <div className="flex items-center justify-between gap-3">
                        <p className="truncate text-sm font-bold text-chalk">{entry.mode_title}</p>
                        <p className="text-xs text-mute">
                          <span className="font-mono tabular-nums">{entry.games_played}</span> runs
                        </p>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-xs text-mute">
                        <span>
                          <span className="font-mono tabular-nums text-chalk">{entry.accuracy}%</span>{" "}
                          accuracy ·{" "}
                          <span className="font-mono tabular-nums text-chalk">{entry.best_streak}</span>{" "}
                          streak
                        </span>
                        <span className="font-mono text-sm font-bold tabular-nums text-chalk">
                          {formatNumber(entry.best_score)}{" "}
                          <span className="font-sans text-xs font-normal text-mute">pts</span>
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 rounded-[2px] bg-line">
                        <div
                          className="h-full rounded-[2px] bg-brand"
                          style={{ width: `${Math.max(4, entry.accuracy)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {isSelf ? (
              <div className="rounded-[4px] border border-line bg-ink-850 p-5">
                <p className="text-sm font-bold text-chalk">Keep climbing</p>
                <p className="mt-1.5 text-xs leading-relaxed text-mute">
                  Completed runs feed XP, achievements, and weekly rankings. Streaks reset on any
                  miss.
                </p>
                <button
                  type="button"
                  onClick={() => startRun.mutate({})}
                  disabled={startRun.isPending}
                  className="btn-primary btn-sm mt-4 w-full"
                >
                  <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" /> Start next run
                </button>
              </div>
            ) : (
              <div className="rounded-[4px] border border-line bg-ink-850 p-5">
                <p className="text-sm font-bold text-chalk">Think you read better?</p>
                <p className="mt-1.5 text-xs leading-relaxed text-mute">
                  Post a higher run than {profile.display_name || profile.username} on the weekly
                  leaderboard.
                </p>
                <button
                  type="button"
                  onClick={() => startRun.mutate({})}
                  disabled={startRun.isPending}
                  className="btn-outline btn-sm mt-4 w-full"
                >
                  Take a run
                </button>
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
