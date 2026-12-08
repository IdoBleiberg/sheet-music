import { openDB, type DBSchema, type IDBPDatabase } from "idb";

export interface ScoreRecord {
  id: string;
  title: string;
  /** Normalised file name, used to pair a PDF with its MusicXML. */
  key: string;
  addedAt: number;
  openedAt?: number;
  music?: Blob; // MusicXML (.mxl compressed, or plain .musicxml/.xml)
  musicName?: string;
  musicHash?: string;
  pdf?: Blob;
  pdfHash?: string;
  /** Per-score view settings. */
  zoom?: number;
  tempo?: number; // percent
}

/** What the library list needs, without loading the files. */
export type ScoreSummary = Pick<ScoreRecord, "id" | "title" | "addedAt" | "openedAt"> & {
  hasMusic: boolean;
  hasPdf: boolean;
};

interface Schema extends DBSchema {
  scores: { key: string; value: ScoreRecord };
}

let dbPromise: Promise<IDBPDatabase<Schema>> | undefined;

function db() {
  dbPromise ??= openDB<Schema>("sheet-music", 1, {
    upgrade(database) {
      database.createObjectStore("scores", { keyPath: "id" });
    },
  });
  return dbPromise;
}

/** Ask Safari not to evict the library when the iPad runs low on space. */
export async function requestPersistentStorage(): Promise<void> {
  try {
    if (navigator.storage?.persisted && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch {
    // not supported: nothing to do
  }
}

export async function listScores(): Promise<ScoreSummary[]> {
  const all = await (await db()).getAll("scores");
  return all
    .map((r) => ({
      id: r.id,
      title: r.title,
      addedAt: r.addedAt,
      openedAt: r.openedAt,
      hasMusic: !!r.music,
      hasPdf: !!r.pdf,
    }))
    .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true }));
}

export async function allRecords(): Promise<ScoreRecord[]> {
  return (await db()).getAll("scores");
}

export async function getScore(id: string): Promise<ScoreRecord | undefined> {
  return (await db()).get("scores", id);
}

export async function putScore(record: ScoreRecord): Promise<void> {
  await (await db()).put("scores", record);
}

export async function updateScore(id: string, patch: Partial<Omit<ScoreRecord, "id">>): Promise<void> {
  const database = await db();
  const tx = database.transaction("scores", "readwrite");
  const current = await tx.store.get(id);
  if (current) await tx.store.put({ ...current, ...patch });
  await tx.done;
}

export async function deleteScore(id: string): Promise<void> {
  await (await db()).delete("scores", id);
}
