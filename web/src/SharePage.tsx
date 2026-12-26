import { useEffect, useState, type FormEvent } from "react";
import { fetchPublicShare, reportShareLink, type PublicShareInfo } from "./api.ts";

interface SharePageProps {
  token: string;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export default function SharePage({ token }: SharePageProps) {
  const [info, setInfo] = useState<PublicShareInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showReport, setShowReport] = useState(false);
  const [reason, setReason] = useState("");
  const [reporting, setReporting] = useState(false);
  const [reportDone, setReportDone] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchPublicShare(token)
      .then((file) => {
        if (active) setInfo(file);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Share link not available.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  async function handleReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reason.trim()) return;
    setReporting(true);
    setError(null);
    try {
      const message = await reportShareLink(token, reason.trim());
      setReportDone(message);
      setInfo(null);
      setShowReport(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send report.");
    } finally {
      setReporting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col justify-center items-center px-5 py-12">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950">
            SkyLocker
          </h1>
          <p className="text-sm text-slate-600">Shared file</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          {loading ? (
            <p className="text-sm text-slate-500 text-center">Loading file info...</p>
          ) : reportDone ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              {reportDone}
            </div>
          ) : error && !info ? (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
            >
              {error}
            </div>
          ) : info ? (
            <>
              <div className="space-y-1">
                <p className="font-semibold text-slate-950 break-all">{info.name}</p>
                <p className="text-xs text-slate-600">
                  {formatSize(info.size)} · Expires{" "}
                  {new Date(info.expiresAt).toLocaleString()}
                </p>
                {info.maxDownloads !== null ? (
                  <p className="text-xs text-slate-500">
                    Downloads used: {info.downloadCount} / {info.maxDownloads}
                  </p>
                ) : null}
              </div>

              <a
                href={`/api/shares/${encodeURIComponent(token)}/download`}
                className="block w-full text-center rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors"
              >
                Download file
              </a>

              {error ? (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                >
                  {error}
                </div>
              ) : null}

              {!showReport ? (
                <button
                  type="button"
                  onClick={() => setShowReport(true)}
                  className="w-full rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                >
                  Report abuse (disables link immediately)
                </button>
              ) : (
                <form onSubmit={(e) => void handleReport(e)} className="space-y-2.5 pt-2 border-t border-slate-100">
                  <label
                    htmlFor="report-reason"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Why are you reporting this file?
                  </label>
                  <textarea
                    id="report-reason"
                    rows={3}
                    required
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Short reason (e.g. spam, illegal content, malware)"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-red-500 focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={reporting}
                      className="flex-1 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                    >
                      {reporting ? "Reporting..." : "Report and disable link"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowReport(false)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </>
          ) : null}
        </div>

        <p className="text-center text-xs text-slate-500">
          SkyLocker uses the Telegram API and is not affiliated with Telegram.
        </p>
      </div>
    </div>
  );
}
