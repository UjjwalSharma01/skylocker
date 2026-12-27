import "./logRedact.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { loadConfig } from "./config.js";
import { openDatabase } from "./db.js";
import {
  clearSessionCookie,
  createRateLimiter,
  createSession,
  deleteSession,
  getSessionUser,
  hashPassword,
  setSessionCookie,
  sha256Hex,
  verifyPassword,
} from "./auth.js";
import {
  cleanupExpiredFiles,
  cleanupExpiredUploads,
  createFilesRouter,
} from "./files.js";
import { createSharesRouter } from "./shares.js";
import { createAdminRouter } from "./admin.js";
import { issueAndSendOtp, verifyOtpCode } from "./emailOtp.js";
import { runDatabaseBackup } from "./backup.js";
import { retryPendingDeletes } from "./deleteFile.js";

// Refuse to start if any required secret is missing.
const config = loadConfig();
const db = openDatabase(config.dataDir);

const app = express();
app.disable("x-powered-by");
if (process.env.NODE_ENV === "production") {
  // Trust Caddy reverse proxy so req.secure and req.ip reflect the real HTTPS visitor.
  app.set("trust proxy", 1);
}
app.use(express.json({ limit: "64kb" }));

// Browser security headers (aligned with client-side-security guidance).
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; frame-src 'self' blob:; font-src 'self'; connect-src 'self' wss://*.web.telegram.org; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  );
  next();
});

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 20,
  message: "Too many attempts. Please wait a few minutes and try again.",
});

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/api/auth/me", (req, res) => {
  const found = getSessionUser(db, req);
  if (!found) {
    res.status(401).json({ error: "Not signed in." });
    return;
  }
  res.json({
    user: {
      id: found.user.id,
      email: found.user.email,
      role: found.user.role,
      quotaBytes: found.user.quota_bytes,
    },
  });
});

app.post("/api/auth/signup", authLimiter, async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const inviteCode =
    typeof req.body?.inviteCode === "string" ? req.body.inviteCode.trim() : "";
  const acceptedTerms = req.body?.acceptedTerms === true;

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    res.status(400).json({ error: "Please enter a valid email address." });
    return;
  }
  if (password.length < 10) {
    res.status(400).json({ error: "Password must be at least 10 characters long." });
    return;
  }
  if (!acceptedTerms) {
    res.status(400).json({
      error: "You must accept the Terms of Service and Privacy Policy to create an account.",
    });
    return;
  }

  const passwordHash = await hashPassword(password);

  try {
    db.exec("BEGIN IMMEDIATE");

    let codeHash: string | null = null;
    if (inviteCode) {
      codeHash = sha256Hex(inviteCode);
      const invite = db
        .prepare("SELECT code_hash, used_by FROM invites WHERE code_hash = ?")
        .get(codeHash) as { code_hash: string; used_by: number | null } | undefined;

      if (!invite || invite.used_by !== null) {
        db.exec("ROLLBACK");
        res.status(400).json({ error: "This invite code is invalid or has already been used." });
        return;
      }
    }

    const existing = db
      .prepare("SELECT id FROM users WHERE email = ?")
      .get(email) as { id: number } | undefined;

    if (existing) {
      db.exec("ROLLBACK");
      res.status(409).json({ error: "An account with this email already exists." });
      return;
    }

    // If OWNER_EMAIL is set in .env, ONLY that email gets the owner role (even if someone else signs up first).
    // Otherwise, fall back to the first account created becoming the owner.
    let role: "owner" | "user";
    if (config.ownerEmail) {
      role = email === config.ownerEmail ? "owner" : "user";
    } else {
      const countRow = db
        .prepare("SELECT COUNT(*) as count FROM users")
        .get() as { count: number };
      role = countRow.count === 0 ? "owner" : "user";
    }
    const now = Date.now();

    const requireEmailOtp = Boolean(config.resendApiKey) && email !== config.ownerEmail;
    const emailVerified = requireEmailOtp ? 0 : 1;

    const inserted = db
      .prepare(
        "INSERT INTO users (email, password_hash, role, email_verified, terms_accepted_at, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(email, passwordHash, role, emailVerified, now, now);
    const userId = Number(inserted.lastInsertRowid);

    if (codeHash) {
      db.prepare(
        "UPDATE invites SET used_by = ?, used_at = ? WHERE code_hash = ?",
      ).run(userId, now, codeHash);
    }

    const createdUser = db
      .prepare("SELECT quota_bytes FROM users WHERE id = ?")
      .get(userId) as { quota_bytes: number };

    db.exec("COMMIT");

    if (requireEmailOtp) {
      await issueAndSendOtp(db, config, email);
      res.status(201).json({ requiresOtp: true, email });
      return;
    }

    const session = createSession(db, userId);
    setSessionCookie(req, res, session.token);

    res.status(201).json({
      user: {
        id: userId,
        email,
        role,
        quotaBytes: Number(createdUser.quota_bytes),
      },
    });
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // Ignore rollback errors if transaction already ended.
    }
    console.error("[auth] signup error:", err instanceof Error ? err.message : err);
    res.status(500).json({ error: "Could not create account. Please try again." });
  }
});

app.post("/api/auth/login", authLimiter, async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";

  if (!email || !password) {
    res.status(400).json({ error: "Please enter both email and password." });
    return;
  }

  const row = db
    .prepare(
      "SELECT id, email, password_hash, role, quota_bytes, blocked, email_verified FROM users WHERE email = ?",
    )
    .get(email) as
    | {
        id: number;
        email: string;
        password_hash: string;
        role: "owner" | "user";
        quota_bytes: number;
        blocked: number;
        email_verified: number;
      }
    | undefined;

  if (!row) {
    res.status(401).json({ error: "Wrong email or password." });
    return;
  }

  const valid = await verifyPassword(password, row.password_hash);
  if (!valid) {
    res.status(401).json({ error: "Wrong email or password." });
    return;
  }

  if (row.blocked) {
    res.status(403).json({ error: "This account has been blocked by the owner." });
    return;
  }

  if (config.resendApiKey && !row.email_verified && row.role !== "owner") {
    try {
      await issueAndSendOtp(db, config, row.email, { enforceCooldown: true });
    } catch {
      // Even if on cooldown, still prompt for the existing valid OTP.
    }
    res.json({ requiresOtp: true, email: row.email });
    return;
  }

  const session = createSession(db, row.id);
  setSessionCookie(req, res, session.token);

  res.json({
    user: {
      id: row.id,
      email: row.email,
      role: row.role,
      quotaBytes: row.quota_bytes,
    },
  });
});

app.post("/api/auth/verify-otp", authLimiter, (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";

  if (!email || !code) {
    res.status(400).json({ error: "Please enter your email and 6-digit code." });
    return;
  }

  const row = db
    .prepare("SELECT id, email, role, quota_bytes, blocked FROM users WHERE email = ?")
    .get(email) as
    | { id: number; email: string; role: "owner" | "user"; quota_bytes: number; blocked: number }
    | undefined;

  if (!row) {
    res.status(400).json({ error: "Invalid verification request." });
    return;
  }
  if (row.blocked) {
    res.status(403).json({ error: "This account has been blocked by the owner." });
    return;
  }

  const result = verifyOtpCode(db, email, code);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  db.prepare("UPDATE users SET email_verified = 1 WHERE id = ?").run(row.id);

  const session = createSession(db, row.id);
  setSessionCookie(req, res, session.token);

  res.json({
    user: {
      id: row.id,
      email: row.email,
      role: row.role,
      quotaBytes: row.quota_bytes,
    },
  });
});

app.post("/api/auth/resend-otp", authLimiter, async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (!email || !config.resendApiKey) {
    res.status(400).json({ error: "Cannot resend code right now." });
    return;
  }

  const row = db
    .prepare("SELECT id, email_verified, blocked FROM users WHERE email = ?")
    .get(email) as { id: number; email_verified: number; blocked: number } | undefined;

  if (!row || row.blocked || row.email_verified) {
    // Always return neutral response so callers can't enumerate accounts.
    res.json({ ok: true });
    return;
  }

  try {
    const sent = await issueAndSendOtp(db, config, email, { enforceCooldown: true });
    if (!sent.ok) {
      res.status(429).json({
        error: `Please wait ${sent.retryAfterSec}s before requesting a new code.`,
      });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Could not resend verification code.",
    });
  }
});

app.post("/api/auth/change-password", authLimiter, async (req, res) => {
  const found = getSessionUser(db, req);
  if (!found) {
    res.status(401).json({ error: "Not signed in." });
    return;
  }

  const currentPassword =
    typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
  const newPassword =
    typeof req.body?.newPassword === "string" ? req.body.newPassword : "";

  if (!currentPassword || !newPassword) {
    res.status(400).json({ error: "Enter both your current and new password." });
    return;
  }
  if (newPassword.length < 10) {
    res.status(400).json({ error: "New password must be at least 10 characters long." });
    return;
  }
  if (currentPassword === newPassword) {
    res.status(400).json({ error: "New password must be different from your current password." });
    return;
  }

  const row = db
    .prepare("SELECT password_hash FROM users WHERE id = ?")
    .get(found.user.id) as { password_hash: string } | undefined;

  if (!row) {
    res.status(404).json({ error: "Account not found." });
    return;
  }

  const valid = await verifyPassword(currentPassword, row.password_hash);
  if (!valid) {
    res.status(401).json({ error: "Current password is incorrect." });
    return;
  }

  const newHash = await hashPassword(newPassword);
  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(newHash, found.user.id);
  // Sign out other devices/sessions while keeping this current session active.
  db.prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?").run(
    found.user.id,
    found.tokenHash,
  );

  res.json({ ok: true });
});

app.post("/api/auth/logout", (req, res) => {
  const found = getSessionUser(db, req);
  if (found) {
    deleteSession(db, found.tokenHash);
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.use("/api", createFilesRouter(db, config));
app.use("/api", createSharesRouter(db, config));
app.use("/api", createAdminRouter(db, config));

// Serve the built React frontend when web/dist exists (single-process production deploy).
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webDistDir = path.resolve(__dirname, "../../web/dist");
if (fs.existsSync(webDistDir)) {
  app.use(
    express.static(webDistDir, {
      setHeaders(res, filePath) {
        if (filePath.endsWith(".html")) {
          res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
        }
      },
    }),
  );
  app.get(/^(?!\/api\/).*/, (_req, res) => {
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.sendFile(path.join(webDistDir, "index.html"));
  });
}

const tmpUploadsDir = path.join(config.tmpDir, "uploads");
void cleanupExpiredUploads(db, tmpUploadsDir);
void cleanupExpiredFiles(db, config);
void retryPendingDeletes(db, config);
const cleanupTimer = setInterval(() => {
  void cleanupExpiredUploads(db, tmpUploadsDir);
  void cleanupExpiredFiles(db, config);
  void retryPendingDeletes(db, config);
}, 60 * 60 * 1000);
cleanupTimer.unref();

// Daily encrypted SQLite backup sent to BACKUP_CHANNEL_ID.
const DAY_MS = 24 * 60 * 60 * 1000;
const backupTimer = setInterval(() => {
  void runDatabaseBackup(db, config)
    .then((result) => {
      console.log(
        `[backup] Daily encrypted backup uploaded (message #${result.messageId}, ${result.sizeBytes} bytes).`,
      );
    })
    .catch((err) => {
      console.error(
        "[backup] Daily backup failed:",
        err instanceof Error ? err.message : err,
      );
    });
}, DAY_MS);
backupTimer.unref();

app.listen(config.port, () => {
  console.log(`SkyLocker server listening on http://localhost:${config.port}`);
});
