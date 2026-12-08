#!/usr/bin/env node
// Converts sheet-music PDFs to MusicXML (.mxl) with Audiveris, so the app can play them.
//
//   npm run convert                      -> every PDF in ~/Downloads/MuseScore
//   npm run convert -- "D:\My scores"    -> every PDF in that folder
//   npm run convert -- song.pdf --force  -> one file, converting again even if done before
//
// Results go to ./converted: "<Song>.mxl" next to a copy of "<Song>.pdf".
// Import both into the app on the iPad.

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "converted");
const DEFAULT_INPUT = join(homedir(), "Downloads", "MuseScore");

const args = process.argv.slice(2);
const force = args.includes("--force");
const inputs = args.filter((a) => !a.startsWith("--"));

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});

async function main() {
  const audiveris = findAudiveris();
  const pdfs = await collectPdfs(inputs.length ? inputs : [DEFAULT_INPUT]);
  if (!pdfs.length) throw new Error("No PDF files found.");
  await mkdir(OUT, { recursive: true });

  const seen = new Map(); // content hash -> title, to skip "Song (1).pdf" copies
  const summary = { converted: [], skipped: [], duplicates: [], failed: [] };

  for (const [i, pdf] of pdfs.entries()) {
    const title = titleOf(pdf);
    const hash = createHash("sha256").update(await readFile(pdf)).digest("hex");
    const label = `[${i + 1}/${pdfs.length}] ${title}`;

    if (seen.has(hash)) {
      console.log(`${label}: same file as "${seen.get(hash)}", skipped`);
      summary.duplicates.push(title);
      continue;
    }
    seen.set(hash, title);

    const mxlOut = join(OUT, `${title}.mxl`);
    const pdfOut = join(OUT, `${title}.pdf`);
    if (!force && existsSync(mxlOut)) {
      console.log(`${label}: already converted (use --force to redo)`);
      await writeFile(mxlOut, await setTitle(await readFile(mxlOut), title));
      if (!existsSync(pdfOut)) await copyFile(pdf, pdfOut);
      summary.skipped.push(title);
      continue;
    }

    console.log(`${label}: reading notes… (this takes a minute or two per song)`);
    const started = Date.now();
    try {
      const movements = await runAudiveris(audiveris, pdf);
      const merged = movements.length === 1 ? movements[0] : await mergeMovements(movements);
      await writeFile(mxlOut, await setTitle(merged, title));
      await copyFile(pdf, pdfOut);
      const secs = Math.round((Date.now() - started) / 1000);
      const note = movements.length > 1 ? ` (joined ${movements.length} sections)` : "";
      console.log(`${label}: done in ${secs}s${note}`);
      summary.converted.push(title);
    } catch (err) {
      console.log(`${label}: FAILED - ${err.message}`);
      // still copy the PDF, so it can be imported to the app for reading
      await copyFile(pdf, pdfOut).catch(() => {});
      summary.failed.push(title);
    }
  }

  console.log("\n──── Summary ────");
  console.log(`Converted:        ${summary.converted.length}`);
  if (summary.skipped.length) console.log(`Already done:     ${summary.skipped.length}`);
  if (summary.duplicates.length) console.log(`Duplicate PDFs:   ${summary.duplicates.length}`);
  if (summary.failed.length) console.log(`Failed:           ${summary.failed.length}  (${summary.failed.join(", ")})`);
  console.log(`\nFiles are in: ${OUT}`);
  console.log("Copy them to the iPad (iCloud Drive, Google Drive, OneDrive…) and use Import in the app.");
  if (summary.failed.length) process.exitCode = 2;
}

/** Audiveris' install location, or the AUDIVERIS environment variable. */
function findAudiveris() {
  const pf = process.env.ProgramFiles ?? "C:\\Program Files";
  const candidates = [
    process.env.AUDIVERIS,
    join(pf, "Audiveris", "Audiveris.exe"),
    join(pf, "Audiveris", "bin", "Audiveris.bat"),
    join(process.env.LOCALAPPDATA ?? "", "Programs", "Audiveris", "Audiveris.exe"),
    "/Applications/Audiveris.app/Contents/MacOS/Audiveris",
    "/opt/audiveris/bin/Audiveris",
  ].filter(Boolean);
  const found = candidates.find((p) => existsSync(p));
  if (!found) {
    throw new Error(
      "Audiveris isn't installed.\n" +
        "Install it from https://github.com/Audiveris/audiveris/releases (the windowsConsole .msi),\n" +
        "or set AUDIVERIS to the path of Audiveris.exe.",
    );
  }
  return found;
}

async function collectPdfs(paths) {
  const pdfs = [];
  for (const p of paths.map((x) => resolve(x))) {
    if (!existsSync(p)) throw new Error(`Not found: ${p}`);
    if ((await stat(p)).isDirectory()) {
      for (const name of (await readdir(p)).sort()) {
        if (name.toLowerCase().endsWith(".pdf")) pdfs.push(join(p, name));
      }
    } else if (p.toLowerCase().endsWith(".pdf")) {
      pdfs.push(p);
    }
  }
  return pdfs;
}

/** "Wind – Akeboshi (1).pdf" -> "Wind – Akeboshi" (same rule as the app). */
function titleOf(file) {
  return basename(file)
    .replace(/\.pdf$/i, "")
    .replace(/\s*\(\d+\)$/, "")
    .replace(/[<>:"/\\|?*]/g, " ")
    .trim();
}

/** Runs Audiveris on one PDF; returns the exported .mxl file(s), one per movement, in order. */
async function runAudiveris(exe, pdf) {
  const work = await mkdtemp(join(tmpdir(), "audiveris-"));
  try {
    // Copy to a plain name: Audiveris is happier without spaces and dashes like "–" in paths.
    const input = join(work, "score.pdf");
    await copyFile(pdf, input);
    const log = await run(exe, ["-batch", "-export", "-output", work, "--", input]);
    const mxls = (await findFiles(work, (n) => n.toLowerCase().endsWith(".mxl"))).sort(byMovement);
    if (!mxls.length) {
      const tail = log.trim().split(/\r?\n/).slice(-6).join("\n    ");
      throw new Error(`Audiveris produced no music.\n    ${tail}`);
    }
    return Promise.all(mxls.map((f) => readFile(f)));
  } finally {
    await rm(work, { recursive: true, force: true }).catch(() => {});
  }
}

function run(exe, argv) {
  return new Promise((resolvePromise, reject) => {
    const isBat = exe.toLowerCase().endsWith(".bat");
    const child = spawn(exe, argv, { shell: isBat, windowsHide: true });
    let log = "";
    child.stdout.on("data", (d) => (log += d));
    child.stderr.on("data", (d) => (log += d));
    child.on("error", reject);
    child.on("close", () => resolvePromise(log));
  });
}

async function findFiles(dir, match) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await findFiles(p, match)));
    else if (match(entry.name)) out.push(p);
  }
  return out;
}

/** score.mxl, score.mvt1.mxl, score.mvt2.mxl, … in that order */
function byMovement(a, b) {
  const n = (f) => Number(/\.mvt(\d+)\.mxl$/i.exec(f)?.[1] ?? 0);
  return n(a) - n(b);
}

// ---------------------------------------------------------------------------
// Audiveris starts a new "movement" when a system is indented (as on a first page),
// and exports each as its own file. Join them back into one score, part by part.

async function readMxl(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const container = await zip.file("META-INF/container.xml")?.async("string");
  const rootPath =
    container?.match(/full-path="([^"]+)"/)?.[1] ??
    Object.keys(zip.files).find((n) => !n.startsWith("META-INF") && /\.(xml|musicxml)$/i.test(n));
  if (!rootPath) throw new Error("not a MusicXML file");
  return { zip, rootPath, xml: await zip.file(rootPath).async("string") };
}

/** Audiveris leaves the title out (the app would show "Untitled Score"): write in the song name. */
async function setTitle(buffer, title) {
  const { zip, rootPath, xml } = await readMxl(buffer);
  if (/<work-title>[^<]*\S[^<]*<\/work-title>/.test(xml) || /<movement-title>[^<]*\S/.test(xml)) return buffer;
  const escaped = title.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const withTitle = xml.replace(/(<score-partwise\b[^>]*>)/, (tag) => `${tag}
  <work><work-title>${escaped}</work-title></work>`);
  zip.file(rootPath, withTitle);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

const PART_RE = /<part\s+id="([^"]+)"[^>]*>([\s\S]*?)<\/part>/g;

async function mergeMovements(buffers) {
  const first = await readMxl(buffers[0]);
  const baseParts = [...first.xml.matchAll(PART_RE)];
  const extra = baseParts.map(() => "");
  let measureNo = baseParts.length ? [...baseParts[0][2].matchAll(/<measure\b/g)].length : 0;

  for (const buffer of buffers.slice(1)) {
    const { xml } = await readMxl(buffer);
    const parts = [...xml.matchAll(PART_RE)];
    if (parts.length !== baseParts.length) {
      console.log(`    note: a section has ${parts.length} parts instead of ${baseParts.length}; joined by order`);
    }
    let added = 0;
    parts.slice(0, baseParts.length).forEach((part, i) => {
      // renumber so bar numbers keep counting up
      let n = measureNo;
      const body = part[2].replace(/<measure\b([^>]*?)\bnumber="[^"]*"/g, (_m, attrs) => `<measure${attrs}number="${++n}"`);
      extra[i] += body;
      added = Math.max(added, n - measureNo);
    });
    measureNo += added;
  }

  let i = 0;
  const xml = first.xml.replace(PART_RE, (whole) => whole.replace(/<\/part>$/, `${extra[i++]}</part>`));
  first.zip.file(first.rootPath, xml);
  return first.zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
