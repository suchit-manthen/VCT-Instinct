import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Eye, EyeOff, Lock, Mail, ShieldCheck, User } from "lucide-react";
import { useAuth } from "../providers/AuthProvider";
import { useToast } from "../providers/ToastProvider";
import { Spinner } from "../components/States";
import { usePageTitle } from "../lib/usePageTitle";

function AuthAside({ mode }) {
  return (
    <div className="relative hidden overflow-hidden border-l border-line/60 bg-ink-900/50 lg:block">
      <div className="absolute inset-0 grid-bg opacity-60" />
      <div className="absolute -right-20 top-10 h-72 w-72 rounded-full bg-clutch/[0.08] blur-[100px]" />
      <div className="absolute -left-10 bottom-10 h-72 w-72 rounded-full bg-choke/[0.07] blur-[100px]" />
      <div className="relative flex h-full flex-col justify-between p-10">
        <div>
          <p className="eyebrow text-clutch">Season 01 · The read</p>
          <p className="mt-6 max-w-md font-display text-5xl uppercase leading-[0.95] text-chalk">
            Some people watch. <span className="text-outline">Others call it.</span>
          </p>
          <p className="mt-5 max-w-sm text-sm leading-relaxed text-mute">
            {mode === "register"
              ? "Create an account to keep your XP, unlock achievements, and put your name on the board."
              : "Sign in to continue your climb, protect your streak, and see where you actually rank."}
          </p>
        </div>
        <div className="space-y-3">
          {[
            ["5 clips per run", "Drawn from the VCT clutch and choke archive."],
            ["Server-scored", "No frontend score manipulation."],
            ["Official rankings", "Daily, weekly, all-time, accuracy, streak."],
          ].map(([title, body]) => (
            <div key={title} className="flex items-start gap-3 rounded-xl border border-line/60 bg-ink-950/40 p-3.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-clutch" />
              <div>
                <p className="font-mono text-[9px] font-bold uppercase tracking-[0.12em] text-chalk">{title}</p>
                <p className="mt-0.5 text-[11px] text-mute">{body}</p>
              </div>
            </div>
          ))}
        </div>
        <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-mute/50">
          Unofficial fan project · Not affiliated with Riot Games
        </p>
      </div>
    </div>
  );
}

export function LoginPage() {
  usePageTitle("Sign In");
  const { login, isAuthenticated } = useAuth();
  const { push } = useToast();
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
      push({ title: `Welcome back, ${user.profile?.display_name || user.username}`, tone: "success" });
      navigate(from, { replace: true });
    } catch (err) {
      setError(err.message || "Could not sign in.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="site-container py-10 sm:py-16">
      <div className="mx-auto grid max-w-5xl overflow-hidden rounded-2xl border border-line bg-ink-850/60 shadow-card lg:grid-cols-[1fr_1fr]">
        <div className="p-6 sm:p-10">
          <p className="eyebrow">Return to the league</p>
          <h1 className="mt-3 display text-4xl text-chalk sm:text-5xl">Sign in</h1>
          <p className="mt-2 text-sm text-mute">Your streak is waiting. Try not to choke it.</p>

          <form onSubmit={submit} className="mt-7 space-y-4">
            {error ? (
              <div className="rounded-lg border border-choke/30 bg-choke/[0.06] px-3 py-2.5 text-xs text-choke">{error}</div>
            ) : null}
            <div>
              <label className="label" htmlFor="login-username">Username</label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-mute" />
                <input
                  id="login-username"
                  className="input pl-9"
                  autoComplete="username"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  required
                />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="login-password">Password</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-mute" />
                <input
                  id="login-password"
                  className="input pl-9 pr-10"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center text-mute hover:text-chalk"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
            <button type="submit" className="btn-primary w-full" disabled={loading}>
              {loading ? <Spinner className="h-4 w-4" /> : <Lock className="h-3.5 w-3.5" />}
              {loading ? "Signing in" : "Sign in"}
            </button>
          </form>

          <div className="mt-5 flex items-center justify-between border-t border-line/60 pt-5">
            <p className="text-xs text-mute">
              New here?{" "}
              <Link to="/register" className="text-chalk underline decoration-line underline-offset-4 hover:decoration-clutch">
                Create an account
              </Link>
            </p>
            <Link to="/play/clutch-or-choke" className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-clutch">
              Play as guest <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <p className="mt-5 font-mono text-[8px] uppercase leading-relaxed tracking-[0.1em] text-mute/50">
            Unofficial fan project · Accounts save permanent progress
          </p>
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
  const navigate = useNavigate();
  const [form, setForm] = useState({
    username: "",
    email: "",
    display_name: "",
    password: "",
    password_confirm: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  if (isAuthenticated) return <Navigate to="/" replace />;

  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      await register(form);
      push({ title: "Account created", description: "Your stats are now permanent.", tone: "success" });
      navigate("/play/clutch-or-choke");
    } catch (err) {
      setError(err.message || "Could not create account.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="site-container py-10 sm:py-16">
      <div className="mx-auto grid max-w-5xl overflow-hidden rounded-2xl border border-line bg-ink-850/60 shadow-card lg:grid-cols-[1fr_1fr]">
        <div className="p-6 sm:p-10">
          <p className="eyebrow">Join the league</p>
          <h1 className="mt-3 display text-4xl text-chalk sm:text-5xl">Create account</h1>
          <p className="mt-2 text-sm text-mute">Permanent XP, achievements, and a spot on the board.</p>

          <form onSubmit={submit} className="mt-7 space-y-3.5">
            {error ? (
              <div className="rounded-lg border border-choke/30 bg-choke/[0.06] px-3 py-2.5 text-xs text-choke">{error}</div>
            ) : null}
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="register-username">Username</label>
                <input
                  id="register-username"
                  className="input"
                  autoComplete="username"
                  value={form.username}
                  onChange={update("username")}
                  minLength={3}
                  maxLength={30}
                  required
                />
              </div>
              <div>
                <label className="label" htmlFor="register-display">Display name</label>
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
              <label className="label" htmlFor="register-email">Email</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-mute" />
                <input
                  id="register-email"
                  type="email"
                  className="input pl-9"
                  autoComplete="email"
                  value={form.email}
                  onChange={update("email")}
                  placeholder="Optional, never shown publicly"
                />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="register-password">Password</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-mute" />
                <input
                  id="register-password"
                  className="input pl-9 pr-10"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={form.password}
                  onChange={update("password")}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center text-mute hover:text-chalk"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
            <div>
              <label className="label" htmlFor="register-confirm">Confirm password</label>
              <input
                id="register-confirm"
                className="input"
                type="password"
                autoComplete="new-password"
                value={form.password_confirm}
                onChange={update("password_confirm")}
                required
              />
            </div>
            <button type="submit" className="btn-primary w-full" disabled={loading}>
              {loading ? <Spinner className="h-4 w-4" /> : <ArrowRight className="h-3.5 w-3.5" />}
              {loading ? "Creating account" : "Create account"}
            </button>
          </form>

          <p className="mt-4 flex items-center gap-2 font-mono text-[8px] uppercase tracking-[0.1em] text-mute/60">
            <ShieldCheck className="h-3 w-3" /> Passwords hashed · no correct answers exposed
          </p>
          <div className="mt-5 border-t border-line/60 pt-5">
            <p className="text-xs text-mute">
              Already registered?{" "}
              <Link to="/login" className="text-chalk underline decoration-line underline-offset-4 hover:decoration-clutch">
                Sign in
              </Link>
            </p>
          </div>
        </div>
        <AuthAside mode="register" />
      </div>
    </div>
  );
}
