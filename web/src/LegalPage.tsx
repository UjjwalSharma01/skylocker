import { RollText } from "./ui/RollText";

export type LegalDoc = "privacy" | "terms";

interface LegalPageProps {
  doc: LegalDoc;
  onNavigate: (path: "/" | "/privacy" | "/terms") => void;
}

export default function LegalPage({ doc, onNavigate }: LegalPageProps) {
  const isPrivacy = doc === "privacy";

  return (
    <div className="min-h-screen bg-[var(--color-page)] text-[var(--color-ink)] px-4 sm:px-6 py-6 sm:py-10 flex flex-col">
      <div className="max-w-3xl w-full mx-auto flex-1 space-y-8">
        <header className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate("/")}
            className="inline-flex items-center gap-2 font-display font-semibold text-base tracking-tight text-[var(--color-ink)] hover:opacity-80 transition-opacity cursor-pointer"
          >
            <span
              className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#0A66F5] text-[#F2F2F2]"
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
            onClick={() => onNavigate("/")}
            className="rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-panel)] px-4 py-1.5 text-xs font-medium text-[var(--color-ink)] hover:bg-[#222222] transition-colors cursor-pointer"
          >
            <RollText>Back home</RollText>
          </button>
        </header>

        <nav
          aria-label="Legal documents"
          className="inline-flex rounded-[14px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] p-1"
        >
          <button
            type="button"
            onClick={() => onNavigate("/privacy")}
            className={`rounded-[10px] px-4 py-2 text-xs font-medium transition-colors cursor-pointer ${
              isPrivacy
                ? "bg-[#0A66F5] text-[#F2F2F2]"
                : "text-[var(--color-muted)] hover:text-[var(--color-ink)]"
            }`}
          >
            Privacy Policy
          </button>
          <button
            type="button"
            onClick={() => onNavigate("/terms")}
            className={`rounded-[10px] px-4 py-2 text-xs font-medium transition-colors cursor-pointer ${
              !isPrivacy
                ? "bg-[#0A66F5] text-[#F2F2F2]"
                : "text-[var(--color-muted)] hover:text-[var(--color-ink)]"
            }`}
          >
            Terms of Service
          </button>
        </nav>

        <article className="rounded-[24px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] p-7 sm:p-10 space-y-7 leading-relaxed">
          {isPrivacy ? (
            <>
              <div className="space-y-2 border-b border-[var(--color-border-subtle)] pb-6">
                <h1 className="font-display font-semibold text-3xl sm:text-5xl text-[var(--color-ink)]">
                  Privacy Policy
                </h1>
                <p className="text-xs text-[var(--color-muted)]">
                  Last updated: December 26, 2026 · Plain language, no fine print.
                </p>
              </div>

              <section className="space-y-2">
                <h2 className="font-display font-semibold text-xl text-[#CFC6FF]">
                  1. No ads, no analytics, no tracking
                </h2>
                <p className="text-sm text-[var(--color-ink)]/85">
                  SkyLocker does not load ads, analytics, cookies for tracking, or third-party scripts.
                  Fonts and assets are served locally from the same origin.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display font-semibold text-xl text-[#FFD59A]">
                  2. Your own Telegram mode
                </h2>
                <p className="text-sm text-[var(--color-ink)]/85">
                  When you use <strong>Your own Telegram</strong>, your browser connects straight to
                  Telegram over WebSockets. Your phone number, login code, 2FA password, and session
                  never leave your device and are never sent to our server.
                </p>
                <p className="text-sm text-[var(--color-ink)]/85">
                  Files are stored directly inside your own Telegram <strong>Saved Messages</strong>.
                  Folder names and optional display names are saved in your message captions and cached
                  locally in your browser so you can organize them quickly.
                </p>
                <p className="text-sm text-[var(--color-ink)]/85">
                  If you turn on <strong>Vault</strong>, file names and file bytes are encrypted in your
                  browser with your password before reaching Telegram. While your tab stays open, your
                  Vault password is kept in <code className="font-mono text-xs">sessionStorage</code> so
                  normal page refreshes do not make you re-type it; it clears automatically when you log
                  out or close the tab. If you forget that password, those files cannot be opened again.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display font-semibold text-xl text-[#6BA5FF]">
                  3. SkyLocker Cloud mode (invite-only)
                </h2>
                <p className="text-sm text-[var(--color-ink)]/85">
                  When you sign in to <strong>SkyLocker Cloud</strong>, the server stores your email, a
                  salted password hash (<code className="font-mono text-xs">scrypt</code>), a random
                  session cookie (<code className="font-mono text-xs">HttpOnly</code>), your folder names,
                  file metadata (name, size, checksum, detected type), share links, and a basic activity log.
                </p>
                <p className="text-sm text-[var(--color-ink)]/85">
                  Cloud files are encrypted with AES-256-GCM before they are uploaded to Telegram.
                  The site owner commits not to open or browse your files except when required for
                  abuse reports or legal obligations. Because the server holds the encryption key,
                  Cloud mode is technically accessible by the site owner — if you want files that
                  only you can open, use <strong>Your own Telegram</strong> with{" "}
                  <strong>Vault</strong> turned on.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display font-semibold text-xl text-[var(--color-ink)]">
                  4. Deletion and browser storage
                </h2>
                <p className="text-sm text-[var(--color-ink)]/85">
                  Logging out clears your session cookie (Cloud) or revokes your browser session and
                  clears local session storage (Your own Telegram). Permanently deleting a Cloud file
                  revokes its share links first and removes it from both Telegram channels.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display font-semibold text-xl text-[var(--color-ink)]">
                  5. Telegram
                </h2>
                <p className="text-sm text-[var(--color-ink)]/85">
                  All file bytes stored by SkyLocker live on Telegram&rsquo;s servers and are subject to
                  Telegram&rsquo;s own Privacy Policy. SkyLocker uses the Telegram API and is not
                  affiliated with Telegram.
                </p>
              </section>
            </>
          ) : (
            <>
              <div className="space-y-2 border-b border-[var(--color-border-subtle)] pb-6">
                <h1 className="font-display font-semibold text-3xl sm:text-5xl text-[var(--color-ink)]">
                  Terms of Service
                </h1>
                <p className="text-xs text-[var(--color-muted)]">
                  Last updated: December 26, 2026 · Plain language, no fine print.
                </p>
              </div>

              <section className="space-y-2">
                <h2 className="font-display font-semibold text-xl text-[var(--color-ink)]">
                  1. What SkyLocker is
                </h2>
                <p className="text-sm text-[var(--color-ink)]/85">
                  SkyLocker is a personal file storage interface built on top of the Telegram API.
                  It offers two modes: <strong>Your own Telegram</strong> (browser-only, Saved Messages)
                  and <strong>SkyLocker Cloud</strong> (invite-only server mode).
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display font-semibold text-xl text-[var(--color-ink)]">
                  2. Acceptable use
                </h2>
                <p className="text-sm text-[var(--color-ink)]/85">
                  You may only upload content you have the right to store and share. Do not use SkyLocker
                  for illegal content, malware, spam, harassment, copyright infringement, or anything that
                  violates Telegram&rsquo;s Terms of Service.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display font-semibold text-xl text-[#FFB020]">
                  3. Reports and share links
                </h2>
                <p className="text-sm text-[var(--color-ink)]/85">
                  Anyone who opens a Cloud share link can report it using the <strong>Report this file</strong>{" "}
                  button. Reported files are immediately blocked from creating new share links until the
                  site owner reviews them. Abusive Cloud accounts may be blocked or deleted without notice.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display font-semibold text-xl text-[var(--color-ink)]">
                  4. File limits and availability
                </h2>
                <p className="text-sm text-[var(--color-ink)]/85">
                  Telegram sets upload limits (2 GB per file, or 4 GB with Telegram Premium) and rate
                  limits. SkyLocker is provided &ldquo;as is&rdquo; with no uptime guarantee or warranty.
                  Always keep your own backup of important files.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display font-semibold text-xl text-[#FF8A8A]">
                  5. Vault passwords
                </h2>
                <p className="text-sm text-[var(--color-ink)]/85">
                  If you encrypt files with Vault in <strong>Your own Telegram</strong> mode, you are
                  solely responsible for remembering your password. If you forget it, nobody can recover
                  those files.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display font-semibold text-xl text-[var(--color-ink)]">
                  6. Affiliation notice
                </h2>
                <p className="text-sm text-[var(--color-ink)]/85">
                  Uses the Telegram API. Not affiliated with, endorsed by, or sponsored by Telegram.
                </p>
              </section>
            </>
          )}
        </article>
      </div>

      <footer className="max-w-3xl w-full mx-auto pt-8 text-center text-xs text-[var(--color-muted)] space-y-2">
        <div className="flex items-center justify-center gap-5">
          <button
            type="button"
            onClick={() => onNavigate("/privacy")}
            className="hover:text-[var(--color-ink)] hover:underline cursor-pointer"
          >
            Privacy
          </button>
          <button
            type="button"
            onClick={() => onNavigate("/terms")}
            className="hover:text-[var(--color-ink)] hover:underline cursor-pointer"
          >
            Terms
          </button>
          <button
            type="button"
            onClick={() => onNavigate("/")}
            className="hover:text-[var(--color-ink)] hover:underline cursor-pointer"
          >
            Home
          </button>
        </div>
        <p>Uses the Telegram API. Not affiliated with Telegram.</p>
      </footer>
    </div>
  );
}
