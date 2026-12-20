import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Crosshair, Eye, EyeOff, Lock, Mail, Trophy, User, Zap } from "lucide-react";
import { useAuth } from "../providers/AuthProvider";
import { useToast } from "../providers/ToastProvider";
import { useStartRun } from "../lib/useStartRun";
import { Spinner } from "../components/States";
import { usePageTitle } from "../lib/usePageTitle";

function AuthAside({ mode }) {
  return (
    <div className="hidden border-l border-line bg-ink-950/60 lg:block">
      <div className="flex h-full flex-col justify-between p-10">
        <div>
          <p className="max-w-md font-display text-5xl uppercase leading-[0.94] text-chalk">
            Some people watch. <span className="text-brand">Others call it.</span>
          </p>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-mute">
            {mode === "register"
              ? "Create an account to keep your XP, unlock achievements, and put your name on the leaderboard."
              : "Sign in to continue your climb, protect your streak, and track your accuracy across VCT rounds."}
          </p>
        </div>
        <div className="space-y-3">
          {[
            [Crosshair, "5 rounds per run", "Real VCT 1v2–1v5 clutch and choke scenarios."],
            [Zap, "Instant reveals", "Lock your call before the decisive duel plays out."],
            [Trophy, "Live leaderboards", "Compete across daily, weekly, and all-time rankings."],
          ].map(([Icon, title, body]) => (
            <div
              key={title}
              className="flex items-start gap-3 rounded-[4px] border border-line bg-ink-900/70 p-3.5"
            >
              <Icon className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.06em] text-chalk">{title}</p>
                <p className="mt-0.5 text-xs text-mute">{body}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function LoginPage() {
  usePageTitle("Sign In");
  const { login, isAuthenticated } = useAuth();
  const { push } = useToast();
  const startRun = useStartRun();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const from = location.state?.from || "/";

  if (isAuthenticated) return <Navigate to={from} replace />;

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const user = await login({ username, password });
      push({
        title: `Welcome back, ${user.profile?.display_name || user.username}`,
        tone: "success",
      });
      navigate(from, { replace: true });
    } catch (err) {
      setError(err.message || "Could not sign in.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="site-container py-10 sm:py-16">
      <div className="mx-auto grid max-w-5xl overflow-hidden rounded-[4px] border border-line bg-ink-850 shadow-card lg:grid-cols-[1fr_1fr]">
        <div className="p-6 sm:p-10">
          <h1 className="display text-4xl text-chalk sm:text-5xl">Sign in</h1>
          <p className="mt-2 text-sm text-mute">Your streak is waiting. Try not to choke it.</p>

          <form onSubmit={submit} className="mt-7 space-y-4">
            {error ? (
              <div
                role="alert"
                className="rounded-[3px] border border-brand/45 bg-brand/10 px-3.5 py-2.5 text-xs text-chalk"
              >
                {error}
              </div>
            ) : null}
            <div>
              <label className="label" htmlFor="login-username">
                Username
              </label>
              <div className="relative">
                <User
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mute"
                  aria-hidden="true"
                />
                <input
                  id="login-username"
                  className="input pl-10"
                  autoComplete="username"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  required
                />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="login-password">
                Password
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mute"
                  aria-hidden="true"
                />
                <input
                  id="login-password"
                  className="input pl-10 pr-12"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-[3px] text-mute hover:text-chalk focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
            <button type="submit" className="btn-primary w-full" disabled={loading}>
              {loading ? <Spinner className="h-4 w-4" /> : <Lock className="h-4 w-4" aria-hidden="true" />}
              {loading ? "Signing in" : "Sign in"}
            </button>
          </form>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
            <p className="text-xs text-mute">
              New here?{" "}
              <Link
                to="/register"
                state={{ from }}
                className="font-semibold text-chalk underline decoration-line underline-offset-4 hover:decoration-brand"
              >
                Create an account
              </Link>
            </p>
            <button
              type="button"
              onClick={() => startRun.mutate({})}
              disabled={startRun.isPending}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-brand hover:text-brand-bright"
            >
              Play as guest <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
        <AuthAside mode="login" />
      </div>
    </div>
  );
}

export function RegisterPage() {
  usePageTitle("Create Account");
  const { register, isAuthenticated } = useAuth();
  const { push } = useToast();
  const startRun = useStartRun();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from || "/";
  const [form, setForm] = useState({
    username: "",
    email: "",
    display_name: "",
    password: "",
    password_confirm: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [loading, setLoading] = useState(false);

  if (isAuthenticated) return <Navigate to={from} replace />;

  const update = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
    setFieldErrors((current) => (current[field] ? { ...current, [field]: "" } : current));
  };

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    const localErrors = {};
    const trimmedUser = form.username.trim();
    if (trimmedUser.length < 3) {
      localErrors.username = "Username must be at least 3 characters.";
    } else if (trimmedUser.length > 30) {
      localErrors.username = "Username must be 30 characters or fewer.";
    } else if (/\s/.test(trimmedUser)) {
      localErrors.username = "Username cannot contain spaces.";
    }
    const trimmedEmail = form.email.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      localErrors.email = "Enter a valid email address.";
    }
    if (form.password.length < 8) {
      localErrors.password = "Use at least 8 characters.";
    }
    if (form.password !== form.password_confirm) {
      localErrors.password_confirm = "Passwords do not match.";
    }
    if (Object.keys(localErrors).length) {
      setFieldErrors(localErrors);
      setError("Fix the highlighted fields before continuing.");
      return;
    }

    setFieldErrors({});
    setLoading(true);
    try {
      await register(form);
      push({ title: "Account created", description: "Your stats are now permanent.", tone: "success" });
      navigate(from, { replace: true });
    } catch (err) {
      if (err?.data && typeof err.data === "object") {
        const mapped = {};
        for (const [key, val] of Object.entries(err.data)) {
          mapped[key] = Array.isArray(val) ? val[0] : String(val);
        }
        setFieldErrors(mapped);
      }
      setError(err.message || "Could not create account.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="site-container py-10 sm:py-16">
      <div className="mx-auto grid max-w-5xl overflow-hidden rounded-[4px] border border-line bg-ink-850 shadow-card lg:grid-cols-[1fr_1fr]">
        <div className="p-6 sm:p-10">
          <h1 className="display text-4xl text-chalk sm:text-5xl">Create account</h1>
          <p className="mt-2 text-sm text-mute">
            Save permanent XP, achievements, and your spot on the leaderboard.
          </p>

          <form onSubmit={submit} className="mt-7 space-y-3.5" noValidate>
            {error ? (
              <div
                role="alert"
                className="rounded-[3px] border border-brand/45 bg-brand/10 px-3.5 py-2.5 text-xs text-chalk"
              >
                {error}
              </div>
            ) : null}
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="register-username">
                  Username
                </label>
                <input
                  id="register-username"
                  className="input"
                  autoComplete="username"
                  value={form.username}
                  onChange={update("username")}
                  aria-invalid={Boolean(fieldErrors.username)}
                  aria-describedby={fieldErrors.username ? "register-username-error" : undefined}
                  minLength={3}
                  maxLength={30}
                  required
                />
                {fieldErrors.username ? (
                  <p id="register-username-error" role="alert" className="mt-1 text-xs text-brand">
                    {fieldErrors.username}
                  </p>
                ) : null}
              </div>
              <div>
                <label className="label" htmlFor="register-display">
                  Display name
                </label>
                <input
                  id="register-display"
                  className="input"
                  value={form.display_name}
                  onChange={update("display_name")}
                  maxLength={40}
                  placeholder="Optional"
                />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="register-email">
                Email
              </label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mute"
                  aria-hidden="true"
                />
                <input
                  id="register-email"
                  type="email"
                  className="input pl-10"
                  autoComplete="email"
                  value={form.email}
                  onChange={update("email")}
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? "register-email-error" : undefined}
                  placeholder="Optional, never shown publicly"
                />
              </div>
              {fieldErrors.email ? (
                <p id="register-email-error" role="alert" className="mt-1 text-xs text-brand">
                  {fieldErrors.email}
                </p>
              ) : null}
            </div>
            <div>
              <label className="label" htmlFor="register-password">
                Password
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mute"
                  aria-hidden="true"
                />
                <input
                  id="register-password"
                  className="input pl-10 pr-12"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={form.password}
                  onChange={update("password")}
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? "register-password-error" : undefined}
                  placeholder="At least 8 characters"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-[3px] text-mute hover:text-chalk focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {fieldErrors.password ? (
                <p id="register-password-error" role="alert" className="mt-1 text-xs text-brand">
                  {fieldErrors.password}
                </p>
              ) : null}
            </div>
            <div>
              <label className="label" htmlFor="register-confirm">
                Confirm password
              </label>
              <input
                id="register-confirm"
                className="input"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                value={form.password_confirm}
                onChange={update("password_confirm")}
                aria-invalid={Boolean(fieldErrors.password_confirm)}
                aria-describedby={
                  fieldErrors.password_confirm ? "register-confirm-error" : undefined
                }
                required
              />
              {fieldErrors.password_confirm ? (
                <p id="register-confirm-error" role="alert" className="mt-1 text-xs text-brand">
                  {fieldErrors.password_confirm}
                </p>
              ) : null}
            </div>
            <button type="submit" className="btn-primary w-full" disabled={loading}>
              {loading ? <Spinner className="h-4 w-4" /> : <ArrowRight className="h-4 w-4" aria-hidden="true" />}
              {loading ? "Creating account" : "Create account"}
            </button>
          </form>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
            <p className="text-xs text-mute">
              Already registered?{" "}
              <Link
                to="/login"
                state={{ from }}
                className="font-semibold text-chalk underline decoration-line underline-offset-4 hover:decoration-brand"
              >
                Sign in
              </Link>
            </p>
            <button
              type="button"
              onClick={() => startRun.mutate({})}
              disabled={startRun.isPending}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-brand hover:text-brand-bright"
            >
              Play as guest <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
        <AuthAside mode="register" />
      </div>
    </div>
  );
}
