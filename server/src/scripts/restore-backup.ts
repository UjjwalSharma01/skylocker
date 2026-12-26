import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { loadConfig } from "../config.js";
import { decryptFile } from "../backup.js";
import { getSharedBotClient, withFloodWaitOnce } from "../telegram/client.js";

function parseArgs(argv: string[]) {
  let messageId: number | undefined;
  let filePath: string | undefined;
  let outPath: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--message-id" && argv[i + 1]) {
      messageId = Number(argv[i + 1]);
      i++;
    } else if (arg === "--file" && argv[i + 1]) {
      filePath = argv[i + 1];
      i++;
    } else if (arg === "--out" && argv[i + 1]) {
      outPath = argv[i + 1];
      i++;
    }
  }

  return { messageId, filePath, outPath };
}

async function main() {
  const { messageId, filePath, outPath } = parseArgs(process.argv.slice(2));
  const config = loadConfig();

  if (!messageId && !filePath) {
    throw new Error(
      "Provide either --message-id <telegram_message_id> or --file <path_to_encrypted_backup>.",
    );
  }

  await fsp.mkdir(config.dataDir, { recursive: true });
  await fsp.mkdir(config.tmpDir, { recursive: true });

  const targetOut = outPath
    ? path.resolve(outPath)
    : path.join(config.dataDir, "skylocker.restored.db");
  const tempEnc = path.join(config.tmpDir, `restore-${Date.now()}.enc`);
  let encryptedSource = filePath ? path.resolve(filePath) : tempEnc;
  let client: Awaited<ReturnType<typeof getSharedBotClient>> | undefined;

  try {
    if (messageId) {
      if (!Number.isInteger(messageId) || messageId <= 0) {
        throw new Error("--message-id must be a positive integer.");
      }

      console.log(`Downloading encrypted backup (message #${messageId}) from BACKUP_CHANNEL_ID...`);
      client = await getSharedBotClient(config);
      const fetched = await withFloodWaitOnce("restore getMessages", () =>
        client!.getMessages(config.backupChannelId, { ids: [messageId] }),
      );
      const msg = fetched[0];
      if (!msg || !msg.media) {
        throw new Error(`Backup message #${messageId} not found in BACKUP_CHANNEL_ID.`);
      }

      const out = fs.createWriteStream(tempEnc);
      try {
        for await (const chunk of client.iterDownload(msg)) {
          if (!out.write(chunk)) {
            await new Promise<void>((resolve) => out.once("drain", resolve));
          }
        }
        await new Promise<void>((resolve, reject) => {
          out.end(() => resolve());
          out.once("error", reject);
        });
      } catch (err) {
        out.destroy();
        throw err;
      }
      encryptedSource = tempEnc;
    }

    console.log("Decrypting backup with DB_BACKUP_KEY...");
    await decryptFile(encryptedSource, targetOut, config.dbBackupKey);

    console.log("Verifying restored SQLite database integrity...");
    const restoredDb = new DatabaseSync(targetOut);
    try {
      const check = restoredDb.prepare("PRAGMA integrity_check").get() as {
        integrity_check: string;
      };
      if (check.integrity_check !== "ok") {
        throw new Error(`SQLite integrity check failed: ${check.integrity_check}`);
      }
      const userCount = (
        restoredDb.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number }
      ).count;
      const fileCount = (
        restoredDb.prepare("SELECT COUNT(*) AS count FROM files").get() as { count: number }
      ).count;
      console.log("");
      console.log("SUCCESS: Backup restored and verified!");
      console.log(`  Restored file: ${targetOut}`);
      console.log(`  Users in DB:   ${userCount}`);
      console.log(`  Files in DB:   ${fileCount}`);
      console.log("");
      console.log(
        "Your live database was NOT overwritten. Stop the server first if you want to replace data/skylocker.db.",
      );
    } finally {
      restoredDb.close();
    }
  } finally {
    await fsp.rm(tempEnc, { force: true }).catch(() => {});
    if (client) {
      await client.disconnect();
    }
  }
}

main().catch((err) => {
  console.error("Restore failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
