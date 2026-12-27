import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";

export const ENC_MAGIC = Buffer.from("SLF1", "ascii"); // 4 bytes
export const ENC_CHUNK_PLAIN_SIZE = 1024 * 1024; // 1 MiB plaintext per GCM chunk
export const ENC_TAG_SIZE = 16;
export const ENC_IV_PREFIX_SIZE = 8;
export const ENC_SALT_SIZE = 16;
export const ENC_HEADER_SIZE = 4 + 4 + ENC_IV_PREFIX_SIZE + ENC_SALT_SIZE; // 32 bytes

export interface EncHeader {
  chunkPlainSize: number;
  ivPrefix: Buffer;
  salt: Buffer;
}

export function getFileEncryptionMasterKey(fallbackSecret: string): string {
  const custom = process.env.FILE_ENC_KEY?.trim();
  return custom && custom.length > 0 ? custom : fallbackSecret;
}

export function deriveFileKey(masterSecret: string, salt: Buffer): Buffer {
  const derived = crypto.hkdfSync(
    "sha256",
    Buffer.from(masterSecret, "utf8"),
    salt,
    Buffer.from("skylocker-file-v1", "utf8"),
    32,
  );
  return Buffer.from(derived);
}

function buildChunkIv(ivPrefix: Buffer, chunkIndex: number): Buffer {
  const iv = Buffer.alloc(12);
  ivPrefix.copy(iv, 0, 0, ENC_IV_PREFIX_SIZE);
  iv.writeUInt32BE(chunkIndex, ENC_IV_PREFIX_SIZE);
  return iv;
}

function buildChunkAad(chunkIndex: number): Buffer {
  return Buffer.from(`SLF1:${chunkIndex}`, "ascii");
}

export function encryptedSizeForPlain(
  plainSize: number,
  chunkPlainSize = ENC_CHUNK_PLAIN_SIZE,
): number {
  const chunks = Math.ceil(plainSize / chunkPlainSize);
  return ENC_HEADER_SIZE + plainSize + chunks * ENC_TAG_SIZE;
}

export function encryptedChunkRange(
  chunkIndex: number,
  plainTotalSize: number,
  chunkPlainSize = ENC_CHUNK_PLAIN_SIZE,
): { offset: number; length: number; plainLength: number } {
  const plainStart = chunkIndex * chunkPlainSize;
  const plainLength = Math.min(chunkPlainSize, plainTotalSize - plainStart);
  const offset = ENC_HEADER_SIZE + chunkIndex * (chunkPlainSize + ENC_TAG_SIZE);
  const length = ENC_TAG_SIZE + plainLength;
  return { offset, length, plainLength };
}

export function parseEncHeader(headerBuf: Buffer): EncHeader {
  if (headerBuf.length < ENC_HEADER_SIZE) {
    throw new Error("Encrypted file header is truncated.");
  }
  if (!headerBuf.subarray(0, 4).equals(ENC_MAGIC)) {
    throw new Error("Invalid encrypted file header magic.");
  }
  const chunkPlainSize = headerBuf.readUInt32BE(4);
  if (chunkPlainSize <= 0 || chunkPlainSize > 16 * 1024 * 1024) {
    throw new Error("Invalid encrypted file chunk size.");
  }
  const ivPrefix = Buffer.from(headerBuf.subarray(8, 8 + ENC_IV_PREFIX_SIZE));
  const salt = Buffer.from(
    headerBuf.subarray(8 + ENC_IV_PREFIX_SIZE, ENC_HEADER_SIZE),
  );
  return { chunkPlainSize, ivPrefix, salt };
}

/**
 * Streams a byte range [startOffset, startOffset + rangeLength) of a file on disk
 * into a self-contained SLF1 AES-256-GCM chunked encrypted file.
 * Memory usage stays bounded to ~1 MiB regardless of part or file size.
 */
export async function encryptFileRangeChunked(
  inputPath: string,
  startOffset: number,
  rangeLength: number,
  outputPath: string,
  masterSecret: string,
  chunkPlainSize = ENC_CHUNK_PLAIN_SIZE,
): Promise<{ plainSize: number; encryptedSize: number }> {
  const ivPrefix = crypto.randomBytes(ENC_IV_PREFIX_SIZE);
  const salt = crypto.randomBytes(ENC_SALT_SIZE);
  const key = deriveFileKey(masterSecret, salt);

  const header = Buffer.alloc(ENC_HEADER_SIZE);
  ENC_MAGIC.copy(header, 0);
  header.writeUInt32BE(chunkPlainSize, 4);
  ivPrefix.copy(header, 8);
  salt.copy(header, 8 + ENC_IV_PREFIX_SIZE);

  const inHandle = await fsp.open(inputPath, "r");
  const out = fs.createWriteStream(outputPath);

  const writeAll = (buf: Buffer) =>
    new Promise<void>((resolve, reject) => {
      if (out.write(buf)) return resolve();
      const onDrain = () => {
        out.removeListener("error", onErr);
        resolve();
      };
      const onErr = (err: Error) => {
        out.removeListener("drain", onDrain);
        reject(err);
      };
      out.once("drain", onDrain);
      out.once("error", onErr);
    });

  let writtenPlain = 0;
  let encryptedSize = 0;
  let chunkIndex = 0;
  const readBuf = Buffer.allocUnsafe(chunkPlainSize);

  try {
    await writeAll(header);
    encryptedSize += header.length;

    while (writtenPlain < rangeLength) {
      const targetLen = Math.min(chunkPlainSize, rangeLength - writtenPlain);
      let filled = 0;
      while (filled < targetLen) {
        const { bytesRead } = await inHandle.read(
          readBuf,
          filled,
          targetLen - filled,
          startOffset + writtenPlain + filled,
        );
        if (bytesRead === 0) break;
        filled += bytesRead;
      }
      if (filled === 0) break;

      const plainChunk = readBuf.subarray(0, filled);
      const cipher = crypto.createCipheriv(
        "aes-256-gcm",
        key,
        buildChunkIv(ivPrefix, chunkIndex),
      );
      cipher.setAAD(buildChunkAad(chunkIndex));

      const ciphertext = Buffer.concat([cipher.update(plainChunk), cipher.final()]);
      const tag = cipher.getAuthTag();

      await writeAll(tag);
      await writeAll(ciphertext);

      writtenPlain += filled;
      encryptedSize += tag.length + ciphertext.length;
      chunkIndex++;
    }

    await new Promise<void>((resolve, reject) => {
      out.end(() => resolve());
      out.once("error", reject);
    });

    return { plainSize: writtenPlain, encryptedSize };
  } catch (err) {
    out.destroy();
    throw err;
  } finally {
    await inHandle.close().catch(() => {});
  }
}

/**
 * Streams a plaintext file on disk into an AES-256-GCM chunked encrypted file.
 * Memory usage stays bounded to ~1 MiB regardless of file size.
 */
export async function encryptFileChunked(
  inputPath: string,
  outputPath: string,
  masterSecret: string,
  chunkPlainSize = ENC_CHUNK_PLAIN_SIZE,
): Promise<{ plainSize: number; encryptedSize: number }> {
  const st = await fsp.stat(inputPath);
  return encryptFileRangeChunked(
    inputPath,
    0,
    st.size,
    outputPath,
    masterSecret,
    chunkPlainSize,
  );
}

export function decryptChunk(
  key: Buffer,
  header: EncHeader,
  chunkIndex: number,
  chunkWithTag: Buffer,
): Buffer {
  if (chunkWithTag.length < ENC_TAG_SIZE) {
    throw new Error("Encrypted chunk is truncated.");
  }
  const tag = chunkWithTag.subarray(0, ENC_TAG_SIZE);
  const ciphertext = chunkWithTag.subarray(ENC_TAG_SIZE);

  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    key,
    buildChunkIv(header.ivPrefix, chunkIndex),
  );
  decipher.setAAD(buildChunkAad(chunkIndex));
  decipher.setAuthTag(tag);

  try {
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error("File decryption failed: wrong key or corrupted data.");
  }
}
