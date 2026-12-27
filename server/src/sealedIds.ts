import crypto from "node:crypto";

const TAG_LEN = 12;
const IV_LEN = 16;
const PAYLOAD_LEN = 8; // uint64 big-endian file ID

function deriveSubKey(secret: string, scope: string, purpose: string): Buffer {
  return crypto
    .createHmac("sha256", secret)
    .update(`skylocker-sealed-id:${purpose}:${scope}`)
    .digest();
}

/**
 * Seals a numeric database ID into an opaque, tamper-evident base64url token
 * scoped to a specific share link (`tokenHash`) so raw DB IDs are never exposed
 * and tokens cannot be forged or swapped across different share links.
 */
export function sealFileId(secret: string, scope: string, id: number): string {
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error("ID must be a positive safe integer.");
  }
  const encKey = deriveSubKey(secret, scope, "enc");
  const macKey = deriveSubKey(secret, scope, "mac");

  const iv = crypto.randomBytes(IV_LEN);
  const plain = Buffer.alloc(PAYLOAD_LEN);
  plain.writeBigUInt64BE(BigInt(id), 0);

  const cipher = crypto.createCipheriv("aes-256-ctr", encKey, iv);
  const ct = Buffer.concat([cipher.update(plain), cipher.final()]);

  const body = Buffer.concat([iv, ct]);
  const tag = crypto.createHmac("sha256", macKey).update(body).digest().subarray(0, TAG_LEN);

  return Buffer.concat([body, tag]).toString("base64url");
}

/**
 * Verifies and unseals a token produced by sealFileId() for the exact same scope.
 * Returns null if the token is malformed, forged, or belongs to a different share.
 */
export function openFileId(secret: string, scope: string, sealed: string): number | null {
  if (typeof sealed !== "string" || sealed.length < 32 || sealed.length > 128) {
    return null;
  }
  let raw: Buffer;
  try {
    raw = Buffer.from(sealed, "base64url");
  } catch {
    return null;
  }
  if (raw.length !== IV_LEN + PAYLOAD_LEN + TAG_LEN) {
    return null;
  }

  const body = raw.subarray(0, IV_LEN + PAYLOAD_LEN);
  const tag = raw.subarray(IV_LEN + PAYLOAD_LEN);
  const macKey = deriveSubKey(secret, scope, "mac");
  const expectedTag = crypto
    .createHmac("sha256", macKey)
    .update(body)
    .digest()
    .subarray(0, TAG_LEN);

  if (!crypto.timingSafeEqual(tag, expectedTag)) {
    return null;
  }

  const encKey = deriveSubKey(secret, scope, "enc");
  const iv = body.subarray(0, IV_LEN);
  const ct = body.subarray(IV_LEN);
  const decipher = crypto.createDecipheriv("aes-256-ctr", encKey, iv);
  const plain = Buffer.concat([decipher.update(ct), decipher.final()]);
  const big = plain.readBigUInt64BE(0);
  if (big <= 0n || big > BigInt(Number.MAX_SAFE_INTEGER)) {
    return null;
  }
  return Number(big);
}
