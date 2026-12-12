import { describe, expect, test } from "vitest";
import { decrypt, decryptJson, deriveKey, encrypt, encryptJson, fromBase64, sha256Hex, toBase64 } from "./vault";

const salt = new Uint8Array(16).fill(7);

describe("vault", () => {
  test("round-trips data and JSON", async () => {
    const key = await deriveKey("abcd-efgh-jkmn", salt, 1000);
    const data = new Uint8Array(100_000).map((_, i) => i % 251);
    expect(await decrypt(key, await encrypt(key, data))).toEqual(data);
    expect(await decryptJson(key, await encryptJson(key, { files: [{ name: "Wind – Akeboshi.mxl" }] }))).toEqual({
      files: [{ name: "Wind – Akeboshi.mxl" }],
    });
  });

  test("password typing is forgiving, but a wrong password fails", async () => {
    const key = await deriveKey("abcd-efgh-jkmn", salt, 1000);
    const sealed = await encrypt(key, new Uint8Array([1, 2, 3]));
    const typedOnIpad = await deriveKey(" Abcd-efgh-jkmn ", salt, 1000);
    expect(await decrypt(typedOnIpad, sealed)).toEqual(new Uint8Array([1, 2, 3]));
    const wrong = await deriveKey("abcd-efgh-jkmm", salt, 1000);
    await expect(decrypt(wrong, sealed)).rejects.toThrow();
  });

  test("base64 and hashing", async () => {
    const bytes = new Uint8Array(70_000).map((_, i) => (i * 7) % 256);
    expect(fromBase64(toBase64(bytes))).toEqual(bytes);
    expect(await sha256Hex(new TextEncoder().encode("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
