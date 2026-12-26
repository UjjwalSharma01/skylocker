import express, { type NextFunction, type Request, type Response, type Router } from "express";
import type { DatabaseSync } from "node:sqlite";
import type { AppConfig } from "./config.js";
import { requireAuth } from "./auth.js";
import { deleteFileSafely } from "./deleteFile.js";

function requireOwner(req: Request, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== "owner") {
    res.status(403).json({ error: "Owner access required." });
    return;
  }
  next();
}

export function createAdminRouter(db: DatabaseSync, config: AppConfig): Router {
  const router = express.Router();
  const auth = requireAuth(db);

  router.get("/admin/overview", auth, requireOwner, (_req, res) => {
    const users = db
      .prepare(
        `SELECT u.id, u.email, u.role, u.quota_bytes AS quotaBytes, u.blocked, u.created_at AS createdAt,
                COALESCE((
                  SELECT SUM(p.size)
                  FROM files f
                  JOIN parts p ON p.file_id = f.id
                  WHERE f.user_id = u.id AND f.status = 'saved'
                ), 0) AS usedBytes,
                (
                  SELECT COUNT(DISTINCT f.id)
                  FROM files f
                  JOIN parts p ON p.file_id = f.id
                  WHERE f.user_id = u.id AND f.status = 'saved'
                ) AS fileCount
         FROM users u
         ORDER BY u.created_at ASC`,
      )
      .all();

    const files = db
      .prepare(
        `SELECT f.id, f.name, SUM(p.size) AS size, f.status,
                f.share_blocked AS shareBlocked, f.created_at AS createdAt, u.email AS ownerEmail
         FROM files f
         JOIN parts p ON p.file_id = f.id
         JOIN users u ON u.id = f.user_id
         WHERE f.status IN ('saved', 'deleting')
         GROUP BY f.id
         ORDER BY f.created_at DESC`,
      )
      .all();

    const reports = db
      .prepare(
        `SELECT r.id, r.reason, r.created_at AS createdAt,
                f.id AS fileId, f.name AS fileName, u.email AS ownerEmail
         FROM reports r
         JOIN shares s ON s.token_hash = r.share_token_hash
         JOIN files f ON f.id = s.file_id
         JOIN users u ON u.id = f.user_id
         ORDER BY r.created_at DESC`,
      )
      .all();

    res.json({ users, files, reports });
  });

  router.patch("/admin/users/:id/block", auth, requireOwner, (req, res) => {
    const targetId = Number(req.params.id);
    const blocked = Boolean(req.body?.blocked);

    if (!Number.isInteger(targetId) || targetId <= 0) {
      res.status(400).json({ error: "Invalid user ID." });
      return;
    }
    if (targetId === req.user!.id) {
      res.status(400).json({ error: "You cannot block your own owner account." });
      return;
    }

    const row = db
      .prepare("SELECT id FROM users WHERE id = ?")
      .get(targetId) as { id: number } | undefined;
    if (!row) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    db.exec("BEGIN IMMEDIATE");
    db.prepare("UPDATE users SET blocked = ? WHERE id = ?").run(blocked ? 1 : 0, targetId);
    if (blocked) {
      db.prepare("DELETE FROM sessions WHERE user_id = ?").run(targetId);
    }
    db.exec("COMMIT");

    res.json({ ok: true, id: targetId, blocked });
  });

  // Owner clears the report hold so a reviewed file can be shared again.
  router.patch("/admin/files/:id/review", auth, requireOwner, (req, res) => {
    const fileId = Number(req.params.id);
    if (!Number.isInteger(fileId) || fileId <= 0) {
      res.status(400).json({ error: "Invalid file ID." });
      return;
    }

    const result = db
      .prepare("UPDATE files SET share_blocked = 0 WHERE id = ?")
      .run(fileId);
    if (Number(result.changes) === 0) {
      res.status(404).json({ error: "File not found." });
      return;
    }
    res.json({ ok: true, id: fileId, shareBlocked: false });
  });

  router.delete("/admin/files/:id", auth, requireOwner, async (req, res) => {
    const fileId = Number(req.params.id);
    if (!Number.isInteger(fileId) || fileId <= 0) {
      res.status(400).json({ error: "Invalid file ID." });
      return;
    }

    try {
      const outcome = await deleteFileSafely(db, config, fileId, null);
      if (outcome === "not_found") {
        res.status(404).json({ error: "File not found." });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      console.error("[admin delete] error:", err instanceof Error ? err.message : err);
      res.status(502).json({
        error: "File shares were revoked and deletion started, but Telegram failed. Safe to retry delete.",
      });
    }
  });

  return router;
}
