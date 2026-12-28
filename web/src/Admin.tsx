import { useCallback, useEffect, useState } from "react";
import { PromptModal, type PromptModalState } from "./ui/PromptModal.tsx";
import {
  adminClearFileReview,
  adminCreateInvite,
  adminDeleteFile,
  adminSetUserQuota,
  fetchAdminOverview,
  setUserBlocked,
  type AdminFile,
  type AdminOverview,
  type AdminUser,
} from "./api.ts";

interface AdminProps {
  onBack: () => void;
  onLogout: () => Promise<void>;
  loggingOut: boolean;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export default function Admin({ onBack, onLogout, loggingOut }: AdminProps) {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<PromptModalState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    if (!error) return;
    const t = window.setTimeout(() => setError(null), 7000);
    return () => window.clearTimeout(t);
  }, [error]);
  const [newInviteCode, setNewInviteCode] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const overview = await fetchAdminOverview();
      setData(overview);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load admin panel.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreateInvite() {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const code = await adminCreateInvite();
      setNewInviteCode(code);
      setNotice("Created a one-time invite code.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create invite.");
    } finally {
      setBusy(false);
    }
  }

  function handleChangeQuota(user: AdminUser) {
    const currentGb = user.quotaBytes <= 0 ? 0 : Math.max(1, Math.round(user.quotaBytes / (1024 * 1024 * 1024)));
    setModal({
      mode: "prompt",
      title: `Change quota for ${user.email}`,
      description: "Enter 0 for unlimited storage, or a limit in GB (1–1000).",
      initialValue: String(currentGb),
      placeholder: "0 for unlimited",
      confirmLabel: "Update quota",
      onSubmit: async (raw) => {
        const quotaGb = Number(raw);
        if (!Number.isFinite(quotaGb) || quotaGb < 0 || quotaGb > 1000) {
          setError("Quota must be 0 (unlimited) or between 1 and 1000 GB.");
          return;
        }
        setError(null);
        setNotice(null);
        setBusy(true);
        try {
          await adminSetUserQuota(user.id, quotaGb);
          setNotice(
            quotaGb === 0
              ? `Set ${user.email} to unlimited storage.`
              : `Updated quota for ${user.email} to ${quotaGb} GB.`,
          );
          await load();
        } catch (err) {
          setError(err instanceof Error ? err.message : "Could not update quota.");
        } finally {
          setBusy(false);
        }
      },
    });
  }

  function handleToggleBlock(user: AdminUser) {
    const nextBlocked = !user.blocked;
    setModal({
      mode: "confirm",
      title: nextBlocked ? `Block "${user.email}"?` : `Unblock "${user.email}"?`,
      description: nextBlocked ? "They will be logged out immediately." : undefined,
      confirmLabel: nextBlocked ? "Block user" : "Unblock user",
      danger: nextBlocked,
      onSubmit: async () => {
        setError(null);
        setNotice(null);
        setBusy(true);
        try {
          await setUserBlocked(user.id, nextBlocked);
          setNotice(nextBlocked ? `Blocked ${user.email}.` : `Unblocked ${user.email}.`);
          await load();
        } catch (err) {
          setError(err instanceof Error ? err.message : "Action failed.");
        } finally {
          setBusy(false);
        }
      },
    });
  }

  async function handleClearReview(file: AdminFile) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await adminClearFileReview(file.id);
      setNotice(`Marked "${file.name}" as reviewed. Sharing is allowed again.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not clear review hold.");
    } finally {
      setBusy(false);
    }
  }

  function handleDeleteFile(file: AdminFile) {
    setModal({
      mode: "confirm",
      title: `Delete "${file.name}"?`,
      description: `Owned by ${file.ownerEmail}. This removes it from BOTH Telegram channels.`,
      confirmLabel: "Delete file",
      danger: true,
      onSubmit: async () => {
        setError(null);
        setNotice(null);
        setBusy(true);
        try {
          await adminDeleteFile(file.id);
          setNotice(`Deleted "${file.name}".`);
          await load();
        } catch (err) {
          setError(err instanceof Error ? err.message : "Could not delete file.");
        } finally {
          setBusy(false);
        }
      },
    });
  }

  return (
    <div className="min-h-screen bg-[var(--color-page)] text-[var(--color-ink)] flex flex-col">
      <header className="border-b border-[var(--color-border-subtle)] bg-[var(--color-panel)]">
        <div className="max-w-5xl mx-auto px-5 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="font-display font-semibold tracking-tight text-lg text-[var(--color-ink)]">
              SkyLocker Admin
            </span>
            <button
              type="button"
              onClick={onBack}
              className="rounded-[10px] border border-[var(--color-border-subtle)] bg-[var(--color-page)] px-3 py-1.5 text-xs font-medium text-[var(--color-ink)] hover:bg-[#242424] cursor-pointer"
            >
              Back to files
            </button>
          </div>
          <button
            type="button"
            onClick={() => void onLogout()}
            disabled={loggingOut}
            className="rounded-[10px] border border-[var(--color-border-subtle)] bg-[var(--color-page)] px-3 py-1.5 text-xs font-medium text-[var(--color-muted)] hover:text-[var(--color-ink)] hover:bg-[#242424] disabled:opacity-50 cursor-pointer"
          >
            Log out
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-5 py-6 space-y-5">
        {notice ? (
          <div className="flex items-center justify-between gap-3 rounded-[12px] border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notification"
              className="shrink-0 text-emerald-300/70 hover:text-emerald-200 cursor-pointer leading-none text-base"
            >
              ×
            </button>
          </div>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-[12px] border border-[#FF5C5C]/40 bg-[#FF5C5C]/10 px-4 py-2.5 text-xs text-[#FF9B9B]"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Dismiss error"
              className="shrink-0 text-[#FF9B9B]/70 hover:text-[#FFD2D2] cursor-pointer leading-none text-base"
            >
              ×
            </button>
          </div>
        ) : null}

        {loading || !data ? (
          <div className="rounded-[16px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] p-8 text-center text-sm text-[var(--color-muted)]">
            Loading admin overview...
          </div>
        ) : (
          <>
            <section className="rounded-[16px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--color-ink)]">Invite codes</h2>
                  <p className="text-xs text-[var(--color-muted)]">
                    {data.invites
                      ? `${data.invites.unused} unused · ${data.invites.total} total`
                      : "Generate one-time invite codes for new accounts."}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCreateInvite()}
                  className="rounded-[10px] bg-[#0A66F5] px-3.5 py-2 text-xs font-medium text-[#F2F2F2] hover:bg-[#0A66F5]/90 disabled:opacity-50 cursor-pointer"
                >
                  + Generate invite
                </button>
              </div>
              {newInviteCode ? (
                <div className="rounded-[12px] border border-emerald-500/30 bg-emerald-500/10 p-2.5 flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={newInviteCode}
                    className="flex-1 rounded-[8px] border border-emerald-500/30 bg-[#0B0B0B] px-2.5 py-1.5 text-xs font-mono text-[#F2F2F2]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(newInviteCode);
                      setNotice("Invite code copied to clipboard.");
                    }}
                    className="rounded-[8px] bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-[#0B0B0B] hover:bg-emerald-400 cursor-pointer"
                  >
                    Copy
                  </button>
                </div>
              ) : null}
            </section>

            <section className="rounded-[16px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[var(--color-border-subtle)]">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                  Users ({data.users.length})
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--color-border-subtle)] text-[var(--color-muted)]">
                      <th className="px-4 py-2 font-medium">Email</th>
                      <th className="px-4 py-2 font-medium">Role</th>
                      <th className="px-4 py-2 font-medium">Files</th>
                      <th className="px-4 py-2 font-medium">Storage</th>
                      <th className="px-4 py-2 font-medium">Status</th>
                      <th className="px-4 py-2 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border-subtle)]">
                    {data.users.map((u) => (
                      <tr key={u.id}>
                        <td className="px-4 py-2 font-medium text-[var(--color-ink)]">
                          {u.email}
                        </td>
                        <td className="px-4 py-2 capitalize text-[var(--color-muted)]">
                          {u.role}
                        </td>
                        <td className="px-4 py-2 text-[var(--color-muted)] tabular-nums">
                          {u.fileCount}
                        </td>
                        <td className="px-4 py-2 text-[var(--color-muted)] whitespace-nowrap tabular-nums">
                          {formatSize(u.usedBytes)} / {u.quotaBytes <= 0 ? "Unlimited" : formatSize(u.quotaBytes)}
                        </td>
                        <td className="px-4 py-2">
                          {u.blocked ? (
                            <span className="rounded-full bg-[#FF5C5C]/15 border border-[#FF5C5C]/30 px-2 py-0.5 text-[11px] font-medium text-[#FF8A8A]">
                              Blocked
                            </span>
                          ) : (
                            <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                              Active
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleChangeQuota(u)}
                            className="rounded-[8px] border border-[var(--color-border-subtle)] bg-[var(--color-page)] px-2.5 py-1 text-xs font-medium text-[var(--color-ink)] hover:bg-[#242424] cursor-pointer disabled:opacity-50"
                          >
                            Quota
                          </button>
                          {u.role !== "owner" ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleToggleBlock(u)}
                              className={`rounded-[8px] border px-2.5 py-1 text-xs font-medium cursor-pointer disabled:opacity-50 ${
                                u.blocked
                                  ? "border-[var(--color-border-subtle)] bg-[var(--color-page)] text-[var(--color-ink)] hover:bg-[#242424]"
                                  : "border-[#FF5C5C]/30 bg-[#FF5C5C]/10 text-[#FF8A8A] hover:bg-[#FF5C5C]/20"
                              }`}
                            >
                              {u.blocked ? "Unblock" : "Block"}
                            </button>
                          ) : (
                            <span className="text-[11px] text-[var(--color-muted)]">Owner</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-[16px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[var(--color-border-subtle)]">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                  Reports ({data.reports.length})
                </h2>
              </div>
              {data.reports.length === 0 ? (
                <div className="p-4 text-xs text-[var(--color-muted)]">No reports yet.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[var(--color-border-subtle)] text-[var(--color-muted)]">
                        <th className="px-4 py-2 font-medium">File</th>
                        <th className="px-4 py-2 font-medium">Owner</th>
                        <th className="px-4 py-2 font-medium">Reason</th>
                        <th className="px-4 py-2 font-medium">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border-subtle)]">
                      {data.reports.map((r) => (
                        <tr key={r.id}>
                          <td className="px-4 py-2 font-medium text-[var(--color-ink)]">
                            {r.fileName}
                          </td>
                          <td className="px-4 py-2 text-[var(--color-muted)]">
                            {r.ownerEmail}
                          </td>
                          <td className="px-4 py-2 text-[var(--color-ink)]/85">{r.reason}</td>
                          <td className="px-4 py-2 text-[var(--color-muted)] whitespace-nowrap tabular-nums">
                            {new Date(r.createdAt).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="rounded-[16px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[var(--color-border-subtle)]">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                  All files ({data.files.length})
                </h2>
              </div>
              {data.files.length === 0 ? (
                <div className="p-4 text-xs text-[var(--color-muted)]">No files stored yet.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[var(--color-border-subtle)] text-[var(--color-muted)]">
                        <th className="px-4 py-2 font-medium">Name</th>
                        <th className="px-4 py-2 font-medium">Owner</th>
                        <th className="px-4 py-2 font-medium">Size</th>
                        <th className="px-4 py-2 font-medium text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border-subtle)]">
                      {data.files.map((f) => (
                        <tr key={f.id}>
                          <td className="px-4 py-2 font-medium text-[var(--color-ink)] max-w-[260px] truncate">
                            {f.name}
                            {f.status === "deleting" ? (
                              <span className="ml-2 rounded-full bg-[#FFB020]/15 border border-[#FFB020]/30 px-2 py-0.5 text-[10px] font-medium text-[#FFD59A]">
                                Deleting
                              </span>
                            ) : null}
                            {f.shareBlocked ? (
                              <span className="ml-2 rounded-full bg-[#FF5C5C]/15 border border-[#FF5C5C]/30 px-2 py-0.5 text-[10px] font-medium text-[#FF8A8A]">
                                Reported
                              </span>
                            ) : null}
                          </td>
                          <td className="px-4 py-2 text-[var(--color-muted)]">
                            {f.ownerEmail}
                          </td>
                          <td className="px-4 py-2 text-[var(--color-muted)] whitespace-nowrap tabular-nums">
                            {formatSize(f.size)}
                          </td>
                          <td className="px-4 py-2 text-right whitespace-nowrap space-x-1.5">
                            {f.shareBlocked ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleClearReview(f)}
                                className="rounded-[8px] border border-[var(--color-border-subtle)] bg-[var(--color-page)] px-2.5 py-1 text-xs font-medium text-[var(--color-ink)] hover:bg-[#242424] cursor-pointer disabled:opacity-50"
                              >
                                Allow sharing
                              </button>
                            ) : null}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteFile(f)}
                              className="rounded-[8px] border border-[#FF5C5C]/30 bg-[#FF5C5C]/10 px-2.5 py-1 text-xs font-medium text-[#FF8A8A] hover:bg-[#FF5C5C]/20 cursor-pointer disabled:opacity-50"
                            >
                              {f.status === "deleting" ? "Retry delete" : "Delete"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {modal ? <PromptModal state={modal} onClose={() => setModal(null)} /> : null}
    </div>
  );
}
