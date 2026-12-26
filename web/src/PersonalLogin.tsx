import { useEffect, useRef, useState, type FormEvent } from "react";

interface PersonalLoginProps {
  onBack: () => void;
  onSignedIn: () => void;
}

type PromptKind = "phone" | "code" | "password" | "email" | "emailCode";

export default function PersonalLogin({ onBack, onSignedIn }: PersonalLoginProps) {
  const bundledId = Number(import.meta.env.VITE_API_ID);
  const bundledHash = (import.meta.env.VITE_API_HASH ?? "").trim();
  const initialDefault =
    Number.isInteger(bundledId) && bundledId > 0 && bundledHash
      ? { apiId: bundledId, apiHash: bundledHash }
      : null;

  const [defaultCreds, setDefaultCreds] = useState<{ apiId: number; apiHash: string } | null>(
    initialDefault,
  );
  const [loadingCreds, setLoadingCreds] = useState(!initialDefault);
  const [useCustomCreds, setUseCustomCreds] = useState(false);
  const [apiId, setApiId] = useState("");
  const [apiHash, setApiHash] = useState("");
  const [staySignedIn, setStaySignedIn] = useState(true);

  useEffect(() => {
    if (initialDefault) return;
    let active = true;
    fetch("/api/public-config", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { apiId?: number; apiHash?: string } | null) => {
        if (!active) return;
        if (
          data &&
          typeof data.apiId === "number" &&
          Number.isInteger(data.apiId) &&
          data.apiId > 0 &&
          typeof data.apiHash === "string" &&
          data.apiHash.trim()
        ) {
          setDefaultCreds({ apiId: data.apiId, apiHash: data.apiHash.trim() });
          setUseCustomCreds(false);
        } else {
          setUseCustomCreds(true);
        }
      })
      .catch(() => {
        if (active) setUseCustomCreds(true);
      })
      .finally(() => {
        if (active) setLoadingCreds(false);
      });
    return () => {
      active = false;
    };
  }, [initialDefault]);

  const hasBundled = defaultCreds !== null;

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [promptKind, setPromptKind] = useState<PromptKind | null>(null);
  const [promptHint, setPromptHint] = useState<string>("");
  const [promptValue, setPromptValue] = useState("");

  const resolverRef = useRef<((value: string) => void) | null>(null);

  function ask(kind: PromptKind, hint = ""): Promise<string> {
    setPromptKind(kind);
    setPromptHint(hint);
    setPromptValue("");
    return new Promise<string>((resolve) => {
      resolverRef.current = resolve;
    });
  }

  function submitPrompt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const resolve = resolverRef.current;
    if (!resolve) return;
    resolverRef.current = null;
    setPromptKind(null);
    resolve(promptValue.trim());
  }

  async function startLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    let chosenApiId = defaultCreds?.apiId ?? 0;
    let chosenApiHash = defaultCreds?.apiHash ?? "";

    if (useCustomCreds) {
      chosenApiId = Number(apiId.trim());
      chosenApiHash = apiHash.trim();
      if (!Number.isInteger(chosenApiId) || chosenApiId <= 0 || !chosenApiHash) {
        setError("Enter a valid numeric API ID and API Hash from my.telegram.org.");
        return;
      }
    } else if (!Number.isInteger(chosenApiId) || chosenApiId <= 0 || !chosenApiHash) {
      setError("No built-in API credentials are set. Toggle \"Use my own API ID & Hash\".");
      return;
    }

    setBusy(true);
    try {
      const auth = await import("./telegram/auth.ts");
      await auth.signInBrowser({
        apiId: chosenApiId,
        apiHash: chosenApiHash,
        staySignedIn,
        saveCustomCreds: useCustomCreds,
        callbacks: {
          phoneNumber: () =>
            ask("phone", "Include country code, e.g. +919876543210 or +15551234567"),
          phoneCode: (delivery) =>
            ask(
              "code",
              delivery
                ? `Enter the login code sent via ${delivery}.`
                : "Enter the login code sent by Telegram.",
            ),
          password: (hint) =>
            ask(
              "password",
              hint
                ? `Two-step verification password (hint: ${hint}).`
                : "Enter your Telegram two-step verification (2FA) password.",
            ),
          emailAddress: () => ask("email", "Telegram requested a login email address."),
          emailVerification: () =>
            ask("emailCode", "Enter the verification code sent to your email."),
        },
      });
      onSignedIn();
    } catch (err) {
      setPromptKind(null);
      resolverRef.current = null;
      setError(
        err instanceof Error
          ? err.message
          : "Could not sign in to Telegram. Please check your details and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col justify-center items-center px-5 py-12">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950">
            SkyLocker
          </h1>
          <p className="text-sm text-slate-600">
            Your Own Telegram · Browser-only (Saved Messages)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 shadow-xs">
          <div className="rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-900 leading-relaxed space-y-1">
            <p>
              <strong>Zero server involvement:</strong> Your browser connects
              straight to Telegram. Your phone number, login code, 2FA password,
              and session never leave your device.
            </p>
            <p>
              Files are saved in your <strong>Saved Messages</strong> tagged{" "}
              <code className="font-mono">#skylocker</code>. On phones or
              Firefox/Safari, keep the tab open during large transfers.
            </p>
          </div>

          {promptKind ? (
            <form onSubmit={submitPrompt} className="space-y-3">
              <label
                htmlFor="tg-prompt"
                className="block text-sm font-medium text-slate-800"
              >
                {promptKind === "phone"
                  ? "Phone number"
                  : promptKind === "code"
                    ? "Telegram login code"
                    : promptKind === "password"
                      ? "2FA password"
                      : promptKind === "email"
                        ? "Login email"
                        : "Email code"}
              </label>
              {promptHint ? (
                <p className="text-xs text-slate-500">{promptHint}</p>
              ) : null}
              <input
                id="tg-prompt"
                type={
                  promptKind === "password"
                    ? "password"
                    : promptKind === "email"
                      ? "email"
                      : "text"
                }
                autoFocus
                required
                autoComplete="off"
                value={promptValue}
                onChange={(e) => setPromptValue(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
              <button
                type="submit"
                className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                Continue
              </button>
            </form>
          ) : loadingCreds ? (
            <p className="text-sm text-slate-500 text-center py-4">Loading Telegram login...</p>
          ) : (
            <form onSubmit={(e) => void startLogin(e)} className="space-y-4">
              {hasBundled ? (
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useCustomCreds}
                    onChange={(e) => setUseCustomCreds(e.target.checked)}
                  />
                  Use my own Telegram API ID &amp; Hash (from my.telegram.org)
                </label>
              ) : null}

              {useCustomCreds ? (
                <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-[11px] text-slate-600">
                    Get free credentials at{" "}
                    <a
                      href="https://my.telegram.org"
                      target="_blank"
                      rel="noreferrer"
                      className="underline text-sky-700"
                    >
                      my.telegram.org
                    </a>{" "}
                    → API development tools. They stay in your browser only.
                  </p>
                  <div className="space-y-1">
                    <label htmlFor="tg-api-id" className="block text-xs font-medium text-slate-700">
                      API ID
                    </label>
                    <input
                      id="tg-api-id"
                      type="text"
                      inputMode="numeric"
                      required
                      value={apiId}
                      onChange={(e) => setApiId(e.target.value)}
                      placeholder="12345678"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="tg-api-hash" className="block text-xs font-medium text-slate-700">
                      API Hash
                    </label>
                    <input
                      id="tg-api-hash"
                      type="password"
                      required
                      autoComplete="off"
                      value={apiHash}
                      onChange={(e) => setApiHash(e.target.value)}
                      placeholder="Your API hash"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                    />
                  </div>
                </div>
              ) : null}

              <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={staySignedIn}
                  onChange={(e) => setStaySignedIn(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  <strong>Stay signed in</strong> on this device (saves session in{" "}
                  <code className="font-mono">localStorage</code>; uncheck on shared computers).
                </span>
              </label>

              {error ? (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
                >
                  {error}
                </div>
              ) : null}

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                {busy ? "Connecting to Telegram..." : "Continue with Telegram"}
              </button>
            </form>
          )}

          <button
            type="button"
            onClick={onBack}
            className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Back to login options
          </button>
        </div>

        <p className="text-center text-xs text-slate-500">
          SkyLocker uses the Telegram API and is not affiliated with Telegram.
        </p>
      </div>
    </div>
  );
}
