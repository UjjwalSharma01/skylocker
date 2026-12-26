import type { TelegramClient } from "teleproto";
import {
  BROWSER_CREDS_KEY,
  clearBrowserSessionStorage,
  createBrowserClient,
  getActiveClient,
  setActiveClient,
} from "./client.ts";

export interface BrowserApiCreds {
  apiId: number;
  apiHash: string;
}

export function getBundledApiCreds(): BrowserApiCreds | null {
  const rawId = import.meta.env.VITE_API_ID;
  const rawHash = import.meta.env.VITE_API_HASH;
  const apiId = Number(rawId);
  if (!Number.isInteger(apiId) || apiId <= 0 || !rawHash?.trim()) {
    return null;
  }
  return { apiId, apiHash: rawHash.trim() };
}

export async function fetchServerPublicApiCreds(): Promise<BrowserApiCreds | null> {
  try {
    const res = await fetch("/api/public-config", { credentials: "same-origin" });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<BrowserApiCreds>;
    if (
      typeof data.apiId === "number" &&
      Number.isInteger(data.apiId) &&
      data.apiId > 0 &&
      typeof data.apiHash === "string" &&
      data.apiHash.trim()
    ) {
      return { apiId: data.apiId, apiHash: data.apiHash.trim() };
    }
  } catch {
    // ignore
  }
  return null;
}

export function getSavedUserApiCreds(): BrowserApiCreds | null {
  try {
    const raw = localStorage.getItem(BROWSER_CREDS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BrowserApiCreds>;
    if (
      typeof parsed.apiId === "number" &&
      Number.isInteger(parsed.apiId) &&
      parsed.apiId > 0 &&
      typeof parsed.apiHash === "string" &&
      parsed.apiHash.trim()
    ) {
      return { apiId: parsed.apiId, apiHash: parsed.apiHash.trim() };
    }
  } catch {
    // ignore
  }
  return null;
}

export interface BrowserLoginCallbacks {
  phoneNumber: () => Promise<string>;
  phoneCode: (deliveryHint?: string) => Promise<string>;
  password: (hint?: string) => Promise<string>;
  emailAddress: () => Promise<string>;
  emailVerification: () => Promise<string>;
}

/**
 * Signs in directly from the browser to Telegram over WebSockets.
 * Phone number, code, 2FA password, and session never touch any SkyLocker server.
 */
export async function signInBrowser(options: {
  apiId: number;
  apiHash: string;
  staySignedIn: boolean;
  callbacks: BrowserLoginCallbacks;
  saveCustomCreds?: boolean;
}): Promise<TelegramClient> {
  const existing = getActiveClient();
  if (existing) {
    try {
      await existing.disconnect();
    } catch {
      // ignore
    }
    setActiveClient(null);
  }

  const client = createBrowserClient({
    apiId: options.apiId,
    apiHash: options.apiHash,
    staySignedIn: options.staySignedIn,
  });

  try {
    await client.start({
      phoneNumber: options.callbacks.phoneNumber,
      phoneCode: async (_isCodeViaApp, info) =>
        options.callbacks.phoneCode(info?.type),
      password: async (hint) => options.callbacks.password(hint),
      emailAddress: options.callbacks.emailAddress,
      emailVerification: options.callbacks.emailVerification,
      reCaptchaCallback: async () => {
        throw new Error(
          "Telegram requested a reCAPTCHA check. SkyLocker does not load third-party scripts, so please try again later or from a different network.",
        );
      },
      onError: async () => true,
    });

    if (options.staySignedIn && options.saveCustomCreds) {
      try {
        localStorage.setItem(
          BROWSER_CREDS_KEY,
          JSON.stringify({ apiId: options.apiId, apiHash: options.apiHash }),
        );
      } catch {
        // ignore
      }
    }

    setActiveClient(client);
    return client;
  } catch (err) {
    try {
      await client.destroy();
    } catch {
      // ignore
    }
    throw err;
  }
}

/**
 * Resumes a previously saved browser session (StoreSession in localStorage).
 */
export async function resumeBrowserSession(creds: BrowserApiCreds): Promise<TelegramClient> {
  const client = createBrowserClient({
    apiId: creds.apiId,
    apiHash: creds.apiHash,
    staySignedIn: true,
  });

  try {
    await client.connect();
    const authorized = await client.isUserAuthorized();
    if (!authorized) {
      await client.destroy();
      clearBrowserSessionStorage();
      throw new Error("Saved session expired. Please sign in again.");
    }
    setActiveClient(client);
    return client;
  } catch (err) {
    try {
      await client.destroy();
    } catch {
      // ignore
    }
    throw err;
  }
}

/**
 * Revokes the authorization on Telegram's Devices list AND clears browser storage.
 */
export async function logOutBrowser(): Promise<void> {
  const client = getActiveClient();
  if (client) {
    try {
      await client.logOut();
    } catch {
      // Even if Telegram is unreachable, still clear local state below.
    }
    try {
      await client.destroy();
    } catch {
      // ignore
    }
    setActiveClient(null);
  }
  clearBrowserSessionStorage();
}
