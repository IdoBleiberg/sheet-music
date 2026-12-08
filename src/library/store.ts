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

/**
 * How a file is kept in IndexedDB. Safari (iPad, iPhone) often refuses to store Blob/File
 * objects ("Error preparing Blob/File data to be stored"), so files are kept as plain bytes.
 * Records saved as Blobs by other browsers are still read.
 */
type StoredFile = { data: ArrayBuffer; type: string } | Blob;
type StoredRecord = Omit<ScoreRecord, "music" | "pdf"> & { music?: StoredFile; pdf?: StoredFile };

interface Schema extends DBSchema {
  scores: { key: string; value: StoredRecord };
}

async function toStored(record: Partial<ScoreRecord>): Promise<Partial<StoredRecord>> {
  const out: Partial<StoredRecord> = { ...record };
  for (const field of ["music", "pdf"] as const) {
    const blob = record[field];
    if (blob) out[field] = { data: await blob.arrayBuffer(), type: blob.type };
  }
  return out;
}

function fromStored(record: StoredRecord): ScoreRecord {
  const { music, pdf, ...rest } = record;
  const toBlob = (file?: StoredFile) =>
    !file || file instanceof Blob ? file : new Blob([file.data], { type: file.type });
  return { ...rest, music: toBlob(music), pdf: toBlob(pdf) };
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
  return (await (await db()).getAll("scores")).map(fromStored);
}

export async function getScore(id: string): Promise<ScoreRecord | undefined> {
  const record = await (await db()).get("scores", id);
  return record && fromStored(record);
}

export async function putScore(record: ScoreRecord): Promise<void> {
  const stored = (await toStored(record)) as StoredRecord;
  await (await db()).put("scores", stored);
}

export async function updateScore(id: string, update: Partial<Omit<ScoreRecord, "id">>): Promise<void> {
  // read any files first: awaiting anything but the database inside a transaction ends it
  const patch = await toStored(update);
  const database = await db();
  const tx = database.transaction("scores", "readwrite");
  const current = await tx.store.get(id);
  if (current) await tx.store.put({ ...current, ...patch });
  await tx.done;
}

export async function deleteScore(id: string): Promise<void> {
  await (await db()).delete("scores", id);
}
