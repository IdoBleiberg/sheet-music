/**
 * Encryption for the synced library. The website is public, so the computer uploads songs
 * encrypted with a password and the iPad decrypts them. Used by the app and by tools/sync.mjs
 * (Node runs this file directly), so it only uses Web Crypto and plain TypeScript.
 *
 * public/library/index.json  { version, salt, iterations, manifest }   manifest = encrypted Manifest
 * public/library/<name>.bin  one encrypted file each (12-byte IV followed by AES-GCM ciphertext)
 */

export interface VaultIndex {
  version: 1;
  /** base64 */
  salt: string;
  iterations: number;
  /** base64 of an encrypted Manifest (JSON) */
  manifest: string;
}

export interface Manifest {
  files: ManifestFile[];
}

export interface ManifestFile {
  /** Original file name, e.g. "Wind – Akeboshi.mxl" */
  name: string;
  /** SHA-256 (hex) of the decrypted contents */
  hash: string;
  /** File under library/ holding the encrypted contents */
  blob: string;
  size: number;
}

export const ITERATIONS = 310_000;

/** Forgiving about how the password is typed on an iPad keyboard (capitals, spaces). */
export const normalizePassword = (password: string) => password.toLowerCase().replace(/\s+/g, "");

export async function deriveKey(password: string, salt: Uint8Array, iterations = ITERATIONS): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(normalizePassword(password)),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encrypt(key: CryptoKey, data: Uint8Array): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data as BufferSource));
  const out = new Uint8Array(iv.length + sealed.length);
  out.set(iv);
  out.set(sealed, iv.length);
  return out;
}

/** Throws if the key is wrong or the data was changed. */
export async function decrypt(key: CryptoKey, data: Uint8Array): Promise<Uint8Array> {
  const iv = data.subarray(0, 12);
  return new Uint8Array(
    await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, data.subarray(12) as BufferSource),
  );
}

export async function encryptJson(key: CryptoKey, value: unknown): Promise<string> {
  return toBase64(await encrypt(key, new TextEncoder().encode(JSON.stringify(value))));
}

export async function decryptJson<T>(key: CryptoKey, base64: string): Promise<T> {
  return JSON.parse(new TextDecoder().decode(await decrypt(key, fromBase64(base64)))) as T;
}

export async function sha256Hex(data: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data as BufferSource);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function toBase64(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

export function fromBase64(base64: string): Uint8Array {
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}
