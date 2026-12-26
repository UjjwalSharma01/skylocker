import { lazy, Suspense, useEffect, useState, type FormEvent } from "react";
import {
  fetchCurrentUser,
  logIn,
  logOut,
  signUpWithInvite,
  type UserProfile,
} from "./api.ts";
import Drive from "./Drive.tsx";
import Admin from "./Admin.tsx";
import SharePage from "./SharePage.tsx";
import PersonalLogin from "./PersonalLogin.tsx";
import PersonalDrive from "./PersonalDrive.tsx";

const Landing = lazy(() => import("./Landing.tsx"));

type AuthTab = "login" | "signup";
type Mode = "landing" | "cloud" | "personal-login" | "personal-drive";

export default function App() {
  const shareMatch = /^\/s\/([A-Za-z0-9_-]{32,})$/.exec(window.location.pathname);
  if (shareMatch) {
    return <SharePage token={shareMatch[1]} />;
  }

  return <MainApp />;
}

function MainApp() {
  const [mode, setMode] = useState<Mode>("landing");
  const [user, setUser] = useState<UserProfile | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [resumingPersonal, setResumingPersonal] = useState(false);
  const [tab, setTab] = useState<AuthTab>("login");
  const [showAdmin, setShowAdmin] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchCurrentUser()
      .then((found) => {
        if (active) setUser(found);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Auto-resume a previously saved browser-only Telegram session when clicking Option 2.
  async function openPersonalMode() {
    setError(null);
    setResumingPersonal(true);
    try {
      const clientMod = await import("./telegram/client.ts");
      if (clientMod.hasStoredBrowserSession()) {
        const authMod = await import("./telegram/auth.ts");
        const creds = authMod.getSavedUserApiCreds() ?? authMod.getBundledApiCreds();
        if (creds) {
          await authMod.resumeBrowserSession(creds);
          setMode("personal-drive");
          return;
        }
      }
      setMode("personal-login");
    } catch {
      setMode("personal-login");
    } finally {
      setResumingPersonal(false);
    }
  }

  function switchTab(next: AuthTab) {
    setTab(next);
    setError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const signedInUser =
        tab === "login"
          ? await logIn({ email, password })
          : await signUpWithInvite({ email, password, inviteCode });

      setUser(signedInUser);
      setPassword("");
      setInviteCode("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    setError(null);
    setSubmitting(true);
    try {
      await logOut();
      setUser(null);
      setTab("login");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not log out.");
    } finally {
      setSubmitting(false);
    }
  }

  if (mode === "personal-drive") {
    return <PersonalDrive onLoggedOut={() => setMode("cloud")} />;
  }

  if (mode === "personal-login") {
    return (
      <PersonalLogin
        onBack={() => setMode("cloud")}
        onSignedIn={() => setMode("personal-drive")}
      />
    );
  }

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[#0B0B0B] text-[#9A9A9A] flex items-center justify-center px-5">
        <p className="text-sm">Opening your locker</p>
      </div>
    );
  }

  if (user) {
    if (showAdmin && user.role === "owner") {
      return (
        <Admin
          onBack={() => setShowAdmin(false)}
          onLogout={handleLogout}
          loggingOut={submitting}
        />
      );
    }
    return (
      <Drive
        user={user}
        onLogout={handleLogout}
        onOpenAdmin={user.role === "owner" ? () => setShowAdmin(true) : undefined}
        loggingOut={submitting}
      />
    );
  }

  if (mode === "landing") {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#0B0B0B] text-[#9A9A9A] flex items-center justify-center px-5">
            <p className="text-sm">Opening your locker</p>
          </div>
        }
      >
        <Landing onOpenLogin={() => setMode("cloud")} />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col justify-center items-center px-5 py-12">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950">
            SkyLocker
          </h1>
          <p className="text-sm text-slate-600">
            Choose how you want to store your files
          </p>
        </div>

        {/* Option 1: SkyLocker Cloud (v1 server + AES-256-GCM channels) */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 shadow-xs">
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-slate-950">
              Option 1: SkyLocker Cloud
            </h2>
            <p className="text-xs text-slate-500">
              Invite-only account · no Telegram needed · AES-256-GCM encrypted · share links &amp; Trash
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Account access"
            className="grid grid-cols-2 rounded-lg bg-slate-100 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "login"}
              onClick={() => switchTab("login")}
              className={`rounded-md py-2 text-sm font-medium transition-colors cursor-pointer ${
                tab === "login"
                  ? "bg-white text-slate-950 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Log in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "signup"}
              onClick={() => switchTab("signup")}
              className={`rounded-md py-2 text-sm font-medium transition-colors cursor-pointer ${
                tab === "signup"
                  ? "bg-white text-slate-950 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="email" className="block text-sm font-medium text-slate-800">
                Email
              </label>
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="password" className="block text-sm font-medium text-slate-800">
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                required
                minLength={tab === "signup" ? 10 : 1}
                autoComplete={tab === "signup" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={tab === "signup" ? "At least 10 characters" : "Your password"}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
            </div>

            {tab === "signup" ? (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="inviteCode" className="block text-sm font-medium text-slate-800">
                    Invite code
                  </label>
                  <input
                    id="inviteCode"
                    name="inviteCode"
                    type="text"
                    required
                    autoComplete="off"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    placeholder="Paste your one-time invite code"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                  />
                </div>

                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 leading-relaxed">
                  <strong>Privacy notice:</strong> Files you upload are stored in the
                  site owner&rsquo;s private Telegram channel. The owner can access
                  uploaded files.
                </div>
              </>
            ) : null}

            {error ? (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
              >
                {error}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {submitting
                ? "Please wait..."
                : tab === "login"
                  ? "Log in"
                  : "Create account"}
            </button>
          </form>
        </div>

        {/* Option 2: Your Own Telegram (browser-only, zero server) */}
        <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-5 space-y-3">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-sky-950">
              Option 2: Your Own Telegram (Saved Messages)
            </h2>
            <p className="text-xs text-sky-900 leading-relaxed">
              Prefer not to store anything with us? Connect your own Telegram
              account directly in this browser. Files go straight to your{" "}
              <strong>Saved Messages</strong> tagged{" "}
              <code className="font-mono">#skylocker</code> — zero data touches
              our server.
            </p>
          </div>
          <button
            type="button"
            disabled={resumingPersonal}
            onClick={() => void openPersonalMode()}
            className="w-full rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {resumingPersonal ? "Checking saved session..." : "Use my own Telegram"}
          </button>
        </div>

        <p className="text-center text-xs text-slate-500">
          SkyLocker uses the Telegram API and is not affiliated with Telegram.
        </p>
      </div>
    </div>
  );
}
