import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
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
    (payload) => {
      localStorage.setItem("cc_token", payload.token);
      setToken(payload.token);
      queryClient.setQueryData(["me", payload.token], payload.user);
      queryClient.invalidateQueries({ queryKey: ["leaderboard"] });
      return payload.user;
    },
    [queryClient],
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
