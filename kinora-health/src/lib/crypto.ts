import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";

function secret(name: "SESSION_SECRET" | "DATA_KEY"): Buffer {
  const v = process.env[name];
  if (!v || v.length < 32) {
    throw new Error(`${name} must be set to at least 32 characters`);
  }
  // Derive a fixed-length 32-byte key from whatever was configured.
  return createHash("sha256").update(v).digest();
}

/* ---------- passwords (scrypt) ---------- */

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const key = scryptSync(password, salt, 32);
  return `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export function verifyPassword(password: string, stored: string | null | undefined): boolean {
  if (!stored) return false;
  const [scheme, saltB64, keyB64] = stored.split("$");
  if (scheme !== "scrypt" || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, "base64url");
  const actual = scryptSync(password, Buffer.from(saltB64, "base64url"), expected.length);
  return timingSafeEqual(expected, actual);
}

/* ---------- field encryption (AES-256-GCM) for national IDs ---------- */

export function encryptField(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secret("DATA_KEY"), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64url")}.${enc.toString("base64url")}.${tag.toString("base64url")}`;
}

export function decryptField(token: string): string {
  const [v, ivB, encB, tagB] = token.split(".");
  if (v !== "v1") throw new Error("Unknown ciphertext version");
  const decipher = createDecipheriv("aes-256-gcm", secret("DATA_KEY"), Buffer.from(ivB, "base64url"));
  decipher.setAuthTag(Buffer.from(tagB, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(encB, "base64url")), decipher.final()]).toString("utf8");
}

/** Keyed hash so an ID can be looked up without storing it in clear text. */
export function lookupHash(value: string): string {
  const normalised = value.replace(/[\s-]/g, "").toUpperCase();
  return createHmac("sha256", secret("DATA_KEY")).update(normalised).digest("hex");
}

export function maskId(value: string): string {
  const v = value.replace(/[\s-]/g, "");
  return v.length <= 4 ? "••••" : `${"•".repeat(Math.max(4, v.length - 4))}${v.slice(-4)}`;
}

/* ---------- signed session tokens ---------- */

export function signToken(payload: object): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", secret("SESSION_SECRET")).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyToken<T>(token: string | undefined): T | null {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", secret("SESSION_SECRET")).update(body).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}

export function sha256Hex(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

export function randomCode(digits = 6): string {
  const n = randomBytes(4).readUInt32BE(0) % 10 ** digits;
  return n.toString().padStart(digits, "0");
}

/** Card numbers like KN-7Q4M-2HXA, avoiding look-alike characters. */
export function newCardNumber(): string {
  const alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  const bytes = randomBytes(8);
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]);
  return `KN-${chars.slice(0, 4).join("")}-${chars.slice(4).join("")}`;
}
