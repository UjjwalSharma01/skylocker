import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { uploads } from "teleproto/client";
import { loadConfig } from "../config.js";
import { createBotClient, withFloodWaitOnce } from "../telegram/client.js";

function parseArgs(argv: string[]) {
  let sizeMb = 100;
  let cleanup = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--cleanup") {
      cleanup = true;
    } else if (arg === "--size-mb" && argv[i + 1]) {
      const parsed = Number(argv[i + 1]);
      if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 2000) {
        throw new Error("--size-mb must be a number between 1 and 2000.");
      }
      sizeMb = parsed;
      i++;
    }
  }

  return { sizeMb, cleanup };
}

/**
 * Streams random bytes directly to disk while computing SHA-256.
 * Never holds the full file in memory.
 */
async function createTestFile(filePath: string, totalBytes: number): Promise<string> {
  const hash = crypto.createHash("sha256");
  const out = fs.createWriteStream(filePath);
  const chunkSize = 1024 * 1024; // 1 MiB
  let written = 0;

  try {
    while (written < totalBytes) {
      const toWrite = Math.min(chunkSize, totalBytes - written);
      const buf = crypto.randomBytes(toWrite);
      hash.update(buf);
      if (!out.write(buf)) {
        await new Promise<void>((resolve) => out.once("drain", resolve));
      }
      written += toWrite;
    }
    await new Promise<void>((resolve, reject) => {
      out.end(() => resolve());
      out.once("error", reject);
    });
  } catch (err) {
    out.destroy();
    throw err;
  }

  return hash.digest("hex");
}

function formatPct(value: number): string {
  return `${Math.round(value * 100)}%`;
}

async function main() {
  const { sizeMb, cleanup } = parseArgs(process.argv.slice(2));
  const config = loadConfig();

  await fsp.mkdir(config.tmpDir, { recursive: true });
  const stamp = Date.now();
  const uploadPath = path.join(config.tmpDir, `skylocker-test-up-${stamp}.bin`);
  const downloadPath = path.join(config.tmpDir, `skylocker-test-down-${stamp}.bin`);
  const totalBytes = Math.round(sizeMb * 1024 * 1024);

  let client: Awaited<ReturnType<typeof createBotClient>> | undefined;
  let mainMessageId: number | undefined;
  let backupMessageId: number | undefined;

  try {
    console.log(`1/6 Generating ${sizeMb} MiB test file on disk...`);
    const originalSha = await createTestFile(uploadPath, totalBytes);
    const stat = await fsp.stat(uploadPath);
    console.log(`    Generated ${stat.size} bytes (sha256: ${originalSha})`);

    console.log("2/6 Connecting bot to Telegram over MTProto...");
    client = await createBotClient(config);

    console.log("3/6 Uploading test file to MAIN_CHANNEL_ID...");
    const customFile = new uploads.CustomFile(
      path.basename(uploadPath),
      stat.size,
      uploadPath,
    );
    let lastUploadPct = -1;
    const mainMessage = await withFloodWaitOnce("upload", () =>
      client!.sendFile(config.mainChannelId, {
        file: customFile,
        forceDocument: true,
        caption: `skylocker phase 1 test (${sizeMb} MiB)`,
        progressCallback: (progress) => {
          const pct = Math.floor(progress * 10) * 10;
          if (pct > lastUploadPct) {
            lastUploadPct = pct;
            console.log(`    Upload progress: ${formatPct(progress)}`);
          }
        },
      }),
    );

    if (!mainMessage?.id) {
      throw new Error("Telegram did not return a message ID for the uploaded file.");
    }
    mainMessageId = mainMessage.id;
    console.log(`    Uploaded! MAIN message ID: ${mainMessageId}`);

    console.log("4/6 Copying file to BACKUP_CHANNEL_ID...");
    const mainMedia = mainMessage.media;
    if (!mainMedia) {
      throw new Error("Uploaded message has no media to copy to backup channel.");
    }
    const backupMessage = await withFloodWaitOnce("backup copy", () =>
      client!.sendFile(config.backupChannelId, {
        file: mainMedia,
        caption: `skylocker phase 1 backup (main #${mainMessageId})`,
      }),
    );
    if (!backupMessage?.id) {
      throw new Error("Telegram did not return a message ID for the backup copy.");
    }
    backupMessageId = backupMessage.id;
    console.log(`    Copied! BACKUP message ID: ${backupMessageId}`);

    console.log("5/6 Re-fetching message by ID and streaming download...");
    const fetched = await withFloodWaitOnce("getMessages", () =>
      client!.getMessages(config.mainChannelId, { ids: [mainMessageId!] }),
    );
    const freshMsg = fetched[0];
    if (!freshMsg || !freshMsg.media) {
      throw new Error(`Could not re-fetch message ${mainMessageId} from MAIN_CHANNEL_ID.`);
    }

    const downloadHash = crypto.createHash("sha256");
    const out = fs.createWriteStream(downloadPath);
    let downloaded = 0;
    let lastDownloadPct = -1;

    try {
      for await (const chunk of client.iterDownload(freshMsg)) {
        downloadHash.update(chunk);
        if (!out.write(chunk)) {
          await new Promise<void>((resolve) => out.once("drain", resolve));
        }
        downloaded += chunk.length;
        const pct = Math.floor((downloaded / stat.size) * 10) * 10;
        if (pct > lastDownloadPct && pct <= 100) {
          lastDownloadPct = pct;
          console.log(`    Download progress: ${pct}%`);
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

    const downloadedSha = downloadHash.digest("hex");
    console.log(`6/6 Verifying integrity...`);
    console.log(`    Downloaded ${downloaded} bytes (sha256: ${downloadedSha})`);

    if (downloaded !== stat.size || downloadedSha !== originalSha) {
      throw new Error("SHA-256 or file size mismatch between uploaded and downloaded file.");
    }

    console.log("SUCCESS: Uploaded and downloaded files are byte-for-byte identical.");

    if (cleanup && mainMessageId && backupMessageId) {
      console.log("Cleaning up test messages from both channels...");
      await withFloodWaitOnce("delete main", () =>
        client!.deleteMessages(config.mainChannelId, [mainMessageId!], { revoke: true }),
      );
      await withFloodWaitOnce("delete backup", () =>
        client!.deleteMessages(config.backupChannelId, [backupMessageId!], { revoke: true }),
      );
      console.log("Test messages deleted from both channels.");
    } else {
      console.log(
        `Note: Test messages left in channels (MAIN #${mainMessageId}, BACKUP #${backupMessageId}). Re-run with --cleanup to auto-delete them.`,
      );
    }
  } finally {
    await fsp.rm(uploadPath, { force: true });
    await fsp.rm(downloadPath, { force: true });
    if (client) {
      await client.disconnect();
    }
  }
}

main().catch((err) => {
  console.error("Phase 1 test failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
