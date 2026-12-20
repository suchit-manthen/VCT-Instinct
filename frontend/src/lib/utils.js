import clsx from "clsx";

export function cn(...inputs) {
  return clsx(inputs);
}

export function formatNumber(value) {
  if (value === null || value === undefined) return "0";
  return new Intl.NumberFormat("en-US").format(value);
}

export function formatScore(value) {
  return formatNumber(value ?? 0).padStart(4, "0");
}

export function formatDate(value, options = {}) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    ...options,
  }).format(new Date(value));
}

export function formatDateTime(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

export function timeAgo(value) {
  if (!value) return "—";
  const delta = Date.now() - new Date(value).getTime();
  const seconds = Math.floor(delta / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(value);
}

export function pluralize(count, singular, plural) {
  return count === 1 ? singular : plural || `${singular}s`;
}

export const difficultyTone = {
  easy: "text-clutch border-clutch/30 bg-clutch/5",
  medium: "text-signal border-signal/30 bg-signal/5",
  hard: "text-orange-400 border-orange-400/30 bg-orange-400/5",
  insane: "text-choke border-choke/30 bg-choke/5",
};

export const difficultyLabel = {
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
  insane: "Insane",
};

export function modeAccent(mode) {
  return mode?.accent || "#FF4655";
}

export function ratingTone(score) {
  if (score >= 900) return "text-signal";
  if (score >= 700) return "text-clutch";
  if (score >= 500) return "text-cyan-300";
  if (score >= 300) return "text-orange-300";
  return "text-mute";
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function scoringForMode(mode) {
  return {
    easy: 100,
    medium: 125,
    hard: 150,
    insane: 200,
    ...(mode?.scoring_config?.difficulty_points || {}),
  };
}
