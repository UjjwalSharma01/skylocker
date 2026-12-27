import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { AppConfig } from "./config.js";
import { sha256Hex } from "./auth.js";

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_MS = 45 * 1000; // 45 seconds

function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

function hashOtp(email: string, code: string): string {
  return sha256Hex(`${email.trim().toLowerCase()}:${code.trim()}`);
}

export async function sendOtpEmail(
  config: AppConfig,
  toEmail: string,
  code: string,
): Promise<void> {
  if (!config.resendApiKey) {
    throw new Error("Email OTP is not configured (missing RESEND_API_KEY).");
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: config.emailFrom,
      to: [toEmail],
      subject: `${code} is your SkyLocker verification code`,
      text: `Your SkyLocker verification code is ${code}.\n\nThis code expires in 10 minutes. If you didn't request this, you can safely ignore this email.`,
      html: `
        <div style="font-family:Inter,Arial,sans-serif;background:#0B0B0B;color:#F2F2F2;padding:32px;border-radius:16px;max-width:440px;margin:0 auto;">
          <div style="height:2px;background:#0A66F5;margin-bottom:24px;border-radius:2px;"></div>
          <h2 style="margin:0 0 8px;font-size:20px;font-weight:600;color:#F2F2F2;">Verify your email</h2>
          <p style="margin:0 0 20px;font-size:14px;color:#9A9A9A;line-height:1.5;">
            Enter this 6-digit code in SkyLocker to verify your account:
          </p>
          <div style="background:#141414;border:1px solid #262626;border-radius:12px;padding:18px;text-align:center;font-size:28px;font-weight:700;letter-spacing:8px;color:#F2F2F2;">
            ${code}
          </div>
          <p style="margin:20px 0 0;font-size:12px;color:#7A7A7A;">
            Expires in 10 minutes. If you didn&rsquo;t sign up for SkyLocker, ignore this email.
          </p>
        </div>
      `,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    console.error("[emailOtp] Resend API error:", response.status, errText.slice(0, 300));
    throw new Error("Could not send verification email right now. Please try again.");
  }
}

export async function issueAndSendOtp(
  db: DatabaseSync,
  config: AppConfig,
  email: string,
  options?: { enforceCooldown?: boolean },
): Promise<{ ok: true } | { ok: false; retryAfterSec: number }> {
  const normalized = email.trim().toLowerCase();
  const now = Date.now();

  if (options?.enforceCooldown) {
    const existing = db
      .prepare("SELECT created_at FROM email_otps WHERE email = ?")
      .get(normalized) as { created_at: number } | undefined;
    if (existing) {
      const elapsed = now - existing.created_at;
      if (elapsed < OTP_RESEND_COOLDOWN_MS) {
        return {
          ok: false,
          retryAfterSec: Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000),
        };
      }
    }
  }

  const code = generateOtpCode();
  const codeHash = hashOtp(normalized, code);
  const expiresAt = now + OTP_TTL_MS;

  db.prepare(
    `INSERT INTO email_otps (email, code_hash, expires_at, attempts, created_at)
     VALUES (?, ?, ?, 0, ?)
     ON CONFLICT(email) DO UPDATE SET
       code_hash = excluded.code_hash,
       expires_at = excluded.expires_at,
       attempts = 0,
       created_at = excluded.created_at`,
  ).run(normalized, codeHash, expiresAt, now);

  await sendOtpEmail(config, normalized, code);
  return { ok: true };
}

export function verifyOtpCode(
  db: DatabaseSync,
  email: string,
  code: string,
): { ok: true } | { ok: false; error: string } {
  const normalized = email.trim().toLowerCase();
  const cleanCode = code.trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    return { ok: false, error: "Enter the 6-digit verification code." };
  }

  const row = db
    .prepare("SELECT code_hash, expires_at, attempts FROM email_otps WHERE email = ?")
    .get(normalized) as
    | { code_hash: string; expires_at: number; attempts: number }
    | undefined;

  if (!row) {
    return { ok: false, error: "No active code found. Request a new code." };
  }
  if (row.expires_at <= Date.now()) {
    db.prepare("DELETE FROM email_otps WHERE email = ?").run(normalized);
    return { ok: false, error: "This code has expired. Request a new code." };
  }
  if (row.attempts >= OTP_MAX_ATTEMPTS) {
    db.prepare("DELETE FROM email_otps WHERE email = ?").run(normalized);
    return { ok: false, error: "Too many wrong attempts. Request a new code." };
  }

  const candidateBuf = Buffer.from(hashOtp(normalized, cleanCode), "hex");
  const expectedBuf = Buffer.from(row.code_hash, "hex");
  const matches =
    candidateBuf.length === expectedBuf.length &&
    crypto.timingSafeEqual(candidateBuf, expectedBuf);

  if (!matches) {
    db.prepare("UPDATE email_otps SET attempts = attempts + 1 WHERE email = ?").run(normalized);
    const remaining = OTP_MAX_ATTEMPTS - (row.attempts + 1);
    return {
      ok: false,
      error:
        remaining > 0
          ? `Wrong code. ${remaining} ${remaining === 1 ? "attempt" : "attempts"} left.`
          : "Too many wrong attempts. Request a new code.",
    };
  }

  db.prepare("DELETE FROM email_otps WHERE email = ?").run(normalized);
  return { ok: true };
}
