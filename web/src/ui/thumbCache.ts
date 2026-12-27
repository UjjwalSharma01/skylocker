// Fast browser-side thumbnail cache (memory + bounded localStorage)
// so Grid & List views paint instantly at low weight with zero server CPU/disk.

const STORAGE_KEY = "skylocker_thumb_cache_v1";
const MAX_ENTRIES = 60;
const MAX_DATA_URL_LEN = 48_000; // ~36 KB binary max per thumbnail

const memCache = new Map<string, string>();
let hydrated = false;

function hydrate() {
  if (hydrated) return;
  hydrated = true;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Array<[string, string]>;
    if (!Array.isArray(parsed)) return;
    for (const entry of parsed) {
      if (Array.isArray(entry) && typeof entry[0] === "string" && typeof entry[1] === "string") {
        memCache.set(entry[0], entry[1]);
      }
    }
  } catch {
    // ignore corrupt cache
  }
}

function persist() {
  try {
    const entries = Array.from(memCache.entries()).slice(-MAX_ENTRIES);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Storage full — keep in-memory cache only.
  }
}

export function getCachedThumb(key: string): string | null {
  hydrate();
  const hit = memCache.get(key);
  if (!hit) return null;
  // Refresh LRU position
  memCache.delete(key);
  memCache.set(key, hit);
  return hit;
}

export function setCachedThumb(key: string, dataUrl: string): void {
  hydrate();
  if (!dataUrl || dataUrl.length > MAX_DATA_URL_LEN) return;
  memCache.delete(key);
  memCache.set(key, dataUrl);
  while (memCache.size > MAX_ENTRIES) {
    const oldest = memCache.keys().next().value;
    if (oldest === undefined) break;
    memCache.delete(oldest);
  }
  persist();
}

export function captureCanvasThumb(
  source: HTMLImageElement | HTMLVideoElement,
  naturalW: number,
  naturalH: number,
  maxEdge = 320,
): string | null {
  if (!naturalW || !naturalH) return null;
  const scale = Math.min(1, maxEdge / Math.max(naturalW, naturalH));
  const w = Math.max(1, Math.round(naturalW * scale));
  const h = Math.max(1, Math.round(naturalH * scale));
  try {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0, w, h);
    let url = canvas.toDataURL("image/webp", 0.68);
    if (!url.startsWith("data:image/webp")) {
      url = canvas.toDataURL("image/jpeg", 0.68);
    }
    return url.length <= MAX_DATA_URL_LEN ? url : null;
  } catch {
    return null;
  }
}
