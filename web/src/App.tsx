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
import { LockerOpening } from "./ui/LockerOpening.tsx";

const Landing = lazy(() => import("./Landing.tsx"));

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
  const [showAdmin, setShowAdmin] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [showOpening, setShowOpening] = useState(false);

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

  // Auto-resume a previously saved browser-only Telegram session when switching to Own Telegram.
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
      return false;
    }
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
      await logOut();
      setUser(null);
      setMode("cloud");
    } finally {
      setLoggingOut(false);
    }
  }

  if (mode === "personal-drive") {
    return (
      <>
        <PersonalDrive onLoggedOut={() => setMode("cloud")} />
        {showOpening ? <LockerOpening onDone={() => setShowOpening(false)} /> : null}
      </>
    );
  }

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[var(--color-page)] text-[var(--color-muted)] flex items-center justify-center px-5">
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
            <p className="text-sm">Opening your locker</p>
          </div>
        }
      >
        <Landing onOpenLogin={() => setMode("cloud")} />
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
