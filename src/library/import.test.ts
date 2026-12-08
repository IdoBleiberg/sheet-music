import { describe, expect, test } from "vitest";
import { keyFromFileName, planImport, titleFromFileName, type IncomingFile } from "./import";
import type { ScoreRecord } from "./store";

const file = (name: string, hash: string): IncomingFile => ({
  name,
  hash,
  kind: name.endsWith(".pdf") ? "pdf" : "music",
  blob: new Blob([hash]),
});

describe("file names", () => {
  test("titles drop the extension and the browser's (1) copy suffix", () => {
    expect(titleFromFileName("Wind – Akeboshi (1).pdf")).toBe("Wind – Akeboshi");
    expect(titleFromFileName("Piano_Man.mxl")).toBe("Piano Man");
  });

  test("a PDF and its MusicXML get the same key", () => {
    expect(keyFromFileName("What's My Age Again - blink-182.pdf")).toBe(
      keyFromFileName("What's My Age Again - blink-182.mxl"),
    );
    expect(keyFromFileName("Wind – Akeboshi (1).pdf")).toBe(keyFromFileName("wind - akeboshi.mxl"));
  });
});

describe("planImport", () => {
  test("pairs a PDF with its MusicXML into one score", () => {
    const { result, toSave } = planImport([file("Song.pdf", "p"), file("Song.mxl", "m")], []);
    expect(toSave).toHaveLength(1);
    expect(toSave[0]).toMatchObject({ title: "Song", pdfHash: "p", musicHash: "m" });
    expect(result.added).toEqual(["Song"]);
  });

  test("skips a file whose contents are already in the library, under any name", () => {
    const { result, toSave } = planImport([file("Wind.pdf", "same"), file("Wind (1).pdf", "same")], []);
    expect(toSave).toHaveLength(1);
    expect(result.duplicates).toEqual(["Wind (1).pdf"]);
  });

  test("adds MusicXML to a score that so far had only its PDF", () => {
    const existing: ScoreRecord = { id: "a", key: "song", title: "Song", addedAt: 1, pdf: new Blob(), pdfHash: "p" };
    const { result, toSave } = planImport([file("Song.mxl", "m")], [existing]);
    expect(toSave).toHaveLength(1);
    expect(toSave[0]).toMatchObject({ id: "a", pdfHash: "p", musicHash: "m" });
    expect(result.updated).toEqual(["Song"]);
  });
});
