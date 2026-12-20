import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  api,
  ApiError,
  getGuestDaily,
  getGuestToken,
  saveGuestDaily,
  saveGuestToken,
  setActiveSession,
} from "./api";
import { useToast } from "../providers/ToastProvider";

export function useStartDaily(defaultSlug = "clutch-or-choke") {
  const navigate = useNavigate();
  const { push } = useToast();

  return useMutation({
    mutationFn: async (opts = {}) => {
      const slug = typeof opts === "string" ? opts : opts.slug || defaultSlug;
      const isGuest = !localStorage.getItem("cc_token");
      if (isGuest) {
        const saved = getGuestDaily();
        if (saved?.id && getGuestToken(saved.id)) {
          return {
            id: saved.id,
            status: saved.completed ? "completed" : "in_progress",
            session_type: "daily",
            existing: true,
          };
        }
      }
      return api("/api/daily/start/", {
        method: "POST",
        body: { game_mode: slug },
      });
    },
    onSuccess: (session) => {
      if (session.guest_token) {
        saveGuestToken(session.id, session.guest_token);
        saveGuestDaily(session.id, session.status === "completed");
      }
      if (session.status === "completed") {
        navigate(`/results/${session.id}`);
        return;
      }
      setActiveSession(session.id);
      navigate(`/session/${session.id}`);
    },
    onError: (error) => {
      push({
        title: "Could not start today's run",
        description:
          error instanceof ApiError ? error.message : "Please try again in a moment.",
        tone: "error",
      });
    },
  });
}

export function useStartRun(defaultSlug = "clutch-or-choke") {
  const navigate = useNavigate();
  const { push } = useToast();
  const startDaily = useStartDaily(defaultSlug);

  return useMutation({
    mutationFn: (opts = {}) => {
      const challenge = typeof opts === "object" ? opts.challenge : undefined;
      if (challenge) {
        const slug = typeof opts === "string" ? opts : opts.slug || defaultSlug;
        return api("/api/sessions/start/", {
          method: "POST",
          body: { game_mode: slug, challenge },
        });
      }
      return startDaily.mutateAsync(opts);
    },
    onSuccess: (session, opts) => {
      const challenge = typeof opts === "object" ? opts?.challenge : undefined;
      if (!challenge) return;
      if (session.guest_token) saveGuestToken(session.id, session.guest_token);
      setActiveSession(session.id);
      navigate(`/session/${session.id}`);
    },
    onError: (error, opts) => {
      const challenge = typeof opts === "object" ? opts?.challenge : undefined;
      if (!challenge) return;
      push({
        title: "Could not start run",
        description:
          error instanceof ApiError ? error.message : "Please try again in a moment.",
        tone: "error",
      });
    },
  });
}
