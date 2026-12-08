import { allRecords, putScore, type ScoreRecord } from "./store";

export type FileKind = "music" | "pdf";

/**
 * File types for the picker. Only used off iOS: iPadOS greys out any file whose type it
 * doesn't know (such as .mxl), so there the picker allows every file and import filters by name.
 */
export const ACCEPT = ".pdf,.mxl,.musicxml,.xml,application/pdf,application/vnd.recordare.musicxml,application/vnd.recordare.musicxml+xml";

/** iPhone, iPad, and iPadOS (which reports itself as a Mac but has a touch screen). */
export const isAppleMobile = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export function fileKind(name: string): FileKind | undefined {
  const lower = name.toLowerCase();
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".mxl") || lower.endsWith(".musicxml") || lower.endsWith(".xml")) return "music";
  return undefined;
}

/** "Wind – Akeboshi (1).pdf" -> "Wind – Akeboshi" */
export function titleFromFileName(name: string): string {
  return name
    .replace(/\.(pdf|mxl|musicxml|xml)$/i, "")
    .replace(/\s*\(\d+\)$/, "")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Same key for "Wind – Akeboshi (1).pdf" and "wind - akeboshi.mxl". */
export function keyFromFileName(name: string): string {
  return titleFromFileName(name)
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export async function sha256(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export interface IncomingFile {
  name: string;
  kind: FileKind;
  hash: string;
  blob: Blob;
}

export interface ImportResult {
  added: string[];
  updated: string[];
  duplicates: string[];
  ignored: string[];
}

/**
 * Decides what each file does to the library: skipped if its exact contents are already there,
 * otherwise attached to the score with the same name (a PDF next to its MusicXML, or a newer
 * conversion replacing an older one), otherwise a new score. Returns the records to save.
 */
export function planImport(files: IncomingFile[], existing: ScoreRecord[], now = Date.now()) {
  const result: ImportResult = { added: [], updated: [], duplicates: [], ignored: [] };
  const records = existing.map((r) => ({ ...r }));
  const changed = new Set<ScoreRecord>();
  const created = new Set<ScoreRecord>();

  // PDFs last, so a song's MusicXML and PDF imported together end up in one score either way
  for (const file of [...files].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "music" ? -1 : 1))) {
    if (records.some((r) => r.musicHash === file.hash || r.pdfHash === file.hash)) {
      result.duplicates.push(file.name);
      continue;
    }
    const key = keyFromFileName(file.name);
    let record = records.find((r) => r.key === key);
    if (!record) {
      record = { id: crypto.randomUUID(), key, title: titleFromFileName(file.name), addedAt: now };
      records.push(record);
      created.add(record);
    }
    if (file.kind === "music") {
      record.music = file.blob;
      record.musicName = file.name;
      record.musicHash = file.hash;
    } else {
      record.pdf = file.blob;
      record.pdfHash = file.hash;
    }
    changed.add(record);
  }

  for (const r of changed) (created.has(r) ? result.added : result.updated).push(r.title);
  return { result, toSave: [...changed] };
}

export async function importFiles(fileList: Iterable<File>): Promise<ImportResult> {
  const incoming: IncomingFile[] = [];
  const ignored: string[] = [];
  for (const file of fileList) {
    const kind = fileKind(file.name);
    if (!kind) {
      ignored.push(file.name);
      continue;
    }
    incoming.push({ name: file.name, kind, hash: await sha256(file), blob: file });
  }
  const { result, toSave } = planImport(incoming, await allRecords());
  for (const record of toSave) await putScore(record);
  result.ignored.push(...ignored);
  return result;
}
