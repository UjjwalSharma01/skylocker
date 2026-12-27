import type { Request, Response } from "express";
import type { AppConfig } from "./config.js";
import { getSharedBotClient, withFloodWaitOnce } from "./telegram/client.js";
import {
  ENC_HEADER_SIZE,
  decryptChunk,
  deriveFileKey,
  encryptedChunkRange,
  getFileEncryptionMasterKey,
  parseEncHeader,
} from "./cryptoFile.js";

export function formatContentDisposition(fileName: string): string {
  const asciiFallback = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const utf8Encoded = encodeURIComponent(fileName);
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${utf8Encoded}`;
}

const MAX_RANGE_BYTES = 16 * 1024 * 1024; // 16 MiB cap per single Range request

export function parseSingleRange(
  header: string | undefined,
  totalSize: number,
): { start: number; end: number } | "invalid" | null {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return "invalid";

  const [, startStr, endStr] = match;
  if (!startStr && !endStr) return "invalid";

  let start: number;
  let end: number;

  if (!startStr && endStr) {
    const suffix = Number(endStr);
    if (!Number.isInteger(suffix) || suffix <= 0) return "invalid";
    start = Math.max(0, totalSize - suffix);
    end = totalSize - 1;
  } else {
    start = Number(startStr);
    end = endStr ? Number(endStr) : totalSize - 1;
    if (!Number.isInteger(start) || !Number.isInteger(end)) return "invalid";
    if (start < 0 || start >= totalSize || end < start) return "invalid";
    end = Math.min(end, totalSize - 1);
  }

  // Cap single Range responses to keep streaming responsive and limit abusive requests.
  if (end - start + 1 > MAX_RANGE_BYTES) {
    end = Math.min(totalSize - 1, start + MAX_RANGE_BYTES - 1);
  }

  return { start, end };
}

export interface PartRef {
  main_message_id: number;
  backup_message_id: number;
  size?: number;
  index?: number;
}

export interface PlannedPartRead<T extends PartRef> {
  part: T;
  localStart: number;
  localEnd: number;
  partPlainSize: number;
}

/**
 * Maps a logical byte range [start, end] across ordered multi-part Telegram slices.
 * Handles single-part files and arbitrary cross-part HTTP Range requests cleanly.
 */
export function planPartReads<T extends PartRef>(
  parts: T[],
  start: number,
  end: number,
  fallbackTotalSize: number,
): PlannedPartRead<T>[] {
  const plan: PlannedPartRead<T>[] = [];
  let cursor = 0;

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!;
    const partPlainSize =
      typeof part.size === "number" && part.size > 0
        ? part.size
        : parts.length === 1
          ? fallbackTotalSize
          : 0;
    const partStart = cursor;
    const partEnd = partStart + partPlainSize - 1;
    cursor += partPlainSize;

    if (partPlainSize <= 0) continue;
    if (partEnd < start) continue;
    if (partStart > end) break;

    plan.push({
      part,
      localStart: Math.max(0, start - partStart),
      localEnd: Math.min(partPlainSize - 1, end - partStart),
      partPlainSize,
    });
  }

  return plan;
}

export async function streamTelegramFile(options: {
  req: Request;
  res: Response;
  config: AppConfig;
  fileName: string;
  totalSize: number;
  part?: PartRef;
  parts?: PartRef[];
  parsedRange: { start: number; end: number } | null;
  encrypted?: boolean;
  inline?: boolean;
  contentType?: string;
  cacheControl?: string;
  onBeforeStream?: () => void;
}): Promise<void> {
  const {
    req,
    res,
    config,
    fileName,
    totalSize,
    part,
    parts,
    parsedRange,
    encrypted = false,
    inline = false,
    contentType = "application/octet-stream",
    cacheControl = "no-store",
    onBeforeStream,
  } = options;

  const orderedParts = parts && parts.length > 0 ? parts : part ? [part] : [];
  if (orderedParts.length === 0) {
    if (!res.headersSent) res.status(404).json({ error: "File data is missing." });
    return;
  }

  const abortController = new AbortController();
  req.on("close", () => {
    if (!res.writableEnded) abortController.abort();
  });

  try {
    const client = await getSharedBotClient(config);
    const start = parsedRange ? parsedRange.start : 0;
    const end = parsedRange ? parsedRange.end : totalSize - 1;
    const contentLength = end - start + 1;

    const planned = planPartReads(orderedParts, start, end, totalSize);
    if (planned.length === 0) {
      throw new Error("Requested byte range does not match stored file parts.");
    }

    // Fetch Telegram messages for each touched part (main first, backup fallback).
    const resolved: Array<{ slice: PlannedPartRead<PartRef>; msg: any }> = [];
    for (const slice of planned) {
      const mainFetched = await withFloodWaitOnce("getMessages main", () =>
        client.getMessages(config.mainChannelId, { ids: [slice.part.main_message_id] }),
      );
      let msg = mainFetched[0];
      if (!msg || !msg.media) {
        const backupFetched = await withFloodWaitOnce("getMessages backup", () =>
          client.getMessages(config.backupChannelId, { ids: [slice.part.backup_message_id] }),
        );
        msg = backupFetched[0];
      }
      if (!msg || !msg.media) {
        throw new Error("Could not find file part message in Telegram.");
      }
      resolved.push({ slice, msg });
    }

    onBeforeStream?.();

    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Length", String(contentLength));
    res.setHeader(
      "Content-Disposition",
      inline
        ? formatContentDisposition(fileName).replace(/^attachment;/, "inline;")
        : formatContentDisposition(fileName),
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", cacheControl);
    if (inline) {
      res.setHeader("Content-Security-Policy", "sandbox");
    }

    if (parsedRange) {
      res.status(206);
      res.setHeader("Content-Range", `bytes ${start}-${end}/${totalSize}`);
    } else {
      res.status(200);
    }

    const writeWithBackpressure = async (buf: Buffer) => {
      if (!res.write(buf)) {
        await new Promise<void>((resolve) => {
          const onDrain = () => {
            res.removeListener("close", onClose);
            resolve();
          };
          const onClose = () => {
            res.removeListener("drain", onDrain);
            resolve();
          };
          res.once("drain", onDrain);
          res.once("close", onClose);
        });
      }
    };

    const readExactRange = async (msg: any, offset: number, length: number): Promise<Buffer> => {
      const aligned = Math.floor(offset / 4096) * 4096;
      let toSkip = offset - aligned;
      let left = length;
      const chunks: Buffer[] = [];
      for await (const chunk of client.iterDownload(msg, {
        offset: aligned,
        limit: left + toSkip,
        signal: abortController.signal,
      })) {
        if (abortController.signal.aborted || left <= 0) break;
        let data = chunk;
        if (toSkip > 0) {
          if (data.length <= toSkip) {
            toSkip -= data.length;
            continue;
          }
          data = data.subarray(toSkip);
          toSkip = 0;
        }
        if (data.length > left) {
          data = data.subarray(0, left);
        }
        chunks.push(data);
        left -= data.length;
      }
      return Buffer.concat(chunks);
    };

    for (const { slice, msg } of resolved) {
      if (abortController.signal.aborted) break;
      const { localStart, localEnd, partPlainSize } = slice;

      if (encrypted) {
        const headerBuf = await readExactRange(msg, 0, ENC_HEADER_SIZE);
        const header = parseEncHeader(headerBuf);
        const key = deriveFileKey(
          getFileEncryptionMasterKey(config.dbBackupKey),
          header.salt,
        );

        const firstChunk = Math.floor(localStart / header.chunkPlainSize);
        const lastChunk = Math.floor(localEnd / header.chunkPlainSize);

        for (let idx = firstChunk; idx <= lastChunk; idx++) {
          if (abortController.signal.aborted) break;
          const info = encryptedChunkRange(idx, partPlainSize, header.chunkPlainSize);
          const encChunk = await readExactRange(msg, info.offset, info.length);
          let plainChunk = decryptChunk(key, header, idx, encChunk);

          const chunkPlainStart = idx * header.chunkPlainSize;
          const sliceStart = Math.max(0, localStart - chunkPlainStart);
          const sliceEnd = Math.min(plainChunk.length, localEnd - chunkPlainStart + 1);
          if (sliceStart > 0 || sliceEnd < plainChunk.length) {
            plainChunk = plainChunk.subarray(sliceStart, sliceEnd);
          }
          await writeWithBackpressure(plainChunk);
        }
      } else {
        const alignedOffset = Math.floor(localStart / 4096) * 4096;
        let toSkip = localStart - alignedOffset;
        let remaining = localEnd - localStart + 1;

        for await (const chunk of client.iterDownload(msg, {
          offset: alignedOffset,
          limit: remaining + toSkip,
          signal: abortController.signal,
        })) {
          if (abortController.signal.aborted || remaining <= 0) break;

          let data = chunk;
          if (toSkip > 0) {
            if (data.length <= toSkip) {
              toSkip -= data.length;
              continue;
            }
            data = data.subarray(toSkip);
            toSkip = 0;
          }
          if (data.length > remaining) {
            data = data.subarray(0, remaining);
          }

          remaining -= data.length;
          await writeWithBackpressure(data);
        }
      }
    }

    if (!res.writableEnded) {
      res.end();
    }
  } catch (err) {
    if (abortController.signal.aborted) return;
    console.error("[download] error:", err instanceof Error ? err.message : err);
    if (!res.headersSent) {
      res.status(502).json({ error: "Could not download file from Telegram." });
    } else {
      res.destroy();
    }
  }
}
