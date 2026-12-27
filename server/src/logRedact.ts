import util from "node:util";

const SECRET_PATTERNS: Array<[RegExp, string]> = [
  // Telegram Bot API tokens in URLs (/bot<id>:<secret>/, URL-encoded or plain)
  [/bot\d{6,}(?::|%3A)[A-Za-z0-9_-]{20,}/gi, "bot<redacted>"],
  // Bare Telegram bot tokens (<id>:AA...)
  [/\b\d{6,}(?::|%3A)AA[A-Za-z0-9_-]{20,}/g, "<redacted-bot-token>"],
  // Authorization headers (Bearer, Basic, Bot, Token)
  [/(authorization['"]?\s*[:=]\s*['"]?)(?:(?:Bearer|Basic|Bot|Token)\s+)?[^\s'",}]+/gi, "$1<redacted>"],
  [/\b(Bearer\s+)[A-Za-z0-9._~+/=-]{12,}/gi, "$1<redacted>"],
  // Sensitive cookies (SkyLocker session, share unlock, resume grant)
  [/((?:skylocker_session|sl_session|sl_sa_[a-f0-9]+|sl_dl_[a-f0-9]+)\s*=\s*)[^;\s'"]+/gi, "$1<redacted>"],
  // Sensitive query string params
  [/([?&](?:token|access_token|download_token|key|api_key|sig|signature|grant|invite|code)=)[^&\s'"]+/gi, "$1<redacted>"],
  // JWT-shaped strings
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, "<redacted-jwt>"],
  // Labeled Telegram session strings or API hashes
  [/((?:sessionStr|session_string|telegram_session|apiHash|api_hash|botToken|bot_token)['"]?\s*[:=]\s*['"]?)[^\s'",}]{12,}/gi, "$1<redacted>"],
];

const ENV_SECRET_KEYS = [
  "API_HASH",
  "BOT_TOKEN",
  "SESSION_SECRET",
  "DB_BACKUP_KEY",
  "FILE_ENC_KEY",
] as const;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getExactEnvSecrets(): string[] {
  const values: string[] = [];
  for (const key of ENV_SECRET_KEYS) {
    const val = process.env[key]?.trim();
    if (val && val.length >= 12) {
      values.push(val);
    }
  }
  return values;
}

/**
 * Removes token-shaped secrets and loaded env secret values from any log string.
 */
export function redactSecrets(input: string): string {
  let out = input;
  for (const [pattern, replacement] of SECRET_PATTERNS) {
    out = out.replace(pattern, replacement);
  }
  for (const secret of getExactEnvSecrets()) {
    out = out.replace(new RegExp(escapeRegExp(secret), "g"), "<redacted-secret>");
  }
  return out;
}

export function formatSafeLog(args: unknown[]): string {
  return redactSecrets(util.format(...args));
}

let installed = false;

/**
 * Wraps console.{log,info,warn,error,debug} once so secrets never land in logs.
 * Safe to call repeatedly.
 */
export function installLogRedaction(): void {
  if (installed) return;
  installed = true;
  for (const level of ["log", "info", "warn", "error", "debug"] as const) {
    const original = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      original(formatSafeLog(args));
    };
  }
}

installLogRedaction();
