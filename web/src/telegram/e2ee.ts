// Client-side zero-knowledge AES-256-GCM encryption using native Web Crypto API.
// Format: "SLB1" (4) | salt (16) | iv (12) | AES-GCM([metaLen u32BE][metaJSON][fileBytes])
const MAGIC = new TextEncoder().encode("SLB1");
const SALT_LEN = 16;
const IV_LEN = 12;
const PBKDF2_ITERATIONS = 200_000;

export const E2EE_TAG = "#e2ee";

export interface E2eeMeta {
  name: string;
  size: number;
  type: string;
}

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Encrypts both the file's metadata (real name, size, MIME) AND its bytes
 * inside the browser before uploading to Telegram.
 */
export async function encryptFileInBrowser(
  file: File,
  passphrase: string,
): Promise<{ blob: Blob; opaqueName: string }> {
  if (!passphrase) {
    throw new Error("Vault passphrase is required for encryption.");
  }

  const salt = crypto.getRandomValues(new Uint8Array(SALT_LEN));
  const iv = crypto.getRandomValues(new Uint8Array(IV_LEN));
  const key = await deriveKey(passphrase, salt);

  const metaBytes = new TextEncoder().encode(
    JSON.stringify({
      name: file.name,
      size: file.size,
      type: file.type || "application/octet-stream",
    } satisfies E2eeMeta),
  );
  const fileBytes = new Uint8Array(await file.arrayBuffer());

  const payload = new Uint8Array(4 + metaBytes.length + fileBytes.length);
  new DataView(payload.buffer).setUint32(0, metaBytes.length, false);
  payload.set(metaBytes, 4);
  payload.set(fileBytes, 4 + metaBytes.length);

  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, payload),
  );

  const out = new Uint8Array(MAGIC.length + SALT_LEN + IV_LEN + ciphertext.length);
  out.set(MAGIC, 0);
  out.set(salt, MAGIC.length);
  out.set(iv, MAGIC.length + SALT_LEN);
  out.set(ciphertext, MAGIC.length + SALT_LEN + IV_LEN);

  const rand = Array.from(crypto.getRandomValues(new Uint8Array(4)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  return {
    blob: new Blob([out], { type: "application/octet-stream" }),
    opaqueName: `sl_enc_${Date.now()}_${rand}.bin`,
  };
}

/**
 * Decrypts an SLB1 encrypted blob inside the browser and restores the original name and bytes.
 */
export async function decryptBytesInBrowser(
  encrypted: Uint8Array,
  passphrase: string,
): Promise<{ meta: E2eeMeta; bytes: Uint8Array }> {
  if (!passphrase) {
    throw new Error("Enter your Vault passphrase to decrypt this file.");
  }
  const minLen = MAGIC.length + SALT_LEN + IV_LEN + 16;
  if (encrypted.length < minLen) {
    throw new Error("Encrypted file is incomplete or corrupted.");
  }
  for (let i = 0; i < MAGIC.length; i++) {
    if (encrypted[i] !== MAGIC[i]) {
      throw new Error("Invalid encrypted file header.");
    }
  }

  const salt = encrypted.subarray(MAGIC.length, MAGIC.length + SALT_LEN);
  const iv = encrypted.subarray(MAGIC.length + SALT_LEN, MAGIC.length + SALT_LEN + IV_LEN);
  const ciphertext = encrypted.subarray(MAGIC.length + SALT_LEN + IV_LEN);
  const key = await deriveKey(passphrase, salt);

  let plaintext: Uint8Array;
  try {
    const buf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      key,
      ciphertext as BufferSource,
    );
    plaintext = new Uint8Array(buf);
  } catch {
    throw new Error("Wrong Vault passphrase or corrupted encrypted file.");
  }

  if (plaintext.length < 4) {
    throw new Error("Decrypted file metadata is invalid.");
  }
  const metaLen = new DataView(
    plaintext.buffer,
    plaintext.byteOffset,
    plaintext.byteLength,
  ).getUint32(0, false);
  if (4 + metaLen > plaintext.length) {
    throw new Error("Decrypted file metadata length is invalid.");
  }

  const metaJson = new TextDecoder().decode(plaintext.subarray(4, 4 + metaLen));
  const meta = JSON.parse(metaJson) as E2eeMeta;
  const bytes = plaintext.subarray(4 + metaLen);

  return { meta, bytes };
}

const FOLDER_NAME_PREFIX = "SLF1:";

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function isEncryptedFolderName(value: string): boolean {
  return value.startsWith(FOLDER_NAME_PREFIX);
}

/**
 * Encrypts a folder name in the browser with AES-256-GCM (PBKDF2 200k + random salt/IV).
 * Format: "SLF1:<base64url(salt[16] | iv[12] | ciphertext)>"
 */
export async function encryptFolderName(name: string, passphrase: string): Promise<string> {
  if (!passphrase) {
    throw new Error("Vault passphrase is required to encrypt folder names.");
  }
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LEN));
  const iv = crypto.getRandomValues(new Uint8Array(IV_LEN));
  const key = await deriveKey(passphrase, salt);
  const plain = new TextEncoder().encode(name);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, plain),
  );
  const out = new Uint8Array(SALT_LEN + IV_LEN + ciphertext.length);
  out.set(salt, 0);
  out.set(iv, SALT_LEN);
  out.set(ciphertext, SALT_LEN + IV_LEN);
  return `${FOLDER_NAME_PREFIX}${bytesToBase64Url(out)}`;
}

/**
 * Decrypts an SLF1 folder name encrypted by encryptFolderName().
 */
export async function decryptFolderName(encoded: string, passphrase: string): Promise<string> {
  if (!passphrase) {
    throw new Error("Vault passphrase is required to unlock this folder name.");
  }
  if (!encoded.startsWith(FOLDER_NAME_PREFIX)) {
    throw new Error("Invalid encrypted folder name format.");
  }
  const raw = base64UrlToBytes(encoded.slice(FOLDER_NAME_PREFIX.length));
  if (raw.length < SALT_LEN + IV_LEN + 16) {
    throw new Error("Encrypted folder name is incomplete or corrupted.");
  }
  const salt = raw.subarray(0, SALT_LEN);
  const iv = raw.subarray(SALT_LEN, SALT_LEN + IV_LEN);
  const ciphertext = raw.subarray(SALT_LEN + IV_LEN);
  const key = await deriveKey(passphrase, salt);
  const plainBuf = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    ciphertext as BufferSource,
  );
  return new TextDecoder().decode(plainBuf);
}
