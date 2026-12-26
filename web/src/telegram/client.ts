import { TelegramClient, Logger } from "teleproto";
import { MemorySession, StoreSession } from "teleproto/sessions";
import { LogLevel } from "teleproto/extensions/Logger";
import { FloodWaitError } from "teleproto/errors";

export const BROWSER_SESSION_NAME = "skylocker_browser";
const LEGACY_BROWSER_CREDS_KEY = "skylocker_browser_creds";

/** Removes the deprecated custom API-keys entry from earlier builds. */
export function clearLegacyBrowserCreds(): void {
  try {
    localStorage.removeItem(LEGACY_BROWSER_CREDS_KEY);
  } catch {
    // Ignore storage access errors.
  }
}

let activeClient: TelegramClient | null = null;

export function getActiveClient(): TelegramClient | null {
  return activeClient;
}

export function setActiveClient(client: TelegramClient | null): void {
  activeClient = client;
}

export function hasStoredBrowserSession(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(`${BROWSER_SESSION_NAME}:`)) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

export function clearBrowserSessionStorage(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(`${BROWSER_SESSION_NAME}:`)) {
        keys.push(key);
      }
    }
    for (const key of keys) {
      localStorage.removeItem(key);
    }
    localStorage.removeItem(LEGACY_BROWSER_CREDS_KEY);
    localStorage.removeItem("skylocker_tg_manifest_cache");
    sessionStorage.removeItem("skylocker_vault_enabled");
    sessionStorage.removeItem("skylocker_vault_passphrase");
  } catch {
    // Ignore storage access errors.
  }
}

export function createBrowserClient(options: {
  apiId: number;
  apiHash: string;
  staySignedIn: boolean;
}): TelegramClient {
  const session = options.staySignedIn
    ? new StoreSession(BROWSER_SESSION_NAME)
    : new MemorySession();

  const logger = new Logger(LogLevel.NONE);

  // - floodSleepThreshold: 0 so FloodWaitError surfaces directly to the UI.
  // - cdnSupported: false because teleproto's browser DcAddressBook.cdn() returns raw IPs.
  return new TelegramClient(session, options.apiId, options.apiHash, {
    connectionRetries: 5,
    floodSleepThreshold: 0,
    baseLogger: logger,
    downloadPool: {
      cdnSupported: false,
    },
  });
}

/**
 * Runs a single Telegram call. If Telegram responds with FloodWaitError,
 * reports the wait countdown to the UI and waits once (no retry loop).
 */
export async function withFloodWaitCountdown<T>(
  onWait: ((secondsLeft: number) => void) | undefined,
  signal: AbortSignal | undefined,
  fn: () => Promise<T>,
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!(err instanceof FloodWaitError)) throw err;
    let remaining = Math.max(1, err.seconds);
    onWait?.(remaining);

    while (remaining > 0) {
      if (signal?.aborted) {
        throw new DOMException("Canceled during flood wait", "AbortError");
      }
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, 1000);
        signal?.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            reject(new DOMException("Canceled during flood wait", "AbortError"));
          },
          { once: true },
        );
      });
      remaining--;
      onWait?.(remaining);
    }

    return await fn();
  }
}
