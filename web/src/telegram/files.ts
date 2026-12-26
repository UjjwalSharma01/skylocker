import { Api, helpers } from "teleproto";
import { getActiveClient, withFloodWaitCountdown } from "./client.ts";

export const SKYLOCKER_TAG = "#skylocker";
const BIG_FILE_THRESHOLD = 10 * 1024 * 1024; // 10 MiB
const UPLOAD_PART_SIZE = 512 * 1024; // 512 KiB (valid MTProto part size)

export interface SavedFileItem {
  id: number;
  name: string;
  size: number;
  date: number;
  caption: string;
  message: Api.Message;
}

function getDocumentFileName(doc: Api.Document, fallbackId: number): string {
  for (const attr of doc.attributes) {
    if (attr instanceof Api.DocumentAttributeFilename && attr.fileName) {
      return attr.fileName;
    }
  }
  return `file-${fallbackId}`;
}

/**
 * Lists document messages in the user's Saved Messages tagged with #skylocker.
 */
export async function listSavedFiles(
  onFloodWait?: (secondsLeft: number) => void,
  signal?: AbortSignal,
): Promise<SavedFileItem[]> {
  const client = getActiveClient();
  if (!client) throw new Error("Not signed in to Telegram.");

  return withFloodWaitCountdown(onFloodWait, signal, async () => {
    const items: SavedFileItem[] = [];
    for await (const msg of client.iterMessages("me", { limit: 500 })) {
      if (signal?.aborted) break;
      const text = msg.message || "";
      if (!text.includes(SKYLOCKER_TAG)) continue;
      if (!(msg.media instanceof Api.MessageMediaDocument)) continue;
      if (!(msg.media.document instanceof Api.Document)) continue;

      const doc = msg.media.document;
      items.push({
        id: msg.id,
        name: getDocumentFileName(doc, msg.id),
        size: Number(doc.size.toString()),
        date: msg.date * 1000,
        caption: text,
        message: msg,
      });
    }
    return items;
  });
}

/**
 * Uploads a browser File straight to Saved Messages tagged #skylocker.
 * For files > 10 MiB, slices the File directly (512 KiB chunks) via upload.SaveBigFilePart
 * so large files (up to 2 GB / 4 GB Premium) never get buffered entirely into RAM.
 */
export async function uploadSavedFile(
  file: File,
  options: {
    signal: AbortSignal;
    onProgress: (uploadedBytes: number, totalBytes: number) => void;
    onFloodWait?: (secondsLeft: number) => void;
  },
): Promise<void> {
  const client = getActiveClient();
  if (!client) throw new Error("Not signed in to Telegram.");

  options.onProgress(0, file.size);

  if (file.size <= BIG_FILE_THRESHOLD) {
    await withFloodWaitCountdown(options.onFloodWait, options.signal, async () => {
      await client.sendFile("me", {
        file,
        forceDocument: true,
        caption: SKYLOCKER_TAG,
        attributes: [new Api.DocumentAttributeFilename({ fileName: file.name })],
        progressCallback: (fraction) => {
          const clamped = Math.max(0, Math.min(1, Number(fraction) || 0));
          options.onProgress(Math.round(clamped * file.size), file.size);
        },
      });
    });
    return;
  }

  // Sliced big-file upload: reads only 512 KiB at a time from browser File.
  const fileId = helpers.generateRandomLong(true);
  const totalParts = Math.ceil(file.size / UPLOAD_PART_SIZE);
  let uploadedBytes = 0;

  for (let partIndex = 0; partIndex < totalParts; partIndex++) {
    if (options.signal.aborted) {
      throw new DOMException("Upload canceled", "AbortError");
    }

    const offset = partIndex * UPLOAD_PART_SIZE;
    const end = Math.min(offset + UPLOAD_PART_SIZE, file.size);
    const arrayBuf = await file.slice(offset, end).arrayBuffer();
    const bytes = new Uint8Array(arrayBuf);

    await withFloodWaitCountdown(options.onFloodWait, options.signal, async () => {
      const ok = await client.invoke(
        new Api.upload.SaveBigFilePart({
          fileId,
          filePart: partIndex,
          fileTotalParts: totalParts,
          bytes: bytes as never,
        }),
      );
      if (!ok) {
        throw new Error(`Telegram refused upload part ${partIndex + 1}/${totalParts}.`);
      }
    });

    uploadedBytes = end;
    options.onProgress(uploadedBytes, file.size);
  }

  const inputFile = new Api.InputFileBig({
    id: fileId,
    parts: totalParts,
    name: file.name,
  });

  await withFloodWaitCountdown(options.onFloodWait, options.signal, async () => {
    await client.sendFile("me", {
      file: inputFile,
      forceDocument: true,
      caption: SKYLOCKER_TAG,
      attributes: [new Api.DocumentAttributeFilename({ fileName: file.name })],
    });
  });
}

interface SavePickerWindow extends Window {
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
  }) => Promise<{
    createWritable: () => Promise<{
      write: (chunk: Uint8Array) => Promise<void>;
      close: () => Promise<void>;
      abort: () => Promise<void>;
    }>;
  }>;
}

export function canBrowserStreamToDisk(): boolean {
  return typeof (window as SavePickerWindow).showSaveFilePicker === "function";
}

/**
 * Streams a file from Saved Messages directly to disk on desktop Chromium browsers
 * (Chrome/Edge/Brave/Opera), or falls back to in-memory Blob download on Firefox/Safari/mobile.
 */
export async function downloadSavedFile(
  item: SavedFileItem,
  options: {
    signal: AbortSignal;
    onProgress: (downloadedBytes: number, totalBytes: number, streamedToDisk: boolean) => void;
    onFloodWait?: (secondsLeft: number) => void;
  },
): Promise<{ streamedToDisk: boolean }> {
  const client = getActiveClient();
  if (!client) throw new Error("Not signed in to Telegram.");

  const win = window as SavePickerWindow;
  const streamedToDisk = typeof win.showSaveFilePicker === "function";
  let writable: {
    write: (chunk: Uint8Array) => Promise<void>;
    close: () => Promise<void>;
    abort: () => Promise<void>;
  } | null = null;

  if (streamedToDisk) {
    const handle = await win.showSaveFilePicker!({ suggestedName: item.name });
    writable = await handle.createWritable();
  }

  try {
    // Re-fetch message so file reference is always fresh.
    const freshMsg = await withFloodWaitCountdown(
      options.onFloodWait,
      options.signal,
      async () => {
        const fetched = await client.getMessages("me", { ids: [item.id] });
        return fetched[0];
      },
    );

    if (!freshMsg || !freshMsg.media) {
      throw new Error("Could not find this file in Saved Messages.");
    }

    const memoryChunks: Uint8Array[] = [];
    let downloadedBytes = 0;
    options.onProgress(0, item.size, streamedToDisk);

    for await (const chunk of client.iterDownload(freshMsg, { signal: options.signal })) {
      if (options.signal.aborted) {
        throw new DOMException("Download canceled", "AbortError");
      }
      const bytes = new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
      if (writable) {
        await writable.write(bytes);
      } else {
        memoryChunks.push(bytes.slice());
      }
      downloadedBytes += bytes.byteLength;
      options.onProgress(downloadedBytes, item.size, streamedToDisk);
    }

    if (writable) {
      await writable.close();
      writable = null;
    } else {
      const blob = new Blob(memoryChunks as BlobPart[]);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = item.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    return { streamedToDisk };
  } catch (err) {
    if (writable) {
      await writable.abort().catch(() => {});
    }
    throw err;
  }
}

export function getSavedFileMime(name: string): string | null {
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  const map: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    gif: "image/gif",
    webp: "image/webp",
    mp4: "video/mp4",
    webm: "video/webm",
    mov: "video/mp4",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    ogg: "audio/ogg",
    m4a: "audio/mp4",
    flac: "audio/flac",
    pdf: "application/pdf",
    txt: "text/plain; charset=utf-8",
    md: "text/plain; charset=utf-8",
    json: "text/plain; charset=utf-8",
    csv: "text/plain; charset=utf-8",
    log: "text/plain; charset=utf-8",
  };
  return map[ext] ?? null;
}

/**
 * Fetches a Saved Messages file into a browser Blob for safe local preview.
 * Caller must revoke the object URL when closing the preview.
 */
export async function fetchSavedFileBlob(
  item: SavedFileItem,
  options?: {
    signal?: AbortSignal;
    onFloodWait?: (secondsLeft: number) => void;
  },
): Promise<{ blob: Blob; mime: string }> {
  const client = getActiveClient();
  if (!client) throw new Error("Not signed in to Telegram.");

  const mime = getSavedFileMime(item.name);
  if (!mime) {
    throw new Error("Preview is not available for this file type.");
  }

  const freshMsg = await withFloodWaitCountdown(
    options?.onFloodWait,
    options?.signal,
    async () => {
      const fetched = await client.getMessages("me", { ids: [item.id] });
      return fetched[0];
    },
  );
  if (!freshMsg || !freshMsg.media) {
    throw new Error("Could not find this file in Saved Messages.");
  }

  const chunks: Uint8Array[] = [];
  for await (const chunk of client.iterDownload(freshMsg, { signal: options?.signal })) {
    if (options?.signal?.aborted) {
      throw new DOMException("Preview canceled", "AbortError");
    }
    const bytes = new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
    chunks.push(bytes.slice());
  }

  return { blob: new Blob(chunks as BlobPart[], { type: mime }), mime };
}

/**
 * Deletes a file from Saved Messages ONLY after verifying it is tagged #skylocker.
 */
export async function deleteSavedFile(
  item: SavedFileItem,
  onFloodWait?: (secondsLeft: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  const client = getActiveClient();
  if (!client) throw new Error("Not signed in to Telegram.");

  if (!item.caption.includes(SKYLOCKER_TAG)) {
    throw new Error("Refusing to delete a message that is not tagged #skylocker.");
  }

  await withFloodWaitCountdown(onFloodWait, signal, async () => {
    await client.deleteMessages("me", [item.id], { revoke: true });
  });
}
