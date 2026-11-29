import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/** Server env. At least 32 characters. Never log the value. */
export const OWNER_META_ENCRYPTION_ENV = "ORG_META_CAPI_ENCRYPTION_KEY";

function encryptionKey(): Buffer | null {
  const raw = process.env[OWNER_META_ENCRYPTION_ENV]?.trim() || "";
  if (raw.length < 32) return null;
  return createHash("sha256").update(raw, "utf8").digest();
}

/** AES-256-GCM. Returns null when the server key is missing. Never logs the token. */
export function encryptOwnerCapiToken(token: string): string | null {
  const key = encryptionKey();
  if (!key) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64url")}.${tag.toString("base64url")}.${ciphertext.toString("base64url")}`;
}

/** Returns null when the key is missing or the payload is not ours. Never logs the payload. */
export function decryptOwnerCapiToken(payload: string): string | null {
  const key = encryptionKey();
  if (!key || !payload.startsWith("v1.")) return null;
  const parts = payload.split(".");
  if (parts.length !== 4) return null;
  try {
    const iv = Buffer.from(parts[1], "base64url");
    const tag = Buffer.from(parts[2], "base64url");
    const ciphertext = Buffer.from(parts[3], "base64url");
    if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) return null;
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    if (plain.length < 20 || plain.length > 500) return null;
    return plain;
  } catch {
    return null;
  }
}
