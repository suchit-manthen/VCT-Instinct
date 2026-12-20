import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { api, ApiError, saveGuestToken, setActiveSession } from "./api";
import { useToast } from "../providers/ToastProvider";

export function useStartRun(defaultSlug = "clutch-or-choke") {
  const navigate = useNavigate();
  const { push } = useToast();

  return useMutation({
    mutationFn: (opts = {}) => {
      const slug = typeof opts === "string" ? opts : opts.slug || defaultSlug;
      const challenge = typeof opts === "object" ? opts.challenge : undefined;
      return api("/api/sessions/start/", {
        method: "POST",
        body: {
          game_mode: slug,
          ...(challenge ? { challenge } : {}),
        },
      });
    },
    onSuccess: (session) => {
      if (session.guest_token) saveGuestToken(session.id, session.guest_token);
      setActiveSession(session.id);
      navigate(`/session/${session.id}`);
    },
    onError: (error) => {
      push({
        title: "Could not start run",
        description:
          error instanceof ApiError ? error.message : "Please try again in a moment.",
        tone: "error",
      });
    },
  });
}

export function useStartDaily(defaultSlug = "clutch-or-choke") {
  const navigate = useNavigate();
  const { push } = useToast();

  return useMutation({
    mutationFn: (opts = {}) => {
      const slug = typeof opts === "string" ? opts : opts.slug || defaultSlug;
      return api("/api/daily/start/", {
        method: "POST",
        body: { game_mode: slug },
      });
    },
    onSuccess: (session) => {
      if (session.guest_token) saveGuestToken(session.id, session.guest_token);
      if (session.status === "completed") {
        navigate(`/results/${session.id}`);
        return;
      }
      setActiveSession(session.id);
      navigate(`/session/${session.id}`);
    },
    onError: (error) => {
      push({
        title: "Could not start daily challenge",
        description:
          error instanceof ApiError ? error.message : "Please try again in a moment.",
        tone: "error",
      });
    },
  });
}
