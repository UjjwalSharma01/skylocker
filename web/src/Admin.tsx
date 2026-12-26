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
    const currentGb = Math.max(1, Math.round(user.quotaBytes / (1024 * 1024 * 1024)));
    setModal({
      mode: "prompt",
      title: `Change quota for ${user.email}`,
      description: "Enter a new storage limit in GB (1–1000).",
      initialValue: String(currentGb),
      placeholder: "e.g. 20",
      confirmLabel: "Update quota",
      onSubmit: async (raw) => {
        const quotaGb = Number(raw);
        if (!Number.isFinite(quotaGb) || quotaGb < 1 || quotaGb > 1000) {
          setError("Quota must be between 1 and 1000 GB.");
          return;
        }
        setError(null);
        setNotice(null);
        setBusy(true);
        try {
          await adminSetUserQuota(user.id, quotaGb);
          setNotice(`Updated quota for ${user.email} to ${quotaGb} GB.`);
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
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-5xl mx-auto px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="font-semibold tracking-tight text-lg text-slate-950">
              SkyLocker Admin
            </span>
            <button
              type="button"
              onClick={onBack}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Back to files
            </button>
          </div>
          <button
            type="button"
            onClick={() => void onLogout()}
            disabled={loggingOut}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
          >
            Log out
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-5 py-8 space-y-6">
        {notice ? (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            {notice}
          </div>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {error}
          </div>
        ) : null}

        {loading || !data ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Loading admin overview...
          </div>
        ) : (
          <>
            <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Invite codes</h2>
                  <p className="text-xs text-slate-500">
                    {data.invites
                      ? `${data.invites.unused} unused · ${data.invites.total} total`
                      : "Generate one-time invite codes for new accounts."}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCreateInvite()}
                  className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  + Generate invite
                </button>
              </div>
              {newInviteCode ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={newInviteCode}
                    className="flex-1 rounded-md border border-emerald-300 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(newInviteCode);
                      setNotice("Invite code copied to clipboard.");
                    }}
                    className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 cursor-pointer"
                  >
                    Copy
                  </button>
                </div>
              ) : null}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
                <h2 className="text-sm font-semibold text-slate-900">
                  Users ({data.users.length})
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-600">
                      <th className="px-4 py-2.5">Email</th>
                      <th className="px-4 py-2.5">Role</th>
                      <th className="px-4 py-2.5">Files</th>
                      <th className="px-4 py-2.5">Storage</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.users.map((u) => (
                      <tr key={u.id}>
                        <td className="px-4 py-2.5 font-medium text-slate-900">
                          {u.email}
                        </td>
                        <td className="px-4 py-2.5 capitalize text-slate-600">
                          {u.role}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">
                          {u.fileCount}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                          {formatSize(u.usedBytes)} / {formatSize(u.quotaBytes)}
                        </td>
                        <td className="px-4 py-2.5">
                          {u.blocked ? (
                            <span className="rounded-full bg-red-50 border border-red-200 px-2 py-0.5 text-xs font-medium text-red-700">
                              Blocked
                            </span>
                          ) : (
                            <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-xs font-medium text-emerald-700">
                              Active
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleChangeQuota(u)}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 cursor-pointer disabled:opacity-60"
                          >
                            Quota
                          </button>
                          {u.role !== "owner" ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleToggleBlock(u)}
                              className={`rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer disabled:opacity-60 ${
                                u.blocked
                                  ? "border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
                                  : "border-red-200 bg-white text-red-700 hover:bg-red-50"
                              }`}
                            >
                              {u.blocked ? "Unblock" : "Block"}
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">Owner</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
                <h2 className="text-sm font-semibold text-slate-900">
                  Reports ({data.reports.length})
                </h2>
              </div>
              {data.reports.length === 0 ? (
                <div className="p-5 text-sm text-slate-500">No reports yet.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-medium text-slate-600">
                        <th className="px-4 py-2.5">File</th>
                        <th className="px-4 py-2.5">Owner</th>
                        <th className="px-4 py-2.5">Reason</th>
                        <th className="px-4 py-2.5">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.reports.map((r) => (
                        <tr key={r.id}>
                          <td className="px-4 py-2.5 font-medium text-slate-900">
                            {r.fileName}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {r.ownerEmail}
                          </td>
                          <td className="px-4 py-2.5 text-slate-700">{r.reason}</td>
                          <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                            {new Date(r.createdAt).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
                <h2 className="text-sm font-semibold text-slate-900">
                  All files ({data.files.length})
                </h2>
              </div>
              {data.files.length === 0 ? (
                <div className="p-5 text-sm text-slate-500">No files stored yet.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-medium text-slate-600">
                        <th className="px-4 py-2.5">Name</th>
                        <th className="px-4 py-2.5">Owner</th>
                        <th className="px-4 py-2.5">Size</th>
                        <th className="px-4 py-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.files.map((f) => (
                        <tr key={f.id}>
                          <td className="px-4 py-2.5 font-medium text-slate-900 max-w-[260px] truncate">
                            {f.name}
                            {f.status === "deleting" ? (
                              <span className="ml-2 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                                Deleting
                              </span>
                            ) : null}
                            {f.shareBlocked ? (
                              <span className="ml-2 rounded-full bg-red-50 border border-red-200 px-2 py-0.5 text-[10px] font-medium text-red-700">
                                Reported
                              </span>
                            ) : null}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {f.ownerEmail}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                            {formatSize(f.size)}
                          </td>
                          <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-2">
                            {f.shareBlocked ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleClearReview(f)}
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 cursor-pointer disabled:opacity-60"
                              >
                                Allow sharing
                              </button>
                            ) : null}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDeleteFile(f)}
                              className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer disabled:opacity-60"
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
