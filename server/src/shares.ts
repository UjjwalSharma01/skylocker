import crypto from "node:crypto";
import express, { type Router } from "express";
import type { DatabaseSync } from "node:sqlite";
import type { AppConfig } from "./config.js";
import { createRateLimiter, requireAuth, sha256Hex } from "./auth.js";
import { parseSingleRange, streamTelegramFile } from "./streamDownload.js";

export function createSharesRouter(db: DatabaseSync, config: AppConfig): Router {
  const router = express.Router();
  const auth = requireAuth(db);

  const shareCreateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 60,
    message: "Too many share link requests. Please wait a few minutes.",
  });

  const shareAccessLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 120,
    message: "Too many share requests. Please wait a few minutes.",
  });

  const reportLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 20,
    message: "Too many reports from this address. Please wait a few minutes.",
  });

  router.post("/files/:id/shares", auth, shareCreateLimiter, (req, res) => {
    const user = req.user!;
    const fileId = Number(req.params.id);
    if (!Number.isInteger(fileId) || fileId <= 0) {
      res.status(400).json({ error: "Invalid file ID." });
      return;
    }

    const fileRow = db
      .prepare("SELECT id, name FROM files WHERE id = ? AND user_id = ? AND status = 'saved'")
      .get(fileId, user.id) as { id: number; name: string } | undefined;
    if (!fileRow) {
      res.status(404).json({ error: "File not found." });
      return;
    }

    const expiresHours = Number(req.body?.expiresHours ?? 24);
    if (!Number.isFinite(expiresHours) || expiresHours <= 0 || expiresHours > 24 * 30) {
      res.status(400).json({ error: "Expiry must be between 1 hour and 30 days." });
      return;
    }

    let maxDownloads: number | null = null;
    if (req.body?.maxDownloads !== undefined && req.body?.maxDownloads !== null && req.body?.maxDownloads !== "") {
      const parsed = Number(req.body.maxDownloads);
      if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 10000) {
        res.status(400).json({ error: "Download limit must be a whole number between 1 and 10000." });
        return;
      }
      maxDownloads = parsed;
    }

    const token = crypto.randomBytes(32).toString("base64url");
    const tokenHash = sha256Hex(token);
    const now = Date.now();
    const expiresAt = now + Math.round(expiresHours * 60 * 60 * 1000);

    db.prepare(
      `INSERT INTO shares (token_hash, file_id, expires_at, max_downloads, download_count, revoked, created_at)
       VALUES (?, ?, ?, ?, 0, 0, ?)`,
    ).run(tokenHash, fileId, expiresAt, maxDownloads, now);

    res.status(201).json({
      share: {
        token,
        urlPath: `/s/${token}`,
        fileId,
        fileName: fileRow.name,
        expiresAt,
        maxDownloads,
      },
    });
  });

  router.get("/files/:id/shares", auth, (req, res) => {
    const user = req.user!;
    const fileId = Number(req.params.id);
    if (!Number.isInteger(fileId) || fileId <= 0) {
      res.status(400).json({ error: "Invalid file ID." });
      return;
    }

    const fileRow = db
      .prepare("SELECT id FROM files WHERE id = ? AND user_id = ?")
      .get(fileId, user.id) as { id: number } | undefined;
    if (!fileRow) {
      res.status(404).json({ error: "File not found." });
      return;
    }

    const rows = db
      .prepare(
        `SELECT token_hash AS tokenHash, expires_at AS expiresAt, max_downloads AS maxDownloads,
                download_count AS downloadCount, revoked, created_at AS createdAt
         FROM shares
         WHERE file_id = ?
         ORDER BY created_at DESC`,
      )
      .all(fileId) as Array<{
      tokenHash: string;
      expiresAt: number;
      maxDownloads: number | null;
      downloadCount: number;
      revoked: number;
      createdAt: number;
    }>;

    const now = Date.now();
    res.json({
      shares: rows.map((r) => ({
        id: r.tokenHash.slice(0, 16),
        expiresAt: r.expiresAt,
        maxDownloads: r.maxDownloads,
        downloadCount: r.downloadCount,
        revoked: Boolean(r.revoked),
        expired: r.expiresAt <= now,
        createdAt: r.createdAt,
      })),
    });
  });

  router.delete("/files/:id/shares/:prefix", auth, (req, res) => {
    const user = req.user!;
    const fileId = Number(req.params.id);
    const prefix = String(req.params.prefix);
    if (!Number.isInteger(fileId) || fileId <= 0 || !/^[a-f0-9]{16}$/.test(prefix)) {
      res.status(400).json({ error: "Invalid share reference." });
      return;
    }

    const fileRow = db
      .prepare("SELECT id FROM files WHERE id = ? AND user_id = ?")
      .get(fileId, user.id) as { id: number } | undefined;
    if (!fileRow) {
      res.status(404).json({ error: "File not found." });
      return;
    }

    db.prepare(
      "UPDATE shares SET revoked = 1 WHERE file_id = ? AND token_hash LIKE ?",
    ).run(fileId, `${prefix}%`);
    res.json({ ok: true });
  });

  router.get("/shares/:token", shareAccessLimiter, (req, res) => {
    const token = String(req.params.token);
    if (!token || token.length < 32) {
      res.status(404).json({ error: "Share link not found." });
      return;
    }

    const tokenHash = sha256Hex(token);
    const row = db
      .prepare(
        `SELECT s.expires_at, s.max_downloads, s.download_count, s.revoked,
                f.name, COALESCE(SUM(p.size), 0) AS size
         FROM shares s
         JOIN files f ON f.id = s.file_id
         JOIN parts p ON p.file_id = f.id
         WHERE s.token_hash = ? AND f.status = 'saved'
         GROUP BY s.token_hash`,
      )
      .get(tokenHash) as
      | {
          expires_at: number;
          max_downloads: number | null;
          download_count: number;
          revoked: number;
          name: string;
          size: number;
        }
      | undefined;

    if (!row || row.revoked) {
      res.status(410).json({ error: "This share link is no longer active." });
      return;
    }
    if (row.expires_at <= Date.now()) {
      res.status(410).json({ error: "This share link has expired." });
      return;
    }
    if (row.max_downloads !== null && row.download_count >= row.max_downloads) {
      res.status(410).json({ error: "This share link has reached its download limit." });
      return;
    }

    res.json({
      file: {
        name: row.name,
        size: Number(row.size),
        expiresAt: row.expires_at,
        maxDownloads: row.max_downloads,
        downloadCount: row.download_count,
      },
    });
  });

  router.get("/shares/:token/download", shareAccessLimiter, async (req, res) => {
    const token = String(req.params.token);
    if (!token || token.length < 32) {
      res.status(404).json({ error: "Share link not found." });
      return;
    }

    const tokenHash = sha256Hex(token);
    const row = db
      .prepare(
        `SELECT s.file_id, s.expires_at, s.max_downloads, s.download_count, s.revoked,
                f.name, COALESCE(SUM(p.size), 0) AS size
         FROM shares s
         JOIN files f ON f.id = s.file_id
         JOIN parts p ON p.file_id = f.id
         WHERE s.token_hash = ? AND f.status = 'saved'
         GROUP BY s.token_hash`,
      )
      .get(tokenHash) as
      | {
          file_id: number;
          expires_at: number;
          max_downloads: number | null;
          download_count: number;
          revoked: number;
          name: string;
          size: number;
        }
      | undefined;

    if (!row || row.revoked || row.expires_at <= Date.now()) {
      res.status(410).json({ error: "This share link is no longer active." });
      return;
    }

    const totalSize = Number(row.size);
    const parsedRange = parseSingleRange(req.headers.range, totalSize);
    if (parsedRange === "invalid") {
      res.setHeader("Content-Range", `bytes */${totalSize}`);
      res.status(416).end();
      return;
    }

    const isFullStart = parsedRange === null || parsedRange.start === 0;
    const part = db
      .prepare(
        `SELECT main_message_id, backup_message_id
         FROM parts
         WHERE file_id = ?
         ORDER BY "index" ASC
         LIMIT 1`,
      )
      .get(row.file_id) as { main_message_id: number; backup_message_id: number } | undefined;

    if (!part) {
      res.status(404).json({ error: "File data is missing." });
      return;
    }

    // Reserve download slot atomically before streaming starts.
    if (isFullStart) {
      db.exec("BEGIN IMMEDIATE");
      const fresh = db
        .prepare("SELECT revoked, expires_at, max_downloads, download_count FROM shares WHERE token_hash = ?")
        .get(tokenHash) as {
          revoked: number;
          expires_at: number;
          max_downloads: number | null;
          download_count: number;
        } | undefined;

      if (!fresh || fresh.revoked || fresh.expires_at <= Date.now()) {
        db.exec("ROLLBACK");
        res.status(410).json({ error: "This share link is no longer active." });
        return;
      }
      if (fresh.max_downloads !== null && fresh.download_count >= fresh.max_downloads) {
        db.exec("ROLLBACK");
        res.status(410).json({ error: "This share link has reached its download limit." });
        return;
      }
      db.prepare("UPDATE shares SET download_count = download_count + 1 WHERE token_hash = ?").run(
        tokenHash,
      );
      db.exec("COMMIT");
    }

    await streamTelegramFile({
      req,
      res,
      config,
      fileName: row.name,
      totalSize,
      part,
      parsedRange,
    });
  });

  router.post("/shares/:token/report", reportLimiter, (req, res) => {
    const token = String(req.params.token);
    const reason =
      typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 500) : "";

    if (!token || token.length < 32) {
      res.status(404).json({ error: "Share link not found." });
      return;
    }
    if (!reason) {
      res.status(400).json({ error: "Please include a short reason for the report." });
      return;
    }

    const tokenHash = sha256Hex(token);
    const exists = db
      .prepare("SELECT token_hash FROM shares WHERE token_hash = ?")
      .get(tokenHash) as { token_hash: string } | undefined;
    if (!exists) {
      res.status(404).json({ error: "Share link not found." });
      return;
    }

    db.exec("BEGIN IMMEDIATE");
    db.prepare("UPDATE shares SET revoked = 1 WHERE token_hash = ?").run(tokenHash);
    db.prepare(
      "INSERT INTO reports (share_token_hash, reason, created_at) VALUES (?, ?, ?)",
    ).run(tokenHash, reason, Date.now());
    db.exec("COMMIT");

    res.json({ ok: true, message: "Thank you. This share link has been disabled immediately." });
  });

  return router;
}
