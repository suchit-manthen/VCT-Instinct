const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
const GUEST_TTL_MS = 24 * 60 * 60 * 1000;
const AUTH_IDLE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const AUTH_TOKEN_KEY = "cc_token";
const AUTH_EXP_KEY = "cc_token_exp";
const ACTIVE_SESSION_KEY = "cc_active_session";

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

export function clearAuthToken() {
  try {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(AUTH_EXP_KEY);
  } catch {
    /* storage unavailable */
  }
}

export function saveAuthToken(token) {
  if (!token) return;
  try {
    localStorage.setItem(AUTH_TOKEN_KEY, token);
    localStorage.setItem(AUTH_EXP_KEY, String(Date.now() + AUTH_IDLE_TTL_MS));
  } catch {
    /* storage unavailable */
  }
}

export function getAuthToken() {
  try {
    const token = localStorage.getItem(AUTH_TOKEN_KEY);
    if (!token) return null;
    const rawExp = localStorage.getItem(AUTH_EXP_KEY);
    const now = Date.now();
    if (rawExp) {
      const exp = Number(rawExp);
      if (Number.isFinite(exp) && now > exp) {
        clearAuthToken();
        return null;
      }
    }
    // Sliding 7-day idle expiry: visiting within a week refreshes the window.
    localStorage.setItem(AUTH_EXP_KEY, String(now + AUTH_IDLE_TTL_MS));
    return token;
  } catch {
    return null;
  }
}

function authHeaders() {
  const token = getAuthToken();
  return token ? { Authorization: `Token ${token}` } : {};
}

function errorMessage(payload) {
  if (!payload) return "That request could not be completed.";
  if (typeof payload === "string") return payload;
  if (payload.detail) return String(payload.detail);
  if (Array.isArray(payload)) {
    const parts = payload.map((item) =>
      typeof item === "string" ? item : JSON.stringify(item),
    );
    if (parts.length) return parts.join(" ");
  }
  if (typeof payload === "object") {
    const parts = [];
    for (const [field, value] of Object.entries(payload)) {
      const messages = Array.isArray(value) ? value : [value];
      for (const message of messages) {
        if (message === null || message === undefined || message === "") continue;
        const text = typeof message === "string" ? message : JSON.stringify(message);
        parts.push(
          field === "non_field_errors" || field === "detail"
            ? text
            : `${field.replace(/_/g, " ")}: ${text}`,
        );
      }
    }
    if (parts.length) return parts.join(" ");
  }
  return "That request could not be completed.";
}

export async function api(path, options = {}) {
  const {
    method = "GET",
    body,
    guestToken,
    headers = {},
    signal,
    form = false,
  } = options;

  const requestHeaders = {
    Accept: "application/json",
    ...authHeaders(),
    ...headers,
  };
  if (guestToken) requestHeaders["X-Guest-Token"] = guestToken;
  if (!form && body !== undefined) requestHeaders["Content-Type"] = "application/json";

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers: requestHeaders,
      body: form ? body : body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new ApiError(
      "Can't reach VCT Instinct right now. Check your connection and try again.",
      0,
      null,
    );
  }

  if (response.status === 204) return null;

  let payload = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    payload = await response.json().catch(() => null);
  }

  if (!response.ok) {
    throw new ApiError(errorMessage(payload), response.status, payload);
  }
  return payload;
}

export function guestTokenKey(sessionId) {
  return `cc_guest_${sessionId}`;
}

export function saveGuestToken(sessionId, token) {
  if (!token || !sessionId) return;
  try {
    const record = JSON.stringify({ token, exp: Date.now() + GUEST_TTL_MS });
    localStorage.setItem(guestTokenKey(sessionId), record);
  } catch {
    sessionStorage.setItem(guestTokenKey(sessionId), token);
  }
}

export function getGuestToken(sessionId) {
  if (!sessionId) return null;
  const key = guestTokenKey(sessionId);
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.token && (!parsed.exp || parsed.exp > Date.now())) {
        return parsed.token;
      }
      localStorage.removeItem(key);
    }
  } catch {
    const legacy = localStorage.getItem(key);
    if (legacy) return legacy;
  }
  return sessionStorage.getItem(key);
}

export function setActiveSession(sessionId) {
  if (!sessionId) return;
  try {
    localStorage.setItem(
      ACTIVE_SESSION_KEY,
      JSON.stringify({ id: sessionId, exp: Date.now() + GUEST_TTL_MS }),
    );
  } catch {
    /* storage unavailable */
  }
}

export function getActiveSession() {
  try {
    const raw = localStorage.getItem(ACTIVE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.id && (!parsed.exp || parsed.exp > Date.now())) {
      return parsed.id;
    }
    localStorage.removeItem(ACTIVE_SESSION_KEY);
  } catch {
    /* noop */
  }
  return null;
}

export function clearActiveSession(sessionId) {
  try {
    const current = getActiveSession();
    if (!sessionId || current === sessionId) {
      localStorage.removeItem(ACTIVE_SESSION_KEY);
    }
  } catch {
    /* noop */
  }
}

export function utcTodayKey() {
  return new Date().toISOString().slice(0, 10);
}

export function guestDailyKey(day = utcTodayKey()) {
  return `cc_daily_guest_${day}`;
}

export function saveGuestDaily(sessionId, completed = false) {
  if (!sessionId) return;
  try {
    localStorage.setItem(
      guestDailyKey(),
      JSON.stringify({ id: sessionId, completed: Boolean(completed), exp: Date.now() + GUEST_TTL_MS }),
    );
  } catch {
    /* storage unavailable */
  }
}

export function getGuestDaily() {
  try {
    const raw = localStorage.getItem(guestDailyKey());
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.id && (!parsed.exp || parsed.exp > Date.now())) {
      return parsed;
    }
    localStorage.removeItem(guestDailyKey());
  } catch {
    /* noop */
  }
  return null;
}

export function clearGuestDaily() {
  try {
    localStorage.removeItem(guestDailyKey());
  } catch {
    /* noop */
  }
}

export function removeGuestToken(sessionId) {
  if (!sessionId) return;
  const key = guestTokenKey(sessionId);
  try {
    localStorage.removeItem(key);
  } catch {
    /* noop */
  }
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* noop */
  }
}

export function listGuestTokens() {
  const found = [];
  const seen = new Set();
  const prefix = "cc_guest_";
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(prefix)) continue;
      const sessionId = key.slice(prefix.length);
      const token = getGuestToken(sessionId);
      if (token && !seen.has(sessionId)) {
        seen.add(sessionId);
        found.push({ sessionId, token });
      }
    }
  } catch {
    /* noop */
  }
  return found;
}

export async function claimGuestSessions(authToken) {
  const tokens = listGuestTokens();
  if (!tokens.length || !authToken) {
    return { claimedCount: 0, alreadyPlayedToday: false, sessionId: null };
  }
  let claimedCount = 0;
  let alreadyPlayedToday = false;
  let lastSessionId = null;

  for (const { sessionId, token } of tokens) {
    try {
      const res = await api(`/api/sessions/${sessionId}/claim/`, {
        method: "POST",
        headers: { Authorization: `Token ${authToken}` },
        guestToken: token,
        body: {},
      });
      if (res?.claimed) {
        claimedCount += 1;
        lastSessionId = res.session_id || sessionId;
        removeGuestToken(sessionId);
        clearActiveSession(sessionId);
        clearGuestDaily();
      } else if (res?.reason === "already_played_today") {
        alreadyPlayedToday = true;
        removeGuestToken(sessionId);
        clearActiveSession(sessionId);
        clearGuestDaily();
      } else if (res?.reason === "already_claimed" || res?.reason === "not_found") {
        removeGuestToken(sessionId);
      }
    } catch {
      /* Leave token intact on transient network failure */
    }
  }
  return { claimedCount, alreadyPlayedToday, sessionId: lastSessionId };
}

export function sessionRequest(sessionId, options = {}) {
  return api(`/api/sessions/${sessionId}/`, {
    guestToken: getGuestToken(sessionId),
    ...options,
  });
}

export { API_BASE };
