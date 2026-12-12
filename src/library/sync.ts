import { fileKind, planImport, type ImportResult, type IncomingFile } from "./import";
import { allRecords, putScore } from "./store";
import { decrypt, decryptJson, deriveKey, fromBase64, sha256Hex, type Manifest, type VaultIndex } from "./vault";

/**
 * Brings in the songs the computer published (tools/sync.mjs) to library/ on the website.
 * Only files this device hasn't got yet are downloaded. A song deleted on this device
 * stays deleted: its files are remembered as already synced.
 */

const PASSWORD_KEY = "library-password";
const SYNCED_KEY = "library-synced-hashes";
const LIBRARY_URL = `${import.meta.env.BASE_URL}library/`;

export type SyncOutcome =
  | { status: "no-library" } // nothing published from a computer
  | { status: "offline" }
  | { status: "needs-password"; wrong: boolean }
  | { status: "done"; result: ImportResult };

export const hasPassword = () => !!localStorage.getItem(PASSWORD_KEY);
export const setPassword = (password: string) => localStorage.setItem(PASSWORD_KEY, password);

let running: Promise<SyncOutcome> | undefined;

/** One sync at a time; calls during a sync share its result. */
export function syncLibrary(onProgress: (text: string) => void = () => {}): Promise<SyncOutcome> {
  running ??= run(onProgress).finally(() => (running = undefined));
  return running;
}

async function run(onProgress: (text: string) => void): Promise<SyncOutcome> {
  let index: VaultIndex;
  try {
    const response = await fetch(`${LIBRARY_URL}index.json`, { cache: "no-store" });
    if (response.status === 404) return { status: "no-library" };
    if (!response.ok) return { status: "offline" };
    index = await response.json();
  } catch {
    return { status: "offline" };
  }

  const password = localStorage.getItem(PASSWORD_KEY);
  if (!password) return { status: "needs-password", wrong: false };
  let manifest: Manifest;
  let key: CryptoKey;
  try {
    key = await deriveKey(password, fromBase64(index.salt), index.iterations);
    manifest = await decryptJson<Manifest>(key, index.manifest);
  } catch {
    localStorage.removeItem(PASSWORD_KEY);
    return { status: "needs-password", wrong: true };
  }

  const synced = new Set<string>(JSON.parse(localStorage.getItem(SYNCED_KEY) ?? "[]"));
  const existing = await allRecords();
  const have = new Set(existing.flatMap((r) => [r.musicHash, r.pdfHash]));
  const todo = manifest.files.filter((f) => fileKind(f.name) && !have.has(f.hash) && !synced.has(f.hash));

  const incoming: IncomingFile[] = [];
  for (const [i, file] of todo.entries()) {
    onProgress(`Getting your music… ${i + 1} of ${todo.length}`);
    try {
      const response = await fetch(`${LIBRARY_URL}${file.blob}`, { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bytes = await decrypt(key, new Uint8Array(await response.arrayBuffer()));
      if ((await sha256Hex(bytes)) !== file.hash) throw new Error("damaged download");
      incoming.push({
        name: file.name,
        kind: fileKind(file.name)!,
        hash: file.hash,
        blob: new Blob([bytes as BlobPart]),
      });
    } catch (err) {
      console.warn(`Couldn't get ${file.name}`, err);
    }
  }

  const { result, toSave } = planImport(incoming, existing);
  for (const record of toSave) await putScore(record);
  for (const file of incoming) synced.add(file.hash);
  for (const file of manifest.files) if (have.has(file.hash)) synced.add(file.hash);
  localStorage.setItem(SYNCED_KEY, JSON.stringify([...synced]));
  return { status: "done", result };
}
