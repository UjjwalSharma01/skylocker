import { useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from "react";
import { RollText } from "./ui/RollText";
import { LoadingDots } from "./ui/LoadingDots";
import { CountryPicker } from "./ui/CountryPicker";

type StorageMode = "telegram" | "cloud";
type PromptKind = "phone" | "code" | "password" | "email" | "emailCode";

interface LoginProps {
  onBackToLanding: () => void;
  onCloudLogin: (email: string, password: string) => Promise<void>;
  onCloudSignup: (email: string, password: string, inviteCode: string) => Promise<void>;
  onResumeTelegram: () => Promise<boolean>;
  onTelegramSignedIn: () => void;
  initialStorageMode?: StorageMode;
}

const LOGIN_ROWS = [
  {
    cls: "sl-login-row-1",
    items: [
      { label: "Photos", bg: "bg-[#0A66F5]/90 text-[#F2F2F2]" },
      { label: "Invoices.pdf", bg: "bg-[#CFC6FF]/90 text-[#0B0B0B]" },
      { label: "Backups", bg: "bg-[#FF7DA8]/90 text-[#0B0B0B]" },
      { label: "Archive.zip", bg: "bg-[#FF8A2A]/90 text-[#0B0B0B]" },
    ],
  },
  {
    cls: "sl-login-row-2",
    items: [
      { label: "Demo.mp4", bg: "bg-[#FFD59A]/90 text-[#0B0B0B]" },
      { label: "Projects", bg: "bg-[#0B0B0B]/80 text-[#F2F2F2]" },
      { label: "Audio", bg: "bg-[#FF7DA8]/90 text-[#0B0B0B]" },
      { label: "Notes", bg: "bg-[#CFC6FF]/90 text-[#0B0B0B]" },
    ],
  },
  {
    cls: "sl-login-row-3",
    items: [
      { label: "Share link", bg: "bg-[#FF7DA8]/90 text-[#0B0B0B]" },
      { label: "Vault", bg: "bg-[#CFC6FF]/90 text-[#0B0B0B]" },
      { label: "Saved Messages", bg: "bg-[#FFD59A]/90 text-[#0B0B0B]" },
      { label: "Password lock", bg: "bg-[#0A66F5]/90 text-[#F2F2F2]" },
    ],
  },
];

function EyeIcon({ open }: { open: boolean }) {
  if (open) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4" aria-hidden="true">
        <path d="M3 3l18 18" strokeLinecap="round" />
        <path d="M10.58 10.58a2 2 0 0 0 2.83 2.83" strokeLinecap="round" />
        <path d="M9.88 5.09A10.94 10.94 0 0 1 12 4.8c5.5 0 9.5 4.2 10.5 7.2a11.7 11.7 0 0 1-3.1 4.65" strokeLinecap="round" />
        <path d="M6.61 6.61A11.7 11.7 0 0 0 1.5 12c1 3 5 7.2 10.5 7.2 1.72 0 3.31-.41 4.74-1.12" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4" aria-hidden="true">
      <path d="M1.5 12C2.5 9 6.5 4.8 12 4.8S21.5 9 22.5 12c-1 3-5 7.2-10.5 7.2S2.5 15 1.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

const CODE_BOX_COUNT = 5;

export default function Login({
  onBackToLanding,
  onCloudLogin,
  onCloudSignup,
  onResumeTelegram,
  onTelegramSignedIn,
  initialStorageMode = "telegram",
}: LoginProps) {
  const hasBundled =
    Number(import.meta.env.VITE_API_ID) > 0 &&
    Boolean(import.meta.env.VITE_API_HASH?.trim());

  const initialSavedCreds = (() => {
    try {
      const raw = localStorage.getItem("skylocker_browser_creds");
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { apiId?: number; apiHash?: string };
      if (
        typeof parsed.apiId === "number" &&
        Number.isInteger(parsed.apiId) &&
        parsed.apiId > 0 &&
        typeof parsed.apiHash === "string" &&
        parsed.apiHash.trim()
      ) {
        return { apiId: String(parsed.apiId), apiHash: parsed.apiHash.trim() };
      }
    } catch {
      // ignore
    }
    return null;
  })();

  const [storageMode, setStorageMode] = useState<StorageMode>(initialStorageMode);

  // Unified Cloud form state (Sign in up front; invite code expands for new users)
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [isNewUser, setIsNewUser] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Telegram form state — auto-loads saved API keys; opens by default only if none exist
  const [countryCode, setCountryCode] = useState("+91");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [showApiCreds, setShowApiCreds] = useState(!hasBundled && !initialSavedCreds);
  const [apiId, setApiId] = useState(initialSavedCreds?.apiId ?? "");
  const [apiHash, setApiHash] = useState(initialSavedCreds?.apiHash ?? "");
  const [showApiHash, setShowApiHash] = useState(false);
  const [staySignedIn, setStaySignedIn] = useState(true);
  const [resumingTg, setResumingTg] = useState(false);

  // Telegram multi-step prompt state (stays inside the same card)
  const [promptKind, setPromptKind] = useState<PromptKind | null>(null);
  const [promptHint, setPromptHint] = useState("");
  const [promptValue, setPromptValue] = useState("");
  const [showTgPassword, setShowTgPassword] = useState(false);
  const [codeDigits, setCodeDigits] = useState<string[]>(Array(CODE_BOX_COUNT).fill(""));
  const codeRefs = useRef<Array<HTMLInputElement | null>>([]);
  const resolverRef = useRef<((value: string) => void) | null>(null);

  // Shared UI state
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorKey, setErrorKey] = useState(0);

  function showError(msg: string) {
    setError(msg);
    setErrorKey((k) => k + 1);
  }

  function switchStorageMode(next: StorageMode) {
    setStorageMode(next);
    setError(null);
    if (next === "telegram" && !promptKind) {
      setResumingTg(true);
      onResumeTelegram()
        .catch(() => false)
        .finally(() => setResumingTg(false));
    }
  }

  async function handleCloudSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (isNewUser && !inviteCode.trim()) {
      showError("Enter your invite code to create a new account.");
      return;
    }
    setSubmitting(true);
    try {
      if (isNewUser) {
        await onCloudSignup(email, password, inviteCode.trim());
      } else {
        await onCloudLogin(email, password);
      }
      setPassword("");
      setInviteCode("");
    } catch (err) {
      showError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  function ask(kind: PromptKind, hint = ""): Promise<string> {
    setPromptKind(kind);
    setPromptHint(hint);
    setPromptValue("");
    setCodeDigits(Array(CODE_BOX_COUNT).fill(""));
    return new Promise<string>((resolve) => {
      resolverRef.current = resolve;
    });
  }

  function submitPrompt(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const resolve = resolverRef.current;
    if (!resolve) return;
    const value = promptKind === "code" ? codeDigits.join("").trim() : promptValue.trim();
    if (!value) {
      showError(promptKind === "code" ? "Enter the verification code." : "This field is required.");
      return;
    }
    setError(null);
    resolverRef.current = null;
    setPromptKind(null);
    resolve(value);
  }

  function handleCodeChange(idx: number, raw: string) {
    const digits = raw.replace(/\D/g, "");
    if (!digits) {
      const next = [...codeDigits];
      next[idx] = "";
      setCodeDigits(next);
      return;
    }
    const next = [...codeDigits];
    if (digits.length > 1) {
      for (let i = 0; i < digits.length && idx + i < CODE_BOX_COUNT; i += 1) {
        next[idx + i] = digits[i];
      }
      setCodeDigits(next);
      const focusIdx = Math.min(idx + digits.length, CODE_BOX_COUNT - 1);
      codeRefs.current[focusIdx]?.focus();
      return;
    }
    next[idx] = digits;
    setCodeDigits(next);
    if (idx < CODE_BOX_COUNT - 1) {
      codeRefs.current[idx + 1]?.focus();
    }
  }

  function handleCodeKeyDown(idx: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !codeDigits[idx] && idx > 0) {
      codeRefs.current[idx - 1]?.focus();
    }
  }

  function handleCodePaste(e: ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "");
    if (!pasted) return;
    e.preventDefault();
    const next = Array(CODE_BOX_COUNT).fill("");
    for (let i = 0; i < Math.min(pasted.length, CODE_BOX_COUNT); i += 1) {
      next[i] = pasted[i];
    }
    setCodeDigits(next);
    const focusIdx = Math.min(pasted.length, CODE_BOX_COUNT) - 1;
    if (focusIdx >= 0) codeRefs.current[focusIdx]?.focus();
  }

  async function runTelegramSignIn(opts: {
    apiId: number;
    apiHash: string;
    useCustom: boolean;
    prefilledPhone?: string;
  }) {
    setError(null);
    if (opts.useCustom && staySignedIn) {
      try {
        localStorage.setItem(
          "skylocker_browser_creds",
          JSON.stringify({ apiId: opts.apiId, apiHash: opts.apiHash }),
        );
      } catch {
        // ignore storage errors
      }
    }

    setSubmitting(true);
    try {
      const auth = await import("./telegram/auth.ts");
      await auth.signInBrowser({
        apiId: opts.apiId,
        apiHash: opts.apiHash,
        staySignedIn,
        saveCustomCreds: opts.useCustom,
        callbacks: {
          phoneNumber: () =>
            opts.prefilledPhone
              ? Promise.resolve(opts.prefilledPhone)
              : ask("phone", "Include country code, e.g. +919876543210 or +15551234567"),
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
      onTelegramSignedIn();
    } catch (err) {
      setPromptKind(null);
      resolverRef.current = null;
      showError(
        err instanceof Error
          ? err.message
          : "Could not sign in to Telegram. Please check your details and try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function startTelegramLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const rawPhone = phoneNumber.trim();
    if (!rawPhone) {
      showError("Enter your phone number to receive a Telegram code.");
      return;
    }
    const cleanedPhone = rawPhone.startsWith("+")
      ? rawPhone.replace(/[\s()-]/g, "")
      : `${countryCode}${rawPhone.replace(/[\s()-]/g, "")}`.replace(/^\+\+/, "+");
    if (!/^\+\d{6,16}$/.test(cleanedPhone)) {
      showError("Enter a valid phone number including country code (e.g. +15551234567).");
      return;
    }

    const hasCustomInput = Boolean(apiId.trim() || apiHash.trim());
    const useCustom = hasCustomInput || !hasBundled;
    let chosenApiId = Number(import.meta.env.VITE_API_ID);
    let chosenApiHash = (import.meta.env.VITE_API_HASH ?? "").trim();

    if (useCustom) {
      if (!apiId.trim() || !apiHash.trim()) {
        setShowApiCreds(true);
        showError(
          "One-time setup: enter your API ID and API Hash below (free from my.telegram.org) so Telegram can send the code.",
        );
        return;
      }
      chosenApiId = Number(apiId.trim());
      chosenApiHash = apiHash.trim();
      if (!Number.isInteger(chosenApiId) || chosenApiId <= 0) {
        setShowApiCreds(true);
        showError("Enter a valid numeric API ID from my.telegram.org.");
        return;
      }
    }

    await runTelegramSignIn({
      apiId: chosenApiId,
      apiHash: chosenApiHash,
      useCustom,
      prefilledPhone: cleanedPhone,
    });
  }

  async function connectWithCustomKeys() {
    setError(null);
    const parsedId = Number(apiId.trim());
    const cleanedHash = apiHash.trim();
    if (!Number.isInteger(parsedId) || parsedId <= 0 || !cleanedHash) {
      showError("Enter a valid numeric API ID and API Hash from my.telegram.org.");
      return;
    }

    const rawPhone = phoneNumber.trim();
    let prefilledPhone: string | undefined;
    if (rawPhone) {
      const candidate = rawPhone.startsWith("+")
        ? rawPhone.replace(/[\s()-]/g, "")
        : `${countryCode}${rawPhone.replace(/[\s()-]/g, "")}`.replace(/^\+\+/, "+");
      if (/^\+\d{6,16}$/.test(candidate)) {
        prefilledPhone = candidate;
      }
    }

    setShowApiCreds(false);
    await runTelegramSignIn({
      apiId: parsedId,
      apiHash: cleanedHash,
      useCustom: true,
      prefilledPhone,
    });
  }

  const hasThirdStep = promptKind === "password" || promptKind === "email";
  const tgSteps = hasThirdStep
    ? ["1. Phone", "2. OTP code", "3. 2FA"]
    : ["1. Phone", "2. OTP code"];
  const tgStepIndex =
    promptKind === "code" || promptKind === "emailCode"
      ? 2
      : hasThirdStep
        ? 3
        : 1;

  return (
    <div className="min-h-screen bg-[var(--color-page)] text-[var(--color-ink)] grid grid-cols-1 lg:grid-cols-[1.08fr_1fr]">
      {/* Left split: drifting gradient panel + rolling file rows (short header on phone) */}
      <aside className="relative overflow-hidden sl-hero-gradient px-6 py-8 sm:px-10 sm:py-10 lg:m-4 lg:rounded-[32px] flex flex-col justify-between min-h-[180px] lg:min-h-[calc(100vh-2rem)]">
        <div
          className="sl-drift-layer absolute -inset-10 pointer-events-none opacity-60"
          aria-hidden="true"
          style={{
            background:
              "radial-gradient(60% 55% at 25% 25%, rgba(10,102,245,0.55) 0%, transparent 70%), radial-gradient(50% 50% at 80% 70%, rgba(255,138,42,0.45) 0%, transparent 70%)",
          }}
        />
        <div className="sl-grain absolute inset-0 pointer-events-none opacity-40" aria-hidden="true" />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-2 text-[#F2F2F2] font-display font-semibold text-base tracking-tight hover:opacity-85 transition-opacity cursor-pointer"
          >
            <span
              className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#0B0B0B]/80 text-[#F2F2F2]"
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5">
                <path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z" />
              </svg>
            </span>
            <span>SkyLocker</span>
          </button>
          <button
            type="button"
            onClick={onBackToLanding}
            className="rounded-full bg-[#0B0B0B]/55 backdrop-blur-xs px-3.5 py-1.5 text-xs font-medium text-[#F2F2F2] hover:bg-[#0B0B0B]/80 transition-colors cursor-pointer"
          >
            <RollText>Back home</RollText>
          </button>
        </div>

        <div className="relative z-10 pt-8 lg:pt-0 space-y-3">
          <h1
            className="font-display font-semibold text-[#F2F2F2] leading-[0.98] tracking-[-0.04em]"
            style={{ fontSize: "clamp(32px, 5vw, 68px)" }}
          >
            Your files.
            <br />
            In your locker.
          </h1>
          <p className="text-sm sm:text-base text-[#F2F2F2]/85 max-w-md leading-relaxed">
            Connect your own Telegram straight from this browser, or use an invite-only Cloud account.
          </p>
        </div>

        {/* Three slow rolling file rows (desktop only for clean phone focus) */}
        <div className="relative z-10 hidden lg:block space-y-3 pt-10 -mx-10 overflow-hidden" aria-hidden="true">
          {LOGIN_ROWS.map((row) => (
            <div key={row.cls} className="overflow-hidden">
              <div className={`${row.cls} flex items-center gap-3 w-max will-change-transform`}>
                {[...row.items, ...row.items].map((item, i) => (
                  <span
                    key={`${item.label}-${i}`}
                    className={`rounded-[14px] px-4 py-2 text-sm font-display font-semibold whitespace-nowrap ${item.bg}`}
                  >
                    {item.label}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </aside>

      {/* Right split: dark form panel */}
      <main className="flex flex-col justify-center items-center px-5 py-10 sm:px-10 lg:px-14">
        <div className="w-full max-w-[440px] space-y-6">
          {/* Storage mode sliding pill switch — Your own Telegram first (default) */}
          <div
            role="tablist"
            aria-label="Storage mode"
            className="relative grid grid-cols-2 rounded-[16px] bg-[var(--color-panel)] border border-[var(--color-border-subtle)] p-1"
          >
            <span
              aria-hidden="true"
              className="absolute top-1 bottom-1 left-1 w-[calc(50%-0.25rem)] rounded-[12px] bg-[#0A66F5] transition-transform duration-300 ease-out"
              style={{
                transform: storageMode === "cloud" ? "translateX(100%)" : "translateX(0%)",
              }}
            />
            <button
              type="button"
              role="tab"
              aria-selected={storageMode === "telegram"}
              onClick={() => switchStorageMode("telegram")}
              className={`relative z-10 rounded-[12px] py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                storageMode === "telegram"
                  ? "text-[#F2F2F2]"
                  : "text-[var(--color-muted)] hover:text-[var(--color-ink)]"
              }`}
            >
              Your own Telegram
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={storageMode === "cloud"}
              onClick={() => switchStorageMode("cloud")}
              className={`relative z-10 rounded-[12px] py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                storageMode === "cloud"
                  ? "text-[#F2F2F2]"
                  : "text-[var(--color-muted)] hover:text-[var(--color-ink)]"
              }`}
            >
              SkyLocker Cloud
            </button>
          </div>

          {storageMode === "telegram" ? (
            <section className="space-y-5 sl-slide-in" key="telegram-panel">
              <div className="rounded-[14px] border border-[#0A66F5]/35 bg-[#0A66F5]/10 px-4 py-3 text-xs text-[#F2F2F2]/90 leading-relaxed space-y-1">
                <p className="font-semibold text-[#CFC6FF]">
                  Straight from your browser to Telegram
                </p>
                <p className="text-[var(--color-muted)]">
                  Your phone number, code, 2FA password, and session never touch our server.
                  Files are stored in your Saved Messages.
                </p>
              </div>

              {resumingTg ? (
                <div className="flex items-center justify-center gap-3 py-8 text-sm text-[var(--color-muted)]">
                  <span>Checking saved session</span>
                  <LoadingDots label="Checking saved session" className="text-[#0A66F5]" />
                </div>
              ) : promptKind ? (
                <form
                  key={promptKind}
                  onSubmit={submitPrompt}
                  className="space-y-4 sl-slide-in"
                >
                  {/* Dynamic step indicator (adds 3. 2FA only if Telegram asks for it) */}
                  <div className="space-y-1.5" aria-label={`Step ${tgStepIndex} of ${tgSteps.length}`}>
                    <div className="flex items-center gap-2">
                      {tgSteps.map((label, idx) => (
                        <span
                          key={label}
                          className={`h-1.5 flex-1 rounded-full transition-colors ${
                            idx + 1 <= tgStepIndex ? "bg-[#0A66F5]" : "bg-[#2A2A2A]"
                          }`}
                        />
                      ))}
                    </div>
                    <div className="flex justify-between text-[11px] text-[var(--color-muted)]">
                      {tgSteps.map((label, idx) => (
                        <span
                          key={label}
                          className={
                            idx + 1 === tgStepIndex
                              ? "text-[var(--color-ink)] font-medium"
                              : undefined
                          }
                        >
                          {label}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="tg-prompt" className="block text-sm font-medium text-[var(--color-ink)]">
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
                      <p className="text-xs text-[var(--color-muted)]">{promptHint}</p>
                    ) : null}
                  </div>

                  {promptKind === "code" ? (
                    <div className="flex items-center justify-between gap-2.5">
                      {codeDigits.map((digit, idx) => (
                        <input
                          key={idx}
                          ref={(el) => {
                            codeRefs.current[idx] = el;
                          }}
                          type="text"
                          inputMode="numeric"
                          autoComplete={idx === 0 ? "one-time-code" : "off"}
                          autoFocus={idx === 0}
                          maxLength={CODE_BOX_COUNT}
                          aria-label={`Code digit ${idx + 1}`}
                          value={digit}
                          onChange={(e) => handleCodeChange(idx, e.target.value)}
                          onKeyDown={(e) => handleCodeKeyDown(idx, e)}
                          onPaste={handleCodePaste}
                          className="h-14 w-full rounded-[14px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] text-center text-2xl font-display font-semibold text-[var(--color-ink)] focus:border-[#0A66F5] focus:outline-none transition-colors"
                        />
                      ))}
                    </div>
                  ) : promptKind === "password" ? (
                    <div className="relative">
                      <input
                        id="tg-prompt"
                        type={showTgPassword ? "text" : "password"}
                        autoFocus
                        required
                        autoComplete="off"
                        value={promptValue}
                        onChange={(e) => setPromptValue(e.target.value)}
                        className="w-full rounded-[14px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] pl-4 pr-12 py-3 text-base text-[var(--color-ink)] focus:border-[#0A66F5] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowTgPassword((v) => !v)}
                        aria-label={showTgPassword ? "Hide password" : "Show password"}
                        className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[var(--color-muted)] hover:text-[var(--color-ink)] cursor-pointer"
                      >
                        <EyeIcon open={showTgPassword} />
                      </button>
                    </div>
                  ) : (
                    <input
                      id="tg-prompt"
                      type={promptKind === "email" ? "email" : "text"}
                      inputMode={promptKind === "phone" ? "tel" : undefined}
                      autoFocus
                      required
                      autoComplete={promptKind === "phone" ? "tel" : "off"}
                      value={promptValue}
                      onChange={(e) => setPromptValue(e.target.value)}
                      placeholder={promptKind === "phone" ? "+15551234567" : ""}
                      className="w-full rounded-[14px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] px-4 py-3 text-base text-[var(--color-ink)] placeholder:text-[var(--color-muted)]/70 focus:border-[#0A66F5] focus:outline-none"
                    />
                  )}

                  {error ? (
                    <div
                      key={errorKey}
                      role="alert"
                      className="sl-shake rounded-[14px] border border-[#FF5C5C]/40 bg-[#FF5C5C]/10 px-4 py-3 text-sm text-[#FF9B9B]"
                    >
                      {error}
                    </div>
                  ) : null}

                  <button
                    type="submit"
                    className="w-full rounded-[14px] bg-[#F2F2F2] text-[#0B0B0B] px-5 py-3.5 text-base font-medium hover:bg-[#CFC6FF] transition-colors cursor-pointer"
                  >
                    <RollText>Continue</RollText>
                  </button>
                </form>
              ) : (
                <form onSubmit={(e) => void startTelegramLogin(e)} className="space-y-4">
                  {/* 2-step indicator by default (3. 2FA appears only if Telegram asks) */}
                  <div className="space-y-1.5" aria-label="Step 1 of 2: Phone">
                    <div className="flex items-center gap-2">
                      <span className="h-1.5 flex-1 rounded-full bg-[#0A66F5]" />
                      <span className="h-1.5 flex-1 rounded-full bg-[#2A2A2A]" />
                    </div>
                    <div className="flex justify-between text-[11px] text-[var(--color-muted)]">
                      <span className="text-[var(--color-ink)] font-medium">1. Phone</span>
                      <span>2. OTP code</span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="tg-phone" className="block text-sm font-medium text-[var(--color-ink)]">
                      Phone number
                    </label>
                    <div className="flex items-stretch gap-2">
                      <CountryPicker value={countryCode} onChange={setCountryCode} />
                      <input
                        id="tg-phone"
                        name="phone"
                        type="tel"
                        inputMode="tel"
                        required
                        autoComplete="tel-national"
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value)}
                        placeholder={countryCode === "+" ? "+44 7700 900077" : "98765 43210"}
                        className="w-full min-w-0 rounded-[14px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] px-4 py-3 text-base text-[var(--color-ink)] placeholder:text-[var(--color-muted)]/70 focus:border-[#0A66F5] focus:outline-none transition-colors"
                      />
                    </div>
                    <p className="text-xs text-[var(--color-muted)]">
                      Works worldwide. Pick a country code or type a full <span className="font-mono">+</span> number.
                    </p>
                  </div>

                  <label className="flex items-start gap-2.5 text-xs text-[var(--color-muted)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={staySignedIn}
                      onChange={(e) => setStaySignedIn(e.target.checked)}
                      className="mt-0.5 accent-[#0A66F5]"
                    />
                    <span>
                      <strong className="text-[var(--color-ink)] font-medium">Stay signed in</strong>{" "}
                      on this device (uncheck on shared computers).
                    </span>
                  </label>

                  {error ? (
                    <div
                      key={errorKey}
                      role="alert"
                      className="sl-shake rounded-[14px] border border-[#FF5C5C]/40 bg-[#FF5C5C]/10 px-4 py-3 text-sm text-[#FF9B9B]"
                    >
                      {error}
                    </div>
                  ) : null}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full rounded-[14px] bg-[#F2F2F2] text-[#0B0B0B] px-5 py-3.5 text-base font-medium hover:bg-[#CFC6FF] transition-colors cursor-pointer inline-flex items-center justify-center gap-2.5"
                  >
                    {submitting ? (
                      <>
                        <span>Sending code</span>
                        <LoadingDots label="Sending Telegram code" />
                      </>
                    ) : (
                      <RollText>Send code</RollText>
                    )}
                  </button>

                  {/* Lower collapsible API ID & Hash section */}
                  <div className="rounded-[16px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowApiCreds((v) => !v)}
                      aria-expanded={showApiCreds}
                      className="w-full flex items-center justify-between gap-2 px-4 py-3 text-xs font-medium text-[var(--color-muted)] hover:text-[var(--color-ink)] transition-colors cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <span>Use my own API ID &amp; Hash</span>
                        {Number.isInteger(Number(apiId.trim())) &&
                        Number(apiId.trim()) > 0 &&
                        apiHash.trim() ? (
                          <span className="rounded-full bg-emerald-500/15 border border-emerald-500/35 px-2 py-0.5 text-[10px] text-emerald-300">
                            Ready
                          </span>
                        ) : null}
                      </span>
                      <span aria-hidden="true">{showApiCreds ? "−" : "+"}</span>
                    </button>

                    {showApiCreds ? (
                      <div className="px-4 pb-4 space-y-3 border-t border-[var(--color-border-subtle)] pt-3">
                        <p className="text-xs text-[var(--color-muted)] leading-relaxed">
                          Get free keys at{" "}
                          <a
                            href="https://my.telegram.org"
                            target="_blank"
                            rel="noreferrer"
                            className="text-[#CFC6FF] underline hover:text-[#F2F2F2]"
                          >
                            my.telegram.org
                          </a>{" "}
                          → API development tools. They stay in this browser only.
                        </p>
                        <div className="space-y-1.5">
                          <label htmlFor="tg-api-id" className="block text-sm font-medium text-[var(--color-ink)]">
                            API ID
                          </label>
                          <input
                            id="tg-api-id"
                            type="text"
                            inputMode="numeric"
                            value={apiId}
                            onChange={(e) => setApiId(e.target.value)}
                            placeholder="12345678"
                            className="w-full rounded-[14px] border border-[var(--color-border-subtle)] bg-[var(--color-page)] px-4 py-2.5 text-base text-[var(--color-ink)] placeholder:text-[var(--color-muted)]/70 focus:border-[#0A66F5] focus:outline-none"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor="tg-api-hash" className="block text-sm font-medium text-[var(--color-ink)]">
                            API Hash
                          </label>
                          <div className="relative">
                            <input
                              id="tg-api-hash"
                              type={showApiHash ? "text" : "password"}
                              autoComplete="off"
                              value={apiHash}
                              onChange={(e) => setApiHash(e.target.value)}
                              placeholder="Your API hash"
                              className="w-full rounded-[14px] border border-[var(--color-border-subtle)] bg-[var(--color-page)] pl-4 pr-12 py-2.5 text-base text-[var(--color-ink)] placeholder:text-[var(--color-muted)]/70 focus:border-[#0A66F5] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setShowApiHash((v) => !v)}
                              aria-label={showApiHash ? "Hide API hash" : "Show API hash"}
                              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[var(--color-muted)] hover:text-[var(--color-ink)] cursor-pointer"
                            >
                              <EyeIcon open={showApiHash} />
                            </button>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => void connectWithCustomKeys()}
                          className="w-full rounded-[12px] bg-[#0A66F5] text-[#F2F2F2] px-4 py-2.5 text-sm font-medium hover:bg-[#0A66F5]/90 transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
                        >
                          {submitting ? (
                            <>
                              <span>Connecting</span>
                              <LoadingDots label="Connecting to Telegram" />
                            </>
                          ) : (
                            <RollText>Connect with these keys</RollText>
                          )}
                        </button>
                      </div>
                    ) : null}
                  </div>
                </form>
              )}
            </section>
          ) : (
            <section className="space-y-5 sl-slide-in" key="cloud-panel">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display font-semibold text-xl text-[var(--color-ink)]">
                  {isNewUser ? "Create account" : "Sign in"}
                </h2>
                <span className="rounded-full border border-[#CFC6FF]/35 bg-[#CFC6FF]/10 px-2.5 py-1 text-[11px] font-medium text-[#CFC6FF]">
                  Invite-only
                </span>
              </div>

              <form onSubmit={(e) => void handleCloudSubmit(e)} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="sl-email" className="block text-sm font-medium text-[var(--color-ink)]">
                    Email
                  </label>
                  <input
                    id="sl-email"
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-[14px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] px-4 py-3 text-base text-[var(--color-ink)] placeholder:text-[var(--color-muted)]/70 focus:border-[#0A66F5] focus:outline-none transition-colors"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="sl-password" className="block text-sm font-medium text-[var(--color-ink)]">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="sl-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={isNewUser ? 10 : 1}
                      autoComplete={isNewUser ? "new-password" : "current-password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={isNewUser ? "At least 10 characters" : "Your password"}
                      className="w-full rounded-[14px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] pl-4 pr-12 py-3 text-base text-[var(--color-ink)] placeholder:text-[var(--color-muted)]/70 focus:border-[#0A66F5] focus:outline-none transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[var(--color-muted)] hover:text-[var(--color-ink)] cursor-pointer"
                    >
                      <EyeIcon open={showPassword} />
                    </button>
                  </div>
                </div>

                {isNewUser ? (
                  <div className="space-y-1.5 sl-slide-in">
                    <label htmlFor="sl-invite" className="block text-sm font-medium text-[var(--color-ink)]">
                      Invite code
                    </label>
                    <input
                      id="sl-invite"
                      name="inviteCode"
                      type="text"
                      required
                      autoComplete="off"
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value)}
                      placeholder="Paste your one-time invite code"
                      className="w-full rounded-[14px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] px-4 py-3 text-sm font-mono text-[var(--color-ink)] placeholder:text-[var(--color-muted)]/70 focus:border-[#0A66F5] focus:outline-none transition-colors"
                    />
                  </div>
                ) : null}

                <div className="rounded-[14px] border border-[#FFB020]/30 bg-[#FFB020]/10 px-4 py-3 text-xs text-[#FFD59A] leading-relaxed">
                  <strong>Privacy notice:</strong> Cloud files are encrypted before Telegram,
                  and the server holds the key so the site owner can access them.
                </div>

                {error ? (
                  <div
                    key={errorKey}
                    role="alert"
                    className="sl-shake rounded-[14px] border border-[#FF5C5C]/40 bg-[#FF5C5C]/10 px-4 py-3 text-sm text-[#FF9B9B]"
                  >
                    {error}
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-[14px] bg-[#F2F2F2] text-[#0B0B0B] px-5 py-3.5 text-base font-medium hover:bg-[#CFC6FF] transition-colors cursor-pointer inline-flex items-center justify-center gap-2.5"
                >
                  {submitting ? (
                    <>
                      <span>{isNewUser ? "Creating" : "Signing in"}</span>
                      <LoadingDots label="Submitting" />
                    </>
                  ) : (
                    <RollText>{isNewUser ? "Create account" : "Sign in"}</RollText>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsNewUser((v) => !v);
                    setError(null);
                  }}
                  className="w-full text-center text-xs text-[var(--color-muted)] hover:text-[var(--color-ink)] py-1 transition-colors cursor-pointer"
                >
                  {isNewUser
                    ? "Already have an account? Sign in"
                    : "New here? Have an invite code"}
                </button>
              </form>
            </section>
          )}

          <p className="text-center text-xs text-[var(--color-muted)]">
            Uses the Telegram API. Not affiliated with Telegram.
          </p>
        </div>
      </main>
    </div>
  );
}
