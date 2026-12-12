#!/usr/bin/env node
// Puts your music on the website so the iPad app picks it up by itself.
//
//   npm run sync               convert new PDFs, then encrypt and upload everything in ./converted
//   npm run sync -- --no-convert   skip the conversion step
//   npm run sync -- --no-push      prepare public/library but don't commit or upload
//
// The website is public, so every file is encrypted with the library password, which is kept
// in ./library.key (never uploaded). The iPad asks for that password once.

import { spawnSync } from "node:child_process";
import { createHash, randomInt } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ITERATIONS,
  decryptJson,
  deriveKey,
  encrypt,
  encryptJson,
  fromBase64,
  sha256Hex,
  toBase64,
} from "../src/library/vault.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CONVERTED = join(ROOT, "converted");
const LIBRARY = join(ROOT, "public", "library");
const INDEX = join(LIBRARY, "index.json");
const KEY_FILE = join(ROOT, "library.key");
const SITE = "https://idobleiberg.github.io/sheet-music/";

const args = process.argv.slice(2);

main().catch((err) => {
  console.error(`\n${err.stack ?? err}`);
  process.exit(1);
});

async function main() {
  console.log(`──── Update iPad music · ${new Date().toLocaleString()} ────`);

  if (!args.includes("--no-convert")) {
    console.log("\n1. Converting new PDFs from Downloads\\MuseScore…");
    const convert = spawnSync(process.execPath, [join(ROOT, "tools", "convert.mjs")], { cwd: ROOT, stdio: "inherit" });
    if (convert.status === 1) console.log("   (conversion had a problem; going on with the songs already converted)");
  }

  console.log("\n2. Encrypting your music for the website…");
  const password = await loadPassword();
  const changed = await buildLibrary(password);

  if (args.includes("--no-push")) {
    console.log("\nNot uploading (--no-push).");
  } else if (!changed) {
    console.log("\n3. Nothing new to upload: the website already has all your songs.");
  } else {
    console.log("\n3. Uploading to the website…");
    upload();
    console.log("   Uploaded. The website updates in about a minute.");
  }

  console.log(`\nOn the iPad: open ${SITE}`);
  console.log(`Library password: ${password}`);
}

/** The library password, made up on the first run. */
async function loadPassword() {
  if (existsSync(KEY_FILE)) return (await readFile(KEY_FILE, "utf8")).trim();
  const letters = "abcdefghjkmnpqrstuvwxyz23456789"; // nothing easy to mix up, like 0/o or 1/l
  const group = () => Array.from({ length: 4 }, () => letters[randomInt(letters.length)]).join("");
  const password = `${group()}-${group()}-${group()}`;
  await writeFile(KEY_FILE, `${password}\n`);
  console.log(`   Made a new library password (saved in ${KEY_FILE}).`);
  return password;
}

/** Writes public/library. Returns whether anything there changed. */
async function buildLibrary(password) {
  await mkdir(LIBRARY, { recursive: true });

  // keep the salt (and with it the key) from earlier runs, unless the password changed
  let salt;
  let previous;
  if (existsSync(INDEX)) {
    const index = JSON.parse(await readFile(INDEX, "utf8"));
    try {
      const key = await deriveKey(password, fromBase64(index.salt), index.iterations);
      previous = await decryptJson(key, index.manifest);
      salt = fromBase64(index.salt);
    } catch {
      console.log("   The password changed: encrypting everything again.");
    }
  }
  salt ??= crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(password, salt, ITERATIONS);
  const saltHex = Buffer.from(salt).toString("hex");

  const names = existsSync(CONVERTED)
    ? (await readdir(CONVERTED)).filter((n) => /\.(mxl|musicxml|xml|pdf)$/i.test(n)).sort()
    : [];
  if (!names.length) console.log(`   No songs in ${CONVERTED} yet.`);

  const reused = new Map((previous?.files ?? []).map((f) => [f.hash, f]));
  const files = [];
  let written = 0;
  for (const name of names) {
    const bytes = new Uint8Array(await readFile(join(CONVERTED, name)));
    const hash = await sha256Hex(bytes);
    // the stored name doesn't reveal the file: it depends on the secret salt too
    const blob = `${createHash("sha256").update(saltHex + hash).digest("hex").slice(0, 32)}.bin`;
    if (!reused.has(hash) || !existsSync(join(LIBRARY, blob))) {
      await writeFile(join(LIBRARY, blob), await encrypt(key, bytes));
      written++;
    }
    files.push({ name, hash, blob, size: bytes.length });
  }

  // remove files of songs that are gone
  const keep = new Set(files.map((f) => f.blob));
  let removed = 0;
  for (const name of await readdir(LIBRARY)) {
    if (name.endsWith(".bin") && !keep.has(name)) {
      await rm(join(LIBRARY, name));
      removed++;
    }
  }

  const sameList =
    previous &&
    previous.files.length === files.length &&
    previous.files.every((f, i) => f.hash === files[i].hash && f.name === files[i].name);
  if (!sameList || written || removed) {
    const index = { version: 1, salt: toBase64(salt), iterations: ITERATIONS, manifest: await encryptJson(key, { files }) };
    await writeFile(INDEX, `${JSON.stringify(index, null, 2)}\n`);
  }

  const songs = new Set(files.map((f) => f.name.replace(/\.[^.]+$/, ""))).size;
  console.log(`   ${songs} songs (${files.length} files): ${written} new or changed, ${removed} removed.`);
  return !sameList || written > 0 || removed > 0;
}

function upload() {
  const git = (...argv) => {
    const r = spawnSync("git", argv, { cwd: ROOT, encoding: "utf8" });
    if (r.status !== 0) throw new Error(`git ${argv.join(" ")} failed:\n${r.stderr || r.stdout}`);
    return r.stdout;
  };
  git("add", "--", "public/library");
  if (!git("diff", "--cached", "--name-only", "--", "public/library").trim()) return;
  git("commit", "-m", "Update music library", "--", "public/library");
  git("pull", "--rebase", "--autostash");
  git("push");
}
