import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/bricolage-grotesque/600.css";
import "@fontsource/bricolage-grotesque/700.css";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "./index.css";
import App from "./App.tsx";
import { applyTheme, getSavedTheme } from "./ui/SettingsSheet.tsx";

const CHUNK_RELOAD_KEY = "skylocker_chunk_reload_at";

function reloadOnceForStaleChunk(): void {
  try {
    const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) ?? "0");
    if (Date.now() - last < 10_000) return;
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
  } catch {
    // proceed to reload anyway
  }
  window.location.reload();
}

// Automatically refresh once if an open tab tries to lazy-load an old chunk after a rebuild/deploy.
window.addEventListener("vite:preloadError", (event) => {
  event.preventDefault();
  reloadOnceForStaleChunk();
});
window.addEventListener("unhandledrejection", (event) => {
  const msg = String((event.reason as { message?: string } | undefined)?.message ?? event.reason ?? "");
  if (/Failed to fetch dynamically imported module|Importing a module script failed/i.test(msg)) {
    reloadOnceForStaleChunk();
  }
});

applyTheme(getSavedTheme());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
