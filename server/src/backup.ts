import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { backup as sqliteBackup, type DatabaseSync } from "node:sqlite";
import { uploads as tgUploads } from "teleproto/client";
import type { AppConfig } from "./config.js";
import { getSharedBotClient, withFloodWaitOnce } from "./telegram/client.js";

const MAGIC = Buffer.from("SLBK1", "ascii"); // 5 bytes
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

function deriveKey(secret: string): Buffer {
  return crypto.createHash("sha256").update(secret, "utf8").digest();
}

export async function encryptFile(
  inputPath: string,
  outputPath: string,
  secret: string,
): Promise<void> {
  const key = deriveKey(secret);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);

  const plaintext = await fsp.readFile(inputPath);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  await fsp.writeFile(outputPath, Buffer.concat([MAGIC, iv, tag, ciphertext]));
}

export async function decryptFile(
  inputPath: string,
  outputPath: string,
  secret: string,
): Promise<void> {
  const data = await fsp.readFile(inputPath);
  const minLen = MAGIC.length + IV_LENGTH + TAG_LENGTH;
  if (data.length < minLen || !data.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new Error("Invalid backup file format.");
  }

  const key = deriveKey(secret);
  const iv = data.subarray(MAGIC.length, MAGIC.length + IV_LENGTH);
  const tag = data.subarray(MAGIC.length + IV_LENGTH, minLen);
  const ciphertext = data.subarray(minLen);

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);

  let plaintext: Buffer;
  try {
    plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error(
      "Could not decrypt backup. Check that DB_BACKUP_KEY matches and the file was not modified.",
    );
  }

  await fsp.writeFile(outputPath, plaintext);
}

export async function runDatabaseBackup(
  db: DatabaseSync,
  config: AppConfig,
): Promise<{ messageId: number; sizeBytes: number; fileName: string }> {
  await fsp.mkdir(config.tmpDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const snapshotPath = path.join(config.tmpDir, `skylocker-db-${stamp}.sqlite`);
  const fileName = `skylocker-backup-${stamp}.enc`;
  const encryptedPath = path.join(config.tmpDir, fileName);

  try {
    // Consistent live snapshot even while WAL mode is active.
    await sqliteBackup(db, snapshotPath);
    await encryptFile(snapshotPath, encryptedPath, config.dbBackupKey);

    const stat = fs.statSync(encryptedPath);
    const client = await getSharedBotClient(config);
    const customFile = new tgUploads.CustomFile(fileName, stat.size, encryptedPath);

    const message = await withFloodWaitOnce("db backup upload", () =>
      client.sendFile(config.backupChannelId, {
        file: customFile,
        forceDocument: true,
        caption: `skylocker db backup (${stamp})`,
      }),
    );

    if (!message?.id) {
      throw new Error("Telegram did not confirm the backup upload.");
    }

    return {
      messageId: message.id,
      sizeBytes: stat.size,
      fileName,
    };
  } finally {
    await fsp.rm(snapshotPath, { force: true }).catch(() => {});
    await fsp.rm(encryptedPath, { force: true }).catch(() => {});
  }
}
