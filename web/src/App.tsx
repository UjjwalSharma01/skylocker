import { lazy, Suspense, useEffect, useState } from "react";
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
import Login from "./Login.tsx";
import PersonalDrive from "./PersonalDrive.tsx";
import LegalPage, { type LegalDoc } from "./LegalPage.tsx";
import { LockerOpening } from "./ui/LockerOpening.tsx";
import { LoadingDots } from "./ui/LoadingDots.tsx";
import { CLOUD_ENABLED } from "./config.ts";

const Landing = lazy(() => import("./Landing.tsx"));

type Mode = "landing" | "login" | "personal-drive";

export default function App() {
  const [pathname, setPathname] = useState(() => window.location.pathname);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  function navigate(nextPath: "/" | "/privacy" | "/terms") {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, "", nextPath);
      setPathname(nextPath);
      window.scrollTo(0, 0);
    }
  }

  const shareMatch = /^\/s\/([A-Za-z0-9_-]{32,})$/.exec(pathname);
  if (shareMatch) {
    return <SharePage token={shareMatch[1]} />;
  }

  if (pathname === "/privacy" || pathname === "/terms") {
    const doc: LegalDoc = pathname === "/privacy" ? "privacy" : "terms";
    return <LegalPage doc={doc} onNavigate={navigate} />;
  }

  return <MainApp onNavigate={navigate} />;
}

function MainApp({ onNavigate }: { onNavigate: (path: "/" | "/privacy" | "/terms") => void }) {
  const [mode, setMode] = useState<Mode>("landing");
  const [user, setUser] = useState<UserProfile | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [showAdmin, setShowAdmin] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [showOpening, setShowOpening] = useState(false);

  // On startup: check Cloud session first; if none, auto-resume saved Telegram session
  // directly into Drive without asking for phone number again.
  useEffect(() => {
    let active = true;

    async function checkSessions() {
      let foundUser: UserProfile | null = null;
      if (CLOUD_ENABLED) {
        try {
          foundUser = await fetchCurrentUser();
        } catch {
          foundUser = null;
        }
      }

      if (!active) return;
      if (foundUser) {
        setUser(foundUser);
        setCheckingSession(false);
        return;
      }

      // Check for a saved browser-only Telegram session.
      try {
        const clientMod = await import("./telegram/client.ts");
        clientMod.clearLegacyBrowserCreds();
        if (clientMod.hasStoredBrowserSession()) {
          const authMod = await import("./telegram/auth.ts");
          const creds = authMod.getBundledApiCreds();
          if (creds) {
            await authMod.resumeBrowserSession(creds);
            if (!active) return;
            setMode("personal-drive");
            setCheckingSession(false);
            return;
          }
          // Keys missing — clear stale session and fall back to home.
          clientMod.clearBrowserSessionStorage();
        }
      } catch {
        // Session expired / revoked / unreachable — return cleanly to home.
        try {
          const clientMod = await import("./telegram/client.ts");
          clientMod.clearBrowserSessionStorage();
        } catch {
          // ignore
        }
        if (active) setMode("landing");
      }

      if (active) setCheckingSession(false);
    }

    void checkSessions();
    return () => {
      active = false;
    };
  }, []);

  // Auto-resume a previously saved browser-only Telegram session when opening Login or switching tabs.
  async function tryResumePersonalSession(): Promise<boolean> {
    try {
      const clientMod = await import("./telegram/client.ts");
      clientMod.clearLegacyBrowserCreds();
      if (clientMod.hasStoredBrowserSession()) {
        const authMod = await import("./telegram/auth.ts");
        const creds = authMod.getBundledApiCreds();
        if (creds) {
          await authMod.resumeBrowserSession(creds);
          setMode("personal-drive");
          return true;
        }
      }
      return false;
    } catch {
      try {
        const clientMod = await import("./telegram/client.ts");
        clientMod.clearBrowserSessionStorage();
      } catch {
        // ignore
      }
      return false;
    }
  }

  async function handleOpenFromLanding() {
    const resumed = await tryResumePersonalSession();
    if (!resumed) setMode("login");
  }

  async function handleCloudLogin(email: string, password: string) {
    const signedInUser = await logIn({ email, password });
    setShowOpening(true);
    setUser(signedInUser);
  }

  async function handleCloudSignup(email: string, password: string, inviteCode: string) {
    const signedInUser = await signUpWithInvite({ email, password, inviteCode });
    setShowOpening(true);
    setUser(signedInUser);
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      if (CLOUD_ENABLED) {
        await logOut();
      }
    } finally {
      setUser(null);
      setShowAdmin(false);
      setMode("landing");
      setLoggingOut(false);
    }
  }

  if (mode === "personal-drive") {
    return (
      <>
        <PersonalDrive onLoggedOut={() => setMode("landing")} />
        {showOpening ? <LockerOpening onDone={() => setShowOpening(false)} /> : null}
      </>
    );
  }

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[var(--color-page)] text-[var(--color-muted)] flex items-center justify-center px-5">
        <p className="text-sm inline-flex items-center gap-2">
          <span>Opening your locker</span>
          <LoadingDots label="Opening your locker" className="text-[#0A66F5]" />
        </p>
      </div>
    );
  }

  if (user) {
    if (showAdmin && user.role === "owner") {
      return (
        <Admin
          onBack={() => setShowAdmin(false)}
          onLogout={handleLogout}
          loggingOut={loggingOut}
        />
      );
    }
    return (
      <>
        <Drive
          user={user}
          onLogout={handleLogout}
          onOpenAdmin={user.role === "owner" ? () => setShowAdmin(true) : undefined}
          loggingOut={loggingOut}
        />
        {showOpening ? <LockerOpening onDone={() => setShowOpening(false)} /> : null}
      </>
    );
  }

  if (mode === "landing") {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-[var(--color-page)] text-[var(--color-muted)] flex items-center justify-center px-5">
            <p className="text-sm inline-flex items-center gap-2">
              <span>Opening your locker</span>
              <LoadingDots label="Opening your locker" className="text-[#0A66F5]" />
            </p>
          </div>
        }
      >
        <Landing
          onOpenLogin={() => void handleOpenFromLanding()}
          onOpenLegal={(doc) => onNavigate(doc === "privacy" ? "/privacy" : "/terms")}
        />
      </Suspense>
    );
  }

  return (
    <Login
      initialStorageMode="telegram"
      onBackToLanding={() => setMode("landing")}
      onCloudLogin={handleCloudLogin}
      onCloudSignup={handleCloudSignup}
      onResumeTelegram={tryResumePersonalSession}
      onTelegramSignedIn={() => {
        setShowOpening(true);
        setMode("personal-drive");
      }}
    />
  );
}
