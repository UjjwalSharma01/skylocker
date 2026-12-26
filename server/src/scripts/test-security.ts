import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import express from "express";
import { openDatabase } from "../db.js";
import { createSession, SESSION_COOKIE_NAME } from "../auth.js";
import { createFilesRouter } from "../files.js";
import { createSharesRouter } from "../shares.js";
import { createAdminRouter } from "../admin.js";
import { deleteFileSafely, retryPendingDeletes } from "../deleteFile.js";
import type { AppConfig } from "../config.js";

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sl-sec-"));
  const db = openDatabase(tmp);
  const config: AppConfig = {
    apiId: 1,
    apiHash: "x",
    botToken: "x",
    mainChannelId: "-1001",
    backupChannelId: "-1002",
    sessionSecret: "test-session-secret-for-security-suite",
    dbBackupKey: "test-backup-key",
    port: 0,
    dataDir: tmp,
    tmpDir: path.join(tmp, "tmp"),
  };

  const app = express();
  app.use(express.json());
  app.use("/api", createFilesRouter(db, config));
  app.use("/api", createSharesRouter(db, config));
  app.use("/api", createAdminRouter(db, config));

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("Could not bind test port.");
  const base = `http://127.0.0.1:${addr.port}`;

  const req = async (
    method: string,
    p: string,
    headers: Record<string, string> = {},
    body?: unknown,
  ) => {
    const r = await fetch(base + p, {
      method,
      headers: {
        ...headers,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await r.text();
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      // non-JSON
    }
    return { status: r.status, headers: r.headers, json, text };
  };

  try {
    const now = Date.now();
    const aliceId = Number(
      db
        .prepare("INSERT INTO users (email, password_hash, role, created_at) VALUES (?, ?, ?, ?)")
        .run("alice@example.com", "h", "owner", now).lastInsertRowid,
    );
    const bobId = Number(
      db
        .prepare("INSERT INTO users (email, password_hash, role, created_at) VALUES (?, ?, ?, ?)")
        .run("bob@example.com", "h", "user", now).lastInsertRowid,
    );

    const cookieAlice = `${SESSION_COOKIE_NAME}=${createSession(db, aliceId).token}`;
    const cookieBob = `${SESSION_COOKIE_NAME}=${createSession(db, bobId).token}`;

    const folderAlice = Number(
      db
        .prepare("INSERT INTO folders (user_id, name, created_at) VALUES (?, ?, ?)")
        .run(aliceId, "AliceDocs", now).lastInsertRowid,
    );
    const fileAlice = Number(
      db
        .prepare(
          "INSERT INTO files (user_id, folder_id, name, size, status, created_at) VALUES (?, ?, ?, 1024, 'saved', ?)",
        )
        .run(aliceId, folderAlice, "alice.bin", now).lastInsertRowid,
    );
    db.prepare(
      "INSERT INTO parts (file_id, [index], main_message_id, backup_message_id, size) VALUES (?, 0, 100, 200, 1024)",
    ).run(fileAlice);

    const folderBob = Number(
      db
        .prepare("INSERT INTO folders (user_id, name, created_at) VALUES (?, ?, ?)")
        .run(bobId, "BobDocs", now).lastInsertRowid,
    );
    const fileBob = Number(
      db
        .prepare(
          "INSERT INTO files (user_id, folder_id, name, size, status, created_at) VALUES (?, ?, ?, 2048, 'saved', ?)",
        )
        .run(bobId, folderBob, "bob.bin", now).lastInsertRowid,
    );
    db.prepare(
      "INSERT INTO parts (file_id, [index], main_message_id, backup_message_id, size) VALUES (?, 0, 101, 201, 2048)",
    ).run(fileBob);

    // TEST 1: Share download limit enforced on Range requests starting after byte 0
    const shareRes = await req(
      "POST",
      `/api/files/${fileAlice}/shares`,
      { Cookie: cookieAlice },
      { expiresHours: 24, maxDownloads: 1 },
    );
    assert.equal(shareRes.status, 201);
    const token1 = (shareRes.json.share as { token: string }).token;

    // First download at byte 0 consumes the single slot (fails at Telegram connect with 502,
    // which happens AFTER the atomic slot reservation + grant check; we inspect DB directly).
    await req("GET", `/api/shares/${token1}/download`, { Range: "bytes=0-10" });
    const countRow = db
      .prepare("SELECT download_count FROM shares")
      .get() as { download_count: number };
    assert.equal(countRow.download_count, 1, "Initial byte=0 request should consume 1 download slot");

    // Fresh attacker request starting at byte > 0 without resume cookie MUST get 410 Gone.
    const bypassAttempt = await req("GET", `/api/shares/${token1}/download`, {
      Range: "bytes=10-50",
    });
    assert.equal(
      bypassAttempt.status,
      410,
      "Range request starting after byte 0 without resume grant must be rejected with 410",
    );

    // Simulate legitimate resume cookie issued on allowed initial download.
    const { sha256Hex } = await import("../auth.js");
    const crypto = await import("node:crypto");
    const th = sha256Hex(token1);
    const exp = Date.now() + 60_000;
    const payload = `${th.slice(0, 16)}.${exp}`;
    const sig = crypto
      .createHmac("sha256", config.sessionSecret)
      .update(payload)
      .digest("base64url");
    const resumeCookie = `sl_dl_${th.slice(0, 12)}=${payload}.${sig}`;

    const resumedAttempt = await req("GET", `/api/shares/${token1}/download`, {
      Range: "bytes=10-50",
      Cookie: resumeCookie,
    });
    assert.notEqual(
      resumedAttempt.status,
      410,
      "Legitimate resume with valid signed grant cookie must pass the limit check",
    );

    // TEST 1b: bytes=1- WITHOUT a resume cookie BEFORE the limit is used MUST count
    const shareRes2 = await req(
      "POST",
      `/api/files/${fileAlice}/shares`,
      { Cookie: cookieAlice },
      { expiresHours: 24, maxDownloads: 1 },
    );
    assert.equal(shareRes2.status, 201);
    const token2 = (shareRes2.json.share as { token: string }).token;
    const th2 = sha256Hex(token2);

    await req("GET", `/api/shares/${token2}/download`, { Range: "bytes=1-" });
    const count2 = db
      .prepare("SELECT download_count FROM shares WHERE token_hash = ?")
      .get(th2) as { download_count: number };
    assert.equal(count2.download_count, 1, "bytes=1- without resume cookie must count");

    const bypass2 = await req("GET", `/api/shares/${token2}/download`, { Range: "bytes=1-" });
    assert.equal(bypass2.status, 410, "Second bytes=1- without cookie must be rejected with 410");

    // TEST 1c: A full re-download WITH a valid resume cookie MUST still count
    const shareRes3 = await req(
      "POST",
      `/api/files/${fileAlice}/shares`,
      { Cookie: cookieAlice },
      { expiresHours: 24, maxDownloads: 2 },
    );
    assert.equal(shareRes3.status, 201);
    const token3 = (shareRes3.json.share as { token: string }).token;
    const th3 = sha256Hex(token3);
    const exp3 = Date.now() + 60_000;
    const payload3 = `${th3.slice(0, 16)}.${exp3}`;
    const sig3 = crypto
      .createHmac("sha256", config.sessionSecret)
      .update(payload3)
      .digest("base64url");
    const resumeCookie3 = `sl_dl_${th3.slice(0, 12)}=${payload3}.${sig3}`;

    // 1st full download (no Range, no cookie) -> count = 1
    await req("GET", `/api/shares/${token3}/download`);
    // 2nd full re-download (no Range, WITH resume cookie) -> MUST count = 2
    await req("GET", `/api/shares/${token3}/download`, { Cookie: resumeCookie3 });
    const count3 = db
      .prepare("SELECT download_count FROM shares WHERE token_hash = ?")
      .get(th3) as { download_count: number };
    assert.equal(count3.download_count, 2, "Full re-download with resume cookie must count");

    // 3rd full re-download (WITH resume cookie) -> MUST get 410 Gone
    const thirdFull = await req("GET", `/api/shares/${token3}/download`, {
      Cookie: resumeCookie3,
    });
    assert.equal(thirdFull.status, 410, "Full re-download after limit exhausted must get 410");

    console.log("PASS 1/4: Share download limit enforced on Range requests (bytes=1- counts, full re-download with cookie counts, byte>0 resume allowed).");

    // TEST 2: Reported file cannot get new share links until owner reviews it
    const reportRes = await req(
      "POST",
      `/api/shares/${token1}/report`,
      {},
      { reason: "suspicious test file" },
    );
    assert.equal(reportRes.status, 200);

    const blockedShareRes = await req(
      "POST",
      `/api/files/${fileAlice}/shares`,
      { Cookie: cookieAlice },
      { expiresHours: 24 },
    );
    assert.equal(
      blockedShareRes.status,
      403,
      "Reported file must block new share link creation until owner reviews",
    );

    // Non-owner Bob cannot clear the review hold
    const bobReview = await req("PATCH", `/api/admin/files/${fileAlice}/review`, {
      Cookie: cookieBob,
    });
    assert.equal(bobReview.status, 403);

    // Owner Alice clears review hold -> new share link works again
    const ownerReview = await req("PATCH", `/api/admin/files/${fileAlice}/review`, {
      Cookie: cookieAlice,
    });
    assert.equal(ownerReview.status, 200);

    const shareAfterReview = await req(
      "POST",
      `/api/files/${fileAlice}/shares`,
      { Cookie: cookieAlice },
      { expiresHours: 24 },
    );
    assert.equal(shareAfterReview.status, 201);
    console.log("PASS 2/4: Reported files block new shares until owner clears review.");

    // TEST 3: Two-account isolation
    const listA = await req("GET", "/api/files", { Cookie: cookieAlice });
    const listB = await req("GET", "/api/files", { Cookie: cookieBob });
    assert.deepEqual(
      (listA.json.files as Array<{ id: number }>).map((f) => f.id),
      [fileAlice],
    );
    assert.deepEqual(
      (listB.json.files as Array<{ id: number }>).map((f) => f.id),
      [fileBob],
    );

    for (const [attacker, targetFile, targetFolder] of [
      [cookieBob, fileAlice, folderAlice],
      [cookieAlice, fileBob, folderBob],
    ] as const) {
      assert.equal((await req("GET", `/api/files/${targetFile}/download`, { Cookie: attacker })).status, 404);
      assert.equal((await req("POST", `/api/files/${targetFile}/shares`, { Cookie: attacker }, { expiresHours: 1 })).status, 404);
      assert.equal((await req("GET", `/api/files/${targetFile}/shares`, { Cookie: attacker })).status, 404);
      assert.equal((await req("PATCH", `/api/files/${targetFile}`, { Cookie: attacker }, { folderId: null })).status, 404);
      assert.equal((await req("DELETE", `/api/files/${targetFile}`, { Cookie: attacker })).status, 404);
      assert.equal((await req("PATCH", `/api/folders/${targetFolder}`, { Cookie: attacker }, { name: "x" })).status, 404);
      assert.equal((await req("DELETE", `/api/folders/${targetFolder}`, { Cookie: attacker })).status, 404);
    }
    assert.equal((await req("GET", "/api/admin/overview", { Cookie: cookieBob })).status, 403);
    console.log("PASS 3/4: Two-account isolation (list, download, share, move, delete, admin).");

    // TEST 4: Safe retryable delete (revokes shares + marks 'deleting' BEFORE Telegram calls)
    const calls: string[] = [];
    let failBackup = true;
    const mockDeleter = {
      async deleteMessages(channelId: string, messageIds: number[]) {
        calls.push(`${channelId}:${messageIds.join(",")}`);
        if (channelId === config.backupChannelId && failBackup) {
          throw new Error("Simulated backup channel outage");
        }
      },
    };

    await assert.rejects(() => deleteFileSafely(db, config, fileAlice, aliceId, mockDeleter));

    // After partial failure: shares must be revoked, file marked 'deleting', main_deleted=1, backup_deleted=0
    const fState = db.prepare("SELECT status FROM files WHERE id = ?").get(fileAlice) as { status: string };
    assert.equal(fState.status, "deleting");
    const activeShares = db
      .prepare("SELECT COUNT(*) AS c FROM shares WHERE file_id = ? AND revoked = 0")
      .get(fileAlice) as { c: number };
    assert.equal(activeShares.c, 0, "All shares must be revoked immediately before Telegram delete");
    const partState = db
      .prepare("SELECT main_deleted, backup_deleted FROM parts WHERE file_id = ?")
      .get(fileAlice) as { main_deleted: number; backup_deleted: number };
    assert.equal(partState.main_deleted, 1);
    assert.equal(partState.backup_deleted, 0);

    // Retry via automatic retryPendingDeletes: must skip already-deleted MAIN and only retry BACKUP
    calls.length = 0;
    failBackup = false;
    const retryStats = await retryPendingDeletes(db, config, mockDeleter);
    assert.deepEqual(retryStats, { attempted: 1, completed: 1, failed: 0 });
    assert.deepEqual(calls, [`${config.backupChannelId}:200`]);
    const gone = db.prepare("SELECT id FROM files WHERE id = ?").get(fileAlice);
    assert.equal(gone, undefined);
    console.log("PASS 4/4: Safe retryable dual-channel delete + retryPendingDeletes (revokes first, marks 'deleting', retries only missing side).");

    // TEST 5: Metadata-only rename, Trash/Restore, and password-protected shares
    const renameRes = await req(
      "PATCH",
      `/api/files/${fileBob}`,
      { Cookie: cookieBob },
      { name: "bob-renamed.bin" },
    );
    assert.equal(renameRes.status, 200);
    assert.equal(renameRes.json.name, "bob-renamed.bin");
    const aliceRenameBob = await req(
      "PATCH",
      `/api/files/${fileBob}`,
      { Cookie: cookieAlice },
      { name: "hijack.bin" },
    );
    assert.equal(aliceRenameBob.status, 404);

    // Password-protected share link hides filename and blocks download until unlocked
    const pwShareRes = await req(
      "POST",
      `/api/files/${fileBob}/shares`,
      { Cookie: cookieBob },
      { expiresHours: 24, password: "my-share-password" },
    );
    assert.equal(pwShareRes.status, 201);
    const pwToken = (pwShareRes.json.share as { token: string }).token;

    const lockedMeta = await req("GET", `/api/shares/${pwToken}`);
    assert.equal(lockedMeta.status, 200);
    assert.equal(lockedMeta.json.requiresPassword, true);
    assert.equal(lockedMeta.json.unlocked, false);
    assert.equal(lockedMeta.json.file, undefined);

    const lockedDl = await req("GET", `/api/shares/${pwToken}/download`);
    assert.equal(lockedDl.status, 403);

    const wrongPw = await req(
      "POST",
      `/api/shares/${pwToken}/unlock`,
      {},
      { password: "wrong" },
    );
    assert.equal(wrongPw.status, 403);

    const goodPw = await req(
      "POST",
      `/api/shares/${pwToken}/unlock`,
      {},
      { password: "my-share-password" },
    );
    assert.equal(goodPw.status, 200);
    const setCookieHeader = goodPw.headers.get("set-cookie") ?? "";
    const unlockCookie = setCookieHeader.split(";")[0];
    assert.ok(unlockCookie.startsWith("sl_sa_"), "Expected share unlock HttpOnly cookie");

    const unlockedMeta = await req("GET", `/api/shares/${pwToken}`, { Cookie: unlockCookie });
    assert.equal(unlockedMeta.status, 200);
    assert.equal(unlockedMeta.json.unlocked, true);
    assert.equal((unlockedMeta.json.file as { name: string }).name, "bob-renamed.bin");

    // Trash revokes active shares; cross-account trash/restore blocked; restore brings file back
    assert.equal((await req("POST", `/api/files/${fileBob}/trash`, { Cookie: cookieAlice })).status, 404);
    assert.equal((await req("POST", `/api/files/${fileBob}/trash`, { Cookie: cookieBob })).status, 200);

    const afterTrashMeta = await req("GET", `/api/shares/${pwToken}`, { Cookie: unlockCookie });
    assert.equal(afterTrashMeta.status, 410, "Trashed file share must be inactive");

    assert.equal((await req("POST", `/api/files/${fileBob}/restore`, { Cookie: cookieAlice })).status, 404);
    assert.equal((await req("POST", `/api/files/${fileBob}/restore`, { Cookie: cookieBob })).status, 200);

    const bobFiles = await req("GET", "/api/files", { Cookie: cookieBob });
    assert.equal((bobFiles.json.files as Array<{ id: number }>).length, 1);
    console.log("PASS 5/5: Metadata rename, password-protected shares, and Trash/Restore.");

    console.log("\nALL 5 SECURITY TEST SUITES PASSED.");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  process.exit(0);
}

main().catch((err) => {
  console.error("SECURITY TEST FAILED:", err);
  process.exit(1);
});
