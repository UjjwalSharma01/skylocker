import type { Request, Response } from "express";
import type { AppConfig } from "./config.js";
import { getSharedBotClient, withFloodWaitOnce } from "./telegram/client.js";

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
}

export async function streamTelegramFile(options: {
  req: Request;
  res: Response;
  config: AppConfig;
  fileName: string;
  totalSize: number;
  part: PartRef;
  parsedRange: { start: number; end: number } | null;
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
    parsedRange,
    inline = false,
    contentType = "application/octet-stream",
    cacheControl = "no-store",
    onBeforeStream,
  } = options;

  const abortController = new AbortController();
  req.on("close", () => {
    if (!res.writableEnded) abortController.abort();
  });

  try {
    const client = await getSharedBotClient(config);

    // Always re-fetch message by ID so Telegram file references stay fresh.
    const mainFetched = await withFloodWaitOnce("getMessages main", () =>
      client.getMessages(config.mainChannelId, { ids: [part.main_message_id] }),
    );
    let msg = mainFetched[0];
    if (!msg || !msg.media) {
      const backupFetched = await withFloodWaitOnce("getMessages backup", () =>
        client.getMessages(config.backupChannelId, { ids: [part.backup_message_id] }),
      );
      msg = backupFetched[0];
    }
    if (!msg || !msg.media) {
      throw new Error("Could not find file message in Telegram.");
    }

    onBeforeStream?.();

    const start = parsedRange ? parsedRange.start : 0;
    const end = parsedRange ? parsedRange.end : totalSize - 1;
    const contentLength = end - start + 1;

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

    const alignedOffset = Math.floor(start / 4096) * 4096;
    let toSkip = start - alignedOffset;
    let remaining = contentLength;

    for await (const chunk of client.iterDownload(msg, {
      offset: alignedOffset,
      limit: remaining + toSkip,
      signal: abortController.signal,
    })) {
      if (abortController.signal.aborted || remaining <= 0) break;

      let slice = chunk;
      if (toSkip > 0) {
        if (slice.length <= toSkip) {
          toSkip -= slice.length;
          continue;
        }
        slice = slice.subarray(toSkip);
        toSkip = 0;
      }
      if (slice.length > remaining) {
        slice = slice.subarray(0, remaining);
      }

      remaining -= slice.length;
      if (!res.write(slice)) {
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
