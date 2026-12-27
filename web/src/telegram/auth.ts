import type { TelegramClient } from "teleproto";
import {
  clearBrowserSessionStorage,
  clearLegacyBrowserCreds,
  createBrowserClient,
  getActiveClient,
  setActiveClient,
} from "./client.ts";

export interface BrowserApiCreds {
  apiId: number;
  apiHash: string;
}

/**
 * Reads Telegram API credentials from web/.env.local (VITE_API_ID / VITE_API_HASH).
 * Never stores or reads custom user-entered keys.
 */
export function getBundledApiCreds(): BrowserApiCreds | null {
  const rawId = import.meta.env.VITE_API_ID;
  const rawHash = import.meta.env.VITE_API_HASH;
  const apiId = Number(rawId);
  if (!Number.isInteger(apiId) || apiId <= 0 || !rawHash?.trim()) {
    return null;
  }
  return { apiId, apiHash: rawHash.trim() };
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
}): Promise<TelegramClient> {
  clearLegacyBrowserCreds();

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
      // Re-throw the real error instead of returning true (which teleproto turns into AUTH_USER_CANCEL).
      onError: async (err) => {
        throw err;
      },
    });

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

function tokenToBase64Url(token: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < token.length; i++) bin += String.fromCharCode(token[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Signs in directly from the browser using Telegram's QR login flow (auth.exportLoginToken).
 * Zero server involvement; supports optional 2FA password and cancellation via abortSignal.
 */
export async function signInBrowserWithQr(options: {
  apiId: number;
  apiHash: string;
  staySignedIn: boolean;
  abortSignal: AbortSignal;
  onQrUrl: (url: string) => void;
  password: (hint?: string) => Promise<string>;
}): Promise<TelegramClient> {
  clearLegacyBrowserCreds();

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
    await client.connect();
    await client.signInUserWithQrCode(
      { apiId: options.apiId, apiHash: options.apiHash },
      {
        abortSignal: options.abortSignal,
        qrCode: async (code) => {
          const url = `tg://login?token=${tokenToBase64Url(code.token)}`;
          options.onQrUrl(url);
        },
        password: async (hint) => options.password(hint),
        onError: async (err) => {
          throw err;
        },
      },
    );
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
  clearLegacyBrowserCreds();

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
  try {
    localStorage.removeItem("skylocker_tg_drive_channel_id");
  } catch {
    // ignore
  }
}
