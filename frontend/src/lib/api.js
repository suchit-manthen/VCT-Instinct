const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
const GUEST_TTL_MS = 24 * 60 * 60 * 1000;
const ACTIVE_SESSION_KEY = "cc_active_session";

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

function authHeaders() {
  const token = localStorage.getItem("cc_token");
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

export function sessionRequest(sessionId, options = {}) {
  return api(`/api/sessions/${sessionId}/`, {
    guestToken: getGuestToken(sessionId),
    ...options,
  });
}

export { API_BASE };
