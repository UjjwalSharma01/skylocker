import { Api, helpers } from "teleproto";
import { getActiveClient, withFloodWaitCountdown } from "./client.ts";
import { E2EE_TAG, decryptBytesInBrowser, encryptFileInBrowser } from "./e2ee.ts";

export const SKYLOCKER_TAG = "#skylocker";
const FOLDER_PREFIX = "#slfolder:";
const NAME_PREFIX = "#slname:";
const BIG_FILE_THRESHOLD = 10 * 1024 * 1024; // 10 MiB
const UPLOAD_PART_SIZE = 512 * 1024; // 512 KiB (valid MTProto part size)

export interface SavedFileItem {
  id: number;
  name: string;
  size: number;
  date: number;
  caption: string;
  folder: string | null;
  encrypted: boolean;
  message: Api.Message;
}

function encodeMeta(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeMeta(encoded: string): string | null {
  try {
    const padded = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

function parseCaptionMeta(caption: string): { folder: string | null; customName: string | null } {
  let folder: string | null = null;
  let customName: string | null = null;
  for (const line of caption.split(/\r?\n/)) {
    const t = line.trim();
    if (t.startsWith(FOLDER_PREFIX)) {
      const decoded = decodeMeta(t.slice(FOLDER_PREFIX.length));
      if (decoded && decoded.trim()) folder = decoded.trim();
    } else if (t.startsWith(NAME_PREFIX)) {
      const decoded = decodeMeta(t.slice(NAME_PREFIX.length));
      if (decoded && decoded.trim()) customName = decoded.trim();
    }
  }
  return { folder, customName };
}

const MANAGED_NOTE = "Managed by SkyLocker — please don't delete or edit this message.";

function buildCaption(opts: {
  encrypted: boolean;
  folder?: string | null;
  customName?: string | null;
}): string {
  const lines = [
    MANAGED_NOTE,
    opts.encrypted ? `${SKYLOCKER_TAG} ${E2EE_TAG}` : SKYLOCKER_TAG,
  ];
  if (opts.folder && opts.folder.trim()) {
    lines.push(`${FOLDER_PREFIX}${encodeMeta(opts.folder.trim())}`);
  }
  if (opts.customName && opts.customName.trim()) {
    lines.push(`${NAME_PREFIX}${encodeMeta(opts.customName.trim())}`);
  }
  return lines.join("\n");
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
      const encrypted = text.includes(E2EE_TAG);
      const { folder, customName } = parseCaptionMeta(text);
      const rawName = getDocumentFileName(doc, msg.id);
      items.push({
        id: msg.id,
        name: customName ?? rawName,
        size: Number(doc.size.toString()),
        date: msg.date * 1000,
        caption: text,
        folder,
        encrypted,
        message: msg,
      });
    }
    return items;
  });
}

/**
 * Updates folder and/or display name of a Saved Messages file via EditMessage.
 * Instant metadata edit — never re-uploads file bytes.
 */
export async function updateSavedFileMeta(
  item: SavedFileItem,
  patch: { folder?: string | null; name?: string | null },
  onFloodWait?: (secondsLeft: number) => void,
): Promise<{ folder: string | null; name: string }> {
  const client = getActiveClient();
  if (!client) throw new Error("Not signed in to Telegram.");

  const currentMeta = parseCaptionMeta(item.caption);
  const nextFolder = patch.folder !== undefined ? (patch.folder?.trim() || null) : currentMeta.folder;
  const nextCustomName =
    patch.name !== undefined ? (patch.name?.trim() || null) : currentMeta.customName;

  const nextCaption = buildCaption({
    encrypted: item.encrypted,
    folder: nextFolder,
    customName: nextCustomName,
  });

  await withFloodWaitCountdown(onFloodWait, undefined, async () => {
    await client.invoke(
      new Api.messages.EditMessage({
        peer: new Api.InputPeerSelf(),
        id: item.id,
        message: nextCaption,
      }),
    );
  });

  return {
    folder: nextFolder,
    name: nextCustomName ?? item.name,
  };
}

/**
 * teleproto's TL Writer.bytes() calls value.copy(target, offset), which exists
 * on Node Buffers but not plain browser Uint8Arrays. Attach a tiny .copy() shim
 * so SaveFilePart / SaveBigFilePart work cleanly in every browser.
 */
function toTlBytes(arrayBuf: ArrayBuffer): Uint8Array {
  const u8 = new Uint8Array(arrayBuf) as Uint8Array & {
    copy?: (
      target: Uint8Array,
      targetStart?: number,
      start?: number,
      end?: number,
    ) => number;
  };
  if (typeof u8.copy !== "function") {
    u8.copy = (target, targetStart = 0, start = 0, end = u8.length) => {
      const slice = u8.subarray(start, end);
      target.set(slice, targetStart);
      return slice.length;
    };
  }
  return u8;
}

const MIME_BY_EXT: Record<string, string> = {
  pdf: "application/pdf",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  mkv: "video/x-matroska",
  avi: "video/x-msvideo",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  flac: "audio/flac",
  zip: "application/zip",
  rar: "application/vnd.rar",
  "7z": "application/x-7z-compressed",
  tar: "application/x-tar",
  gz: "application/gzip",
  txt: "text/plain",
  md: "text/markdown",
  json: "application/json",
  csv: "text/csv",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

function resolveMimeType(file: File): string {
  if (file.type && file.type.trim()) return file.type.trim();
  const dot = file.name.lastIndexOf(".");
  if (dot > 0 && dot < file.name.length - 1) {
    const ext = file.name.slice(dot + 1).toLowerCase();
    if (MIME_BY_EXT[ext]) return MIME_BY_EXT[ext];
  }
  return "application/octet-stream";
}

/**
 * Uploads a browser File straight to Saved Messages tagged #skylocker.
 * Uses sliced 512 KiB chunks for ALL file sizes (SaveFilePart <= 10 MiB,
 * SaveBigFilePart > 10 MiB) and calls Api.messages.SendMedia directly with an
 * explicit mimeType — avoiding teleproto's Buffer/mime.getType browser bugs.
 */
export async function uploadSavedFile(
  file: File,
  options: {
    signal: AbortSignal;
    onProgress: (uploadedBytes: number, totalBytes: number) => void;
    onFloodWait?: (secondsLeft: number) => void;
    passphrase?: string;
    folder?: string | null;
  },
): Promise<{ encrypted: boolean }> {
  const client = getActiveClient();
  if (!client) throw new Error("Not signed in to Telegram.");

  let uploadTarget: File = file;
  let encrypted = false;

  if (options.passphrase) {
    const enc = await encryptFileInBrowser(file, options.passphrase);
    uploadTarget = new File([enc.blob], enc.opaqueName, {
      type: "application/octet-stream",
    });
    encrypted = true;
  }

  const caption = buildCaption({
    encrypted,
    folder: options.folder ?? null,
  });

  const totalSize = uploadTarget.size;
  const isBig = totalSize > BIG_FILE_THRESHOLD;
  const fileId = helpers.generateRandomLong(true);
  const totalParts = Math.ceil(totalSize / UPLOAD_PART_SIZE);
  const mimeType = resolveMimeType(uploadTarget);

  options.onProgress(0, totalSize);

  for (let partIndex = 0; partIndex < totalParts; partIndex++) {
    if (options.signal.aborted) {
      throw new DOMException("Upload canceled", "AbortError");
    }

    const offset = partIndex * UPLOAD_PART_SIZE;
    const end = Math.min(offset + UPLOAD_PART_SIZE, totalSize);
    const arrayBuf = await uploadTarget.slice(offset, end).arrayBuffer();
    const bytes = toTlBytes(arrayBuf);

    await withFloodWaitCountdown(options.onFloodWait, options.signal, async () => {
      const ok = await client.invoke(
        isBig
          ? new Api.upload.SaveBigFilePart({
              fileId,
              filePart: partIndex,
              fileTotalParts: totalParts,
              bytes: bytes as never,
            })
          : new Api.upload.SaveFilePart({
              fileId,
              filePart: partIndex,
              bytes: bytes as never,
            }),
      );
      if (!ok) {
        throw new Error(`Telegram refused upload part ${partIndex + 1}/${totalParts}.`);
      }
    });

    options.onProgress(end, totalSize);
  }

  const inputFile = isBig
    ? new Api.InputFileBig({
        id: fileId,
        parts: totalParts,
        name: uploadTarget.name,
      })
    : new Api.InputFile({
        id: fileId,
        parts: totalParts,
        name: uploadTarget.name,
        md5Checksum: "",
      });

  await withFloodWaitCountdown(options.onFloodWait, options.signal, async () => {
    await client.invoke(
      new Api.messages.SendMedia({
        peer: new Api.InputPeerSelf(),
        media: new Api.InputMediaUploadedDocument({
          file: inputFile,
          mimeType,
          forceFile: true,
          attributes: [
            new Api.DocumentAttributeFilename({ fileName: uploadTarget.name }),
          ],
        }),
        message: caption,
        randomId: helpers.generateRandomLong(true),
      }),
    );
  });

  return { encrypted };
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
    passphrase?: string;
  },
): Promise<{ streamedToDisk: boolean; fileName: string }> {
  const client = getActiveClient();
  if (!client) throw new Error("Not signed in to Telegram.");

  if (item.encrypted && !options.passphrase) {
    throw new Error("Enter your Vault passphrase above to decrypt and download this file.");
  }

  const win = window as SavePickerWindow;
  const canPickDisk = !item.encrypted && typeof win.showSaveFilePicker === "function";
  let writable: {
    write: (chunk: Uint8Array) => Promise<void>;
    close: () => Promise<void>;
    abort: () => Promise<void>;
  } | null = null;

  if (canPickDisk) {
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
    options.onProgress(0, item.size, canPickDisk);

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
      options.onProgress(downloadedBytes, item.size, canPickDisk);
    }

    if (writable) {
      await writable.close();
      writable = null;
      return { streamedToDisk: true, fileName: item.name };
    }

    let finalBlob: Blob;
    let finalName = item.name;

    if (item.encrypted) {
      const totalLen = memoryChunks.reduce((s, c) => s + c.byteLength, 0);
      const joined = new Uint8Array(totalLen);
      let pos = 0;
      for (const c of memoryChunks) {
        joined.set(c, pos);
        pos += c.byteLength;
      }
      const decrypted = await decryptBytesInBrowser(joined, options.passphrase!);
      finalBlob = new Blob([decrypted.bytes as BlobPart], {
        type: decrypted.meta.type || "application/octet-stream",
      });
      finalName = decrypted.meta.name || item.name;
    } else {
      finalBlob = new Blob(memoryChunks as BlobPart[]);
    }

    const url = URL.createObjectURL(finalBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = finalName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    return { streamedToDisk: false, fileName: finalName };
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
    passphrase?: string;
  },
): Promise<{ blob: Blob; mime: string; name: string }> {
  const client = getActiveClient();
  if (!client) throw new Error("Not signed in to Telegram.");

  if (item.encrypted && !options?.passphrase) {
    throw new Error("Enter your Vault passphrase above to preview this encrypted file.");
  }

  if (!item.encrypted) {
    const mime = getSavedFileMime(item.name);
    if (!mime) {
      throw new Error("Preview is not available for this file type.");
    }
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

  if (item.encrypted) {
    const totalLen = chunks.reduce((s, c) => s + c.byteLength, 0);
    const joined = new Uint8Array(totalLen);
    let pos = 0;
    for (const c of chunks) {
      joined.set(c, pos);
      pos += c.byteLength;
    }
    const decrypted = await decryptBytesInBrowser(joined, options!.passphrase!);
    const mime = getSavedFileMime(decrypted.meta.name) ?? decrypted.meta.type;
    if (!mime) {
      throw new Error("Preview is not available for this decrypted file type.");
    }
    return {
      blob: new Blob([decrypted.bytes as BlobPart], { type: mime }),
      mime,
      name: decrypted.meta.name,
    };
  }

  const mime = getSavedFileMime(item.name)!;
  return {
    blob: new Blob(chunks as BlobPart[], { type: mime }),
    mime,
    name: item.name,
  };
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
