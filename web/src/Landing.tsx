interface LandingProps {
  onOpenLogin: () => void;
}

const FOUR_POINT_STAR = (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    className="h-5 w-5 shrink-0"
    aria-hidden="true"
  >
    <path d="M12 0L14.8 9.2L24 12L14.8 14.8L12 24L9.2 14.8L0 12L9.2 9.2L12 0Z" />
  </svg>
);

const BRICK_ROW_1 = [
  { label: "Photos", bg: "bg-[#0A66F5] text-[#F2F2F2]" },
  { label: "Invoices.pdf", bg: "bg-[#CFC6FF] text-[#0B0B0B]" },
  { label: "Backups", bg: "bg-[#FF7DA8] text-[#0B0B0B]" },
  { label: "Archive.zip", bg: "bg-[#FF8A2A] text-[#0B0B0B]" },
  { label: "Notes", bg: "bg-[#FFD59A] text-[#0B0B0B]" },
];

const BRICK_ROW_2 = [
  { label: "Demo.mp4", bg: "bg-[#FFD59A] text-[#0B0B0B]" },
  { label: "Projects", bg: "bg-[#0A66F5] text-[#F2F2F2]" },
  { label: "Audio", bg: "bg-[#FF7DA8] text-[#0B0B0B]" },
  { label: "Design.fig", bg: "bg-[#CFC6FF] text-[#0B0B0B]" },
  { label: "Receipts", bg: "bg-[#FF8A2A] text-[#0B0B0B]" },
];

const BRICK_ROW_3 = [
  { label: "Shared link", bg: "bg-[#FF7DA8] text-[#0B0B0B]" },
  { label: "Trash", bg: "bg-[#161616] text-[#F2F2F2] border border-[#2A2A2A]" },
  { label: "Password lock", bg: "bg-[#0A66F5] text-[#F2F2F2]" },
  { label: "Saved Messages", bg: "bg-[#FFD59A] text-[#0B0B0B]" },
  { label: "Vault", bg: "bg-[#CFC6FF] text-[#0B0B0B]" },
];

const MOCK_FILES = [
  { name: "trip-photos.zip", size: "148 MB", date: "Today", kind: "Archive", color: "#FF8A2A" },
  { name: "product-demo.mp4", size: "312 MB", date: "Yesterday", kind: "Video", color: "#FF7DA8" },
  { name: "lease-signed.pdf", size: "2.4 MB", date: "Dec 20", kind: "Document", color: "#CFC6FF" },
  { name: "studio-cover.jpg", size: "4.1 MB", date: "Dec 18", kind: "Image", color: "#0A66F5" },
];

export default function Landing({ onOpenLogin }: LandingProps) {
  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#F2F2F2] px-3 sm:px-6 py-4 space-y-6 sm:space-y-8 overflow-x-clip">
      {/* 1. Floating pill nav */}
      <header className="sticky top-4 z-40 flex justify-center pointer-events-none">
        <nav
          aria-label="Primary"
          className="pointer-events-auto flex items-center gap-1 sm:gap-2 rounded-full bg-[#161616]/90 backdrop-blur-md border border-[#2A2A2A] px-2.5 sm:px-3 py-2 shadow-2xl max-w-full"
        >
          <a
            href="#top"
            className="flex items-center gap-2 pl-1.5 pr-2 sm:pr-3 text-[#F2F2F2] font-display font-semibold tracking-tight text-sm sm:text-base whitespace-nowrap"
          >
            <span
              className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#0A66F5] text-[#F2F2F2]"
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5">
                <path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z" />
              </svg>
            </span>
            <span>SkyLocker</span>
          </a>
          <a
            href="#how-it-works"
            className="hidden sm:inline-block rounded-full px-3 py-1.5 text-sm font-medium text-[#9A9A9A] hover:text-[#F2F2F2] transition-colors whitespace-nowrap"
          >
            How it works
          </a>
          <a
            href="#security"
            className="hidden sm:inline-block rounded-full px-3 py-1.5 text-sm font-medium text-[#9A9A9A] hover:text-[#F2F2F2] transition-colors whitespace-nowrap"
          >
            Security
          </a>
          <button
            type="button"
            onClick={onOpenLogin}
            className="rounded-full bg-[#F2F2F2] text-[#0B0B0B] px-4 py-1.5 text-sm font-medium hover:bg-[#CFC6FF] transition-colors whitespace-nowrap cursor-pointer"
          >
            Sign in
          </button>
        </nav>
      </header>

      <main id="top" className="max-w-[1360px] mx-auto space-y-6 sm:space-y-8">
        {/* 2. Hero gradient panel */}
        <section className="relative rounded-[28px] sm:rounded-[40px] sl-hero-gradient overflow-hidden px-5 sm:px-10 md:px-14 pt-14 sm:pt-20 pb-8 sm:pb-14">
          <div className="sl-grain absolute inset-0 pointer-events-none opacity-40" aria-hidden="true" />
          <div className="relative z-10 max-w-5xl mx-auto text-center space-y-6">
            <h1
              className="font-display font-semibold text-[#F2F2F2] leading-[0.95] tracking-[-0.04em]"
              style={{ fontSize: "clamp(48px, 9vw, 132px)" }}
            >
              Your files.
              <br />
              In your locker.
            </h1>
            <p className="text-base sm:text-xl text-[#F2F2F2]/90 max-w-xl mx-auto font-normal leading-relaxed">
              Upload, preview and share files, stored on Telegram.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={onOpenLogin}
                className="rounded-[14px] bg-[#0B0B0B] text-[#F2F2F2] px-6 py-3.5 text-sm sm:text-base font-medium hover:bg-[#161616] transition-colors cursor-pointer"
              >
                Open your locker
              </button>
              <a
                href="#how-it-works"
                className="rounded-[14px] bg-[#F2F2F2]/90 text-[#0B0B0B] px-6 py-3.5 text-sm sm:text-base font-medium hover:bg-[#F2F2F2] transition-colors"
              >
                See how it works
              </a>
            </div>
          </div>

          {/* Drive preview window frame (sample dummy files) */}
          <div className="relative z-10 mt-12 sm:mt-16 max-w-5xl mx-auto">
            <div className="rounded-[24px] bg-[#0B0B0B]/95 border border-[#2A2A2A] shadow-2xl overflow-hidden">
              {/* Window chrome */}
              <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#2A2A2A] bg-[#161616]">
                <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#FF5C5C]/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#FFB020]/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#0A66F5]/80" />
                </div>
                <span className="min-w-0 text-xs text-[#9A9A9A] truncate">
                  SkyLocker — Sample Drive preview
                </span>
                <span className="hidden sm:inline-block w-10 shrink-0" aria-hidden="true" />
              </div>

              {/* Inner mock layout */}
              <div className="grid grid-cols-1 md:grid-cols-[200px_1fr] min-h-[300px]">
                {/* Sidebar */}
                <aside className="hidden md:flex flex-col justify-between p-4 border-r border-[#2A2A2A] bg-[#111111]">
                  <div className="space-y-1 text-sm">
                    <div className="rounded-[10px] bg-[#1E1E1E] text-[#F2F2F2] px-3 py-2 font-medium">
                      All files
                    </div>
                    <div className="rounded-[10px] text-[#9A9A9A] px-3 py-2">
                      Photos
                    </div>
                    <div className="rounded-[10px] text-[#9A9A9A] px-3 py-2">
                      Documents
                    </div>
                    <div className="rounded-[10px] text-[#9A9A9A] px-3 py-2">
                      Trash
                    </div>
                  </div>
                  <div className="space-y-2 pt-4 border-t border-[#2A2A2A]">
                    <div className="flex justify-between text-xs text-[#9A9A9A]">
                      <span>Storage</span>
                      <span className="text-[#F2F2F2]">466 MB</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#2A2A2A] overflow-hidden">
                      <div className="h-full w-[18%] bg-[#0A66F5] rounded-full" />
                    </div>
                  </div>
                </aside>

                {/* Main area */}
                <div className="p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="rounded-[12px] bg-[#161616] border border-[#2A2A2A] px-3 py-2 text-xs text-[#9A9A9A] flex-1 min-w-[160px] max-w-xs">
                      Search files...
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-[12px] bg-[#161616] border border-[#2A2A2A] px-3 py-2 text-xs text-[#9A9A9A]">
                        Grid
                      </span>
                      <span className="rounded-[12px] bg-[#0A66F5] text-[#F2F2F2] px-3.5 py-2 text-xs font-medium">
                        Upload
                      </span>
                    </div>
                  </div>

                  <div className="divide-y divide-[#2A2A2A] rounded-[16px] border border-[#2A2A2A] bg-[#161616] overflow-hidden">
                    {MOCK_FILES.map((file) => (
                      <div
                        key={file.name}
                        className="px-4 py-3 flex items-center justify-between gap-3 text-sm"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className="h-8 w-8 rounded-[10px] shrink-0"
                            style={{ backgroundColor: file.color }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="font-medium text-[#F2F2F2] truncate">{file.name}</p>
                            <p className="text-xs text-[#9A9A9A]">{file.kind}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-4 shrink-0 text-xs text-[#9A9A9A]">
                          <span className="hidden sm:inline">{file.date}</span>
                          <span className="text-[#F2F2F2] tabular-nums">{file.size}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Two ways to store */}
        <section id="how-it-works" className="scroll-mt-24 space-y-5">
          <div className="px-2">
            <h2 className="font-display font-semibold text-3xl sm:text-5xl text-[#F2F2F2]">
              Two ways to store
            </h2>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <article className="relative rounded-[24px] sl-card-cloud text-[#0B0B0B] p-7 sm:p-10 min-h-[280px] sm:min-h-[340px] flex flex-col justify-between overflow-hidden">
              <div className="sl-grain absolute inset-0 pointer-events-none opacity-25" aria-hidden="true" />
              <div className="relative z-10 space-y-3">
                <h3 className="font-display font-semibold text-3xl sm:text-4xl text-[#0B0B0B]">
                  SkyLocker Cloud
                </h3>
                <p className="text-base sm:text-lg text-[#0B0B0B]/85 max-w-md leading-relaxed">
                  Invite-only. Share links with passwords and limits.
                </p>
              </div>
              <div className="relative z-10 pt-8 flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm font-medium text-[#0B0B0B]/75">
                  No Telegram account needed
                </span>
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="rounded-[14px] bg-[#0B0B0B] text-[#F2F2F2] px-5 py-2.5 text-sm font-medium hover:bg-[#161616] transition-colors cursor-pointer"
                >
                  Sign in
                </button>
              </div>
            </article>

            <article className="relative rounded-[24px] sl-card-personal text-[#0B0B0B] p-7 sm:p-10 min-h-[280px] sm:min-h-[340px] flex flex-col justify-between overflow-hidden">
              <div className="sl-grain absolute inset-0 pointer-events-none opacity-25" aria-hidden="true" />
              <div className="relative z-10 space-y-3">
                <h3 className="font-display font-semibold text-3xl sm:text-4xl text-[#0B0B0B]">
                  Your own Telegram
                </h3>
                <p className="text-base sm:text-lg text-[#0B0B0B]/85 max-w-md leading-relaxed">
                  Files go to your Saved Messages, straight from your browser.
                </p>
              </div>
              <div className="relative z-10 pt-8 flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm font-medium text-[#0B0B0B]/75">
                  Optional Vault passphrase
                </span>
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="rounded-[14px] bg-[#0B0B0B] text-[#F2F2F2] px-5 py-2.5 text-sm font-medium hover:bg-[#161616] transition-colors cursor-pointer"
                >
                  Connect Telegram
                </button>
              </div>
            </article>
          </div>
        </section>

        {/* 4. Drop it. Keep it. Share it. */}
        <section className="rounded-[28px] sm:rounded-[40px] bg-[#161616] border border-[#2A2A2A] py-14 sm:py-20 overflow-hidden space-y-10">
          <div className="px-6 text-center">
            <h2 className="font-display font-semibold text-3xl sm:text-6xl text-[#F2F2F2]">
              Drop it. Keep it. Share it.
            </h2>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-center gap-3 sm:gap-4 px-4 overflow-hidden">
              {BRICK_ROW_1.map((brick) => (
                <div
                  key={brick.label}
                  className={`flex items-center gap-2.5 rounded-[18px] px-5 sm:px-7 py-3.5 sm:py-4 text-sm sm:text-lg font-display font-semibold whitespace-nowrap shrink-0 ${brick.bg}`}
                >
                  {FOUR_POINT_STAR}
                  <span>{brick.label}</span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-center gap-3 sm:gap-4 px-4 overflow-hidden">
              {BRICK_ROW_2.map((brick) => (
                <div
                  key={brick.label}
                  className={`flex items-center gap-2.5 rounded-[18px] px-5 sm:px-7 py-3.5 sm:py-4 text-sm sm:text-lg font-display font-semibold whitespace-nowrap shrink-0 ${brick.bg}`}
                >
                  {FOUR_POINT_STAR}
                  <span>{brick.label}</span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-center gap-3 sm:gap-4 px-4 overflow-hidden">
              {BRICK_ROW_3.map((brick) => (
                <div
                  key={brick.label}
                  className={`flex items-center gap-2.5 rounded-[18px] px-5 sm:px-7 py-3.5 sm:py-4 text-sm sm:text-lg font-display font-semibold whitespace-nowrap shrink-0 ${brick.bg}`}
                >
                  {FOUR_POINT_STAR}
                  <span>{brick.label}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. How your files are protected */}
        <section id="security" className="scroll-mt-24 space-y-5">
          <div className="px-2">
            <h2 className="font-display font-semibold text-3xl sm:text-5xl text-[#F2F2F2]">
              How your files are protected
            </h2>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <div className="rounded-[24px] bg-[#161616] border border-[#2A2A2A] p-7 sm:p-9 space-y-3">
              <h3 className="font-display font-semibold text-2xl text-[#CFC6FF]">
                SkyLocker Cloud
              </h3>
              <p className="text-base text-[#F2F2F2]/90 leading-relaxed">
                Cloud files are encrypted before they reach Telegram. The server
                holds the key, so the site owner can access them.
              </p>
            </div>
            <div className="rounded-[24px] bg-[#161616] border border-[#2A2A2A] p-7 sm:p-9 space-y-3">
              <h3 className="font-display font-semibold text-2xl text-[#FFD59A]">
                Your own Telegram
              </h3>
              <p className="text-base text-[#F2F2F2]/90 leading-relaxed">
                Own Telegram mode has an optional Vault: encrypted in your
                browser with your passphrase. Forget it and the files cannot be
                opened.
              </p>
            </div>
          </div>
        </section>

        {/* 6. Closing card */}
        <section className="rounded-[24px] bg-[#161616] border border-[#2A2A2A] px-6 sm:px-12 py-14 sm:py-20 text-center space-y-6">
          <h2 className="font-display font-semibold text-4xl sm:text-6xl text-[#F2F2F2]">
            Open your locker
          </h2>
          <p className="text-base text-[#9A9A9A] max-w-md mx-auto">
            Sign in with your invite account, or connect your own Telegram right
            from the browser.
          </p>
          <div>
            <button
              type="button"
              onClick={onOpenLogin}
              className="rounded-[14px] bg-[#F2F2F2] text-[#0B0B0B] px-7 py-3.5 text-base font-medium hover:bg-[#CFC6FF] transition-colors cursor-pointer"
            >
              Open your locker
            </button>
          </div>
        </section>
      </main>

      {/* 7. Blue footer */}
      <footer className="max-w-[1360px] mx-auto rounded-[28px] sm:rounded-[40px] bg-[#0A66F5] text-[#F2F2F2] px-6 sm:px-12 pt-10 sm:pt-14 pb-6 overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 pb-10 sm:pb-16">
          <div className="flex flex-wrap items-center gap-6 text-sm font-medium">
            <a href="#how-it-works" className="hover:underline">
              How it works
            </a>
            <a href="#security" className="hover:underline">
              Security
            </a>
            <button
              type="button"
              onClick={onOpenLogin}
              className="hover:underline cursor-pointer"
            >
              Sign in
            </button>
          </div>
          <p className="text-sm text-[#F2F2F2]/85">
            Uses the Telegram API. Not affiliated with Telegram.
          </p>
        </div>

        <div
          className="font-display font-semibold text-[#F2F2F2] leading-[0.85] tracking-[-0.05em] select-none text-center"
          style={{ fontSize: "clamp(54px, 16vw, 220px)" }}
          aria-hidden="true"
        >
          SkyLocker
        </div>
      </footer>
    </div>
  );
}
