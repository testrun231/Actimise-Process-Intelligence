import { randomBytes, createCipheriv, createDecipheriv } from "crypto";

const ALGORITHM = "aes-256-gcm";
const PREFIX = "enc:v1:";

function getKey(): Buffer {
  const hex = process.env.ENCRYPTION_KEY ?? "";
  if (hex.length !== 64) {
    const msg =
      "[SECURITY] ENCRYPTION_KEY is missing or invalid. " +
      "All sensitive data at rest will be UNENCRYPTED. " +
      "Set ENCRYPTION_KEY to a 64-character hex string (32 bytes).";
    console.error(msg);
    if (process.env.NODE_ENV === "production") {
      throw new Error("ENCRYPTION_KEY must be 64 hex characters (32 bytes)");
    }
    // In development: use a fixed non-secret key so at least it's consistent.
    // This is intentionally weak — never deploy without the real key.
    return Buffer.from("0000000000000000000000000000000000000000000000000000000000000000", "hex");
  }
  return Buffer.from(hex, "hex");
}

export function encrypt(plaintext: string | null | undefined): string | null {
  if (plaintext === null || plaintext === undefined) return plaintext ?? null;
  if (plaintext.startsWith(PREFIX)) return plaintext;
  const key = getKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const combined = Buffer.concat([iv, tag, encrypted]);
  return PREFIX + combined.toString("base64");
}

export function decrypt(ciphertext: string | null | undefined): string | null {
  if (ciphertext === null || ciphertext === undefined) return ciphertext ?? null;
  if (!ciphertext.startsWith(PREFIX)) return ciphertext;
  try {
    const key = getKey();
    const combined = Buffer.from(ciphertext.slice(PREFIX.length), "base64");
    const iv = combined.subarray(0, 12);
    const tag = combined.subarray(12, 28);
    const encrypted = combined.subarray(28);
    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
  } catch {
    return ciphertext;
  }
}

export function encryptFields<T extends Record<string, any>>(obj: T, fields: ReadonlyArray<keyof T>): T {
  const result = { ...obj };
  for (const field of fields) {
    const val = result[field];
    if (typeof val === "string") {
      (result as any)[field] = encrypt(val);
    }
  }
  return result;
}

export function decryptFields<T extends Record<string, any>>(obj: T, fields: ReadonlyArray<keyof T>): T {
  const result = { ...obj };
  for (const field of fields) {
    const val = result[field];
    if (typeof val === "string") {
      (result as any)[field] = decrypt(val);
    }
  }
  return result;
}

export function decryptMany<T extends Record<string, any>>(arr: T[], fields: ReadonlyArray<keyof T>): T[] {
  return arr.map(obj => decryptFields(obj, fields));
}
