import express, { type NextFunction, type Request, type Response, type Router } from "express";
import type { DatabaseSync } from "node:sqlite";
import type { AppConfig } from "./config.js";
import { requireAuth } from "./auth.js";
import { getSharedBotClient, withFloodWaitOnce } from "./telegram/client.js";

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
        `SELECT f.id, f.name, SUM(p.size) AS size, f.status, f.created_at AS createdAt, u.email AS ownerEmail
         FROM files f
         JOIN parts p ON p.file_id = f.id
         JOIN users u ON u.id = f.user_id
         WHERE f.status = 'saved'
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

  router.delete("/admin/files/:id", auth, requireOwner, async (req, res) => {
    const fileId = Number(req.params.id);
    if (!Number.isInteger(fileId) || fileId <= 0) {
      res.status(400).json({ error: "Invalid file ID." });
      return;
    }

    const fileRow = db
      .prepare("SELECT id FROM files WHERE id = ?")
      .get(fileId) as { id: number } | undefined;
    if (!fileRow) {
      res.status(404).json({ error: "File not found." });
      return;
    }

    const parts = db
      .prepare("SELECT main_message_id, backup_message_id FROM parts WHERE file_id = ?")
      .all(fileId) as Array<{ main_message_id: number; backup_message_id: number }>;

    try {
      const mainIds = parts.map((p) => p.main_message_id);
      const backupIds = parts.map((p) => p.backup_message_id);

      if (mainIds.length > 0 || backupIds.length > 0) {
        const client = await getSharedBotClient(config);
        if (mainIds.length > 0) {
          await withFloodWaitOnce("admin delete main", () =>
            client.deleteMessages(config.mainChannelId, mainIds, { revoke: true }),
          );
        }
        if (backupIds.length > 0) {
          await withFloodWaitOnce("admin delete backup", () =>
            client.deleteMessages(config.backupChannelId, backupIds, { revoke: true }),
          );
        }
      }

      db.exec("BEGIN IMMEDIATE");
      db.prepare("UPDATE shares SET revoked = 1 WHERE file_id = ?").run(fileId);
      db.prepare("DELETE FROM files WHERE id = ?").run(fileId);
      db.exec("COMMIT");

      res.json({ ok: true });
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // ignore
      }
      console.error("[admin delete] error:", err instanceof Error ? err.message : err);
      res.status(502).json({ error: "Could not delete file from Telegram." });
    }
  });

  return router;
}
