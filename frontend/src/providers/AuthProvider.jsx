import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, claimGuestSessions } from "../lib/api";
import { useToast } from "./ToastProvider";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const { push } = useToast();
  const [token, setToken] = useState(() => localStorage.getItem("cc_token"));

  const meQuery = useQuery({
    queryKey: ["me", token],
    queryFn: () => api("/api/auth/me/"),
    enabled: Boolean(token),
    retry: false,
  });

  useEffect(() => {
    if (meQuery.error?.status === 401) {
      localStorage.removeItem("cc_token");
      setToken(null);
      queryClient.removeQueries({ queryKey: ["me"] });
    }
  }, [meQuery.error, queryClient]);

  const acceptAuth = useCallback(
    async (payload) => {
      localStorage.setItem("cc_token", payload.token);
      setToken(payload.token);
      queryClient.setQueryData(["me", payload.token], payload.user);

      // Automatically claim any guest runs played on this browser before login/signup
      const claim = await claimGuestSessions(payload.token);
      if (claim.claimedCount > 0) {
        push({
          title: "Previous run saved to your account",
          description: "Your score and stats are now on your profile and today's leaderboard.",
          tone: "success",
          duration: 6000,
        });
        try {
          const freshUser = await api("/api/auth/me/", {
            headers: { Authorization: `Token ${payload.token}` },
          });
          queryClient.setQueryData(["me", payload.token], freshUser);
        } catch {
          /* keep initial user payload */
        }
      } else if (claim.alreadyPlayedToday) {
        push({
          title: "You already played today's daily",
          description: "Keeping your original official score — come back tomorrow for new clips.",
          tone: "default",
          duration: 6000,
        });
      }

      queryClient.invalidateQueries({ queryKey: ["daily"] });
      queryClient.invalidateQueries({ queryKey: ["leaderboard"] });
      queryClient.invalidateQueries({ queryKey: ["profile"] });
      return payload.user;
    },
    [queryClient, push],
  );

  const login = useCallback(
    async (credentials) => {
      const payload = await api("/api/auth/login/", {
        method: "POST",
        body: credentials,
      });
      return acceptAuth(payload);
    },
    [acceptAuth],
  );

  const register = useCallback(
    async (data) => {
      const payload = await api("/api/auth/register/", {
        method: "POST",
        body: data,
      });
      return acceptAuth(payload);
    },
    [acceptAuth],
  );

  const logout = useCallback(async () => {
    try {
      await api("/api/auth/logout/", { method: "POST" });
    } catch {
      // Clearing the local token is the source of truth for this client.
    }
    localStorage.removeItem("cc_token");
    setToken(null);
    queryClient.removeQueries({ queryKey: ["me"] });
    queryClient.invalidateQueries({ queryKey: ["leaderboard"] });
  }, [queryClient]);

  const refreshUser = useCallback(async () => {
    if (!token) return null;
    const user = await api("/api/auth/me/");
    queryClient.setQueryData(["me", token], user);
    return user;
  }, [token, queryClient]);

  const value = useMemo(
    () => ({
      user: meQuery.data || null,
      token,
      isAuthenticated: Boolean(token && meQuery.data),
      isStaff: Boolean(meQuery.data?.is_staff),
      loading: Boolean(token) && meQuery.isLoading,
      login,
      register,
      logout,
      refreshUser,
    }),
    [meQuery.data, meQuery.isLoading, token, login, register, logout, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
