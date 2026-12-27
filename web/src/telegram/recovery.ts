// Client-side Vault recovery backup (12-word phrase + encrypted JSON file)
// Zero external dependencies; uses native Web Crypto AES-256-GCM + PBKDF2-SHA256.

const RECOVERY_FORMAT = "skylocker-vault-recovery-v1";
const PBKDF2_ITERATIONS = 200_000;
const SALT_LEN = 16;
const IV_LEN = 12;

// 256 unambiguous, easy-to-type English words (index 0..255 = 1 byte each).
// 12 words = 96 bits of cryptographic entropy from crypto.getRandomValues().
const WORDLIST: readonly string[] = [
  "acorn", "amber", "anchor", "apple", "apron", "arch", "arrow", "aspen",
  "atlas", "autumn", "badge", "baker", "bamboo", "banjo", "barn", "basin",
  "beach", "beacon", "berry", "birch", "blade", "bloom", "boat", "breeze",
  "brick", "bridge", "brook", "brush", "cabin", "cactus", "camel", "candle",
  "canyon", "cargo", "carpet", "castle", "cedar", "chalk", "cherry", "chess",
  "chime", "citrus", "cliff", "clock", "cloud", "clover", "coach", "cobalt",
  "coffee", "comet", "compass", "copper", "coral", "cotton", "crane", "creek",
  "crest", "crown", "crystal", "cup", "dagger", "daisy", "dawn", "delta",
  "desert", "dew", "dial", "dinner", "dock", "dolphin", "dome", "dove",
  "drift", "drum", "dune", "eagle", "earth", "echo", "ember", "emerald",
  "engine", "fable", "falcon", "feather", "fern", "field", "fig", "finch",
  "flame", "flint", "flora", "flute", "fog", "forest", "fossil", "fox",
  "frost", "garden", "gate", "gecko", "gem", "geyser", "ginger", "glacier",
  "glass", "glen", "globe", "gold", "grain", "grape", "gravel", "grove",
  "guitar", "harbor", "hawk", "hazel", "hearth", "helm", "heron", "hill",
  "honey", "horizon", "horn", "ice", "indigo", "ink", "iris", "island",
  "ivory", "jacket", "jade", "jasper", "jet", "jewel", "jungle", "kayak",
  "kettle", "key", "kite", "knot", "koala", "lake", "lamp", "lantern",
  "larch", "lark", "latch", "laurel", "lava", "leaf", "ledge", "lemon",
  "lens", "lilac", "lily", "lime", "linen", "lion", "lodge", "lotus",
  "lunar", "lute", "lynx", "maple", "marble", "marsh", "meadow", "melon",
  "mesa", "metal", "mint", "mirror", "mist", "moon", "moss", "moth",
  "mount", "mulberry", "nebula", "nest", "nickel", "north", "nutmeg", "oak",
  "oasis", "ocean", "olive", "onyx", "opal", "orbit", "orchid", "otter",
  "owl", "paddle", "palm", "panda", "paper", "park", "path", "peach",
  "peak", "pearl", "pebble", "pen", "pepper", "petal", "pine", "planet",
  "plum", "pond", "poppy", "port", "prairie", "prism", "pulse", "quartz",
  "quilt", "rain", "raven", "reed", "reef", "ridge", "ring", "river",
  "robin", "rock", "roof", "rose", "ruby", "sage", "sail", "salt",
  "sand", "saturn", "scale", "scarf", "seed", "shadow", "shell", "shield",
  "ship", "shore", "silver", "sky", "slate", "slope", "smoke", "snow",
  "solar", "spark", "spruce", "star", "steam", "stone", "storm", "stream",
];

export interface VaultRecoveryFile {
  format: typeof RECOVERY_FORMAT;
  createdAt: string;
  salt: string;
  iv: string;
  ciphertext: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function normalizeRecoveryPhrase(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function generateRecoveryPhrase(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const words = Array.from(bytes, (b) => WORDLIST[b]!);
  return words.join(" ");
}

async function deriveWrappingKey(phrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const normalized = normalizeRecoveryPhrase(phrase);
  const baseKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(normalized),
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

export async function createRecoveryBackup(
  passphrase: string,
  phrase: string = generateRecoveryPhrase(),
): Promise<{ phrase: string; file: VaultRecoveryFile }> {
  if (!passphrase) {
    throw new Error("Enter a Vault passphrase first.");
  }
  const normalized = normalizeRecoveryPhrase(phrase);
  if (normalized.split(" ").length < 12) {
    throw new Error("Recovery phrase must be 12 words.");
  }

  const salt = crypto.getRandomValues(new Uint8Array(SALT_LEN));
  const iv = crypto.getRandomValues(new Uint8Array(IV_LEN));
  const key = await deriveWrappingKey(normalized, salt);

  const plain = new TextEncoder().encode(JSON.stringify({ passphrase }));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, plain),
  );

  return {
    phrase: normalized,
    file: {
      format: RECOVERY_FORMAT,
      createdAt: new Date().toISOString(),
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(ciphertext),
    },
  };
}

export async function restoreFromRecoveryBackup(
  rawJson: string,
  phrase: string,
): Promise<string> {
  let parsed: Partial<VaultRecoveryFile>;
  try {
    parsed = JSON.parse(rawJson) as Partial<VaultRecoveryFile>;
  } catch {
    throw new Error("Invalid recovery file (not valid JSON).");
  }
  if (
    parsed.format !== RECOVERY_FORMAT ||
    typeof parsed.salt !== "string" ||
    typeof parsed.iv !== "string" ||
    typeof parsed.ciphertext !== "string"
  ) {
    throw new Error("Unsupported or corrupted SkyLocker recovery file.");
  }

  const normalized = normalizeRecoveryPhrase(phrase);
  if (!normalized) {
    throw new Error("Enter your 12-word recovery phrase.");
  }

  const salt = base64ToBytes(parsed.salt);
  const iv = base64ToBytes(parsed.iv);
  const ciphertext = base64ToBytes(parsed.ciphertext);
  const key = await deriveWrappingKey(normalized, salt);

  let plainBuf: ArrayBuffer;
  try {
    plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      key,
      ciphertext as BufferSource,
    );
  } catch {
    throw new Error("Wrong recovery phrase or corrupted recovery file.");
  }

  const payload = JSON.parse(new TextDecoder().decode(new Uint8Array(plainBuf))) as {
    passphrase?: unknown;
  };
  if (typeof payload.passphrase !== "string" || !payload.passphrase) {
    throw new Error("Recovered backup did not contain a valid passphrase.");
  }
  return payload.passphrase;
}

export const AUTO_LOCK_STORAGE_KEY = "skylocker_vault_autolock_min";
export type AutoLockMinutes = 0 | 5 | 15 | 30;

export function getSavedAutoLockMinutes(): AutoLockMinutes {
  try {
    const raw = Number(localStorage.getItem(AUTO_LOCK_STORAGE_KEY));
    if (raw === 5 || raw === 15 || raw === 30) return raw;
  } catch {
    // ignore
  }
  return 0;
}

export function saveAutoLockMinutes(min: AutoLockMinutes): void {
  try {
    if (min === 0) localStorage.removeItem(AUTO_LOCK_STORAGE_KEY);
    else localStorage.setItem(AUTO_LOCK_STORAGE_KEY, String(min));
  } catch {
    // ignore
  }
}
