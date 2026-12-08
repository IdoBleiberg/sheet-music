import { ACCEPT, importFiles, isAppleMobile, type ImportResult } from "../library/import";
import { deleteScore, listScores, updateScore, type ScoreSummary } from "../library/store";
import { actionSheet, h, toast } from "./dom";
import { themeButton } from "./theme";

export interface LibraryView {
  root: HTMLElement;
  dispose(): void;
}

export function libraryView(openScore: (id: string) => void): LibraryView {
  let scores: ScoreSummary[] = [];
  let query = "";

  const fileInput = h("input", { type: "file", multiple: true, hidden: true });
  if (!isAppleMobile()) fileInput.accept = ACCEPT;
  const search = h("input", { type: "search", placeholder: "Search", className: "search", autocapitalize: "off" });
  const grid = h("div", { className: "grid" });
  const empty = h(
    "div",
    { className: "empty" },
    h("p", { className: "empty-title" }, "No music yet"),
    h(
      "p",
      {},
      "Tap ",
      h("b", {}, "Import"),
      " and choose your converted .mxl files and their PDFs (for example from iCloud Drive or Google Drive). Choose several at once: a PDF and its .mxl with the same name become one score.",
    ),
  );

  const importButton = h("button", { className: "primary", onclick: () => fileInput.click() }, "Import");
  const root = h(
    "div",
    { className: "library" },
    h(
      "header",
      { className: "bar" },
      h("h1", {}, "Sheet Music"),
      h("div", { className: "bar-spacer" }),
      search,
      themeButton(),
      importButton,
    ),
    h("main", { className: "library-body" }, grid, empty),
    fileInput,
  );

  fileInput.addEventListener("change", async () => {
    const files = Array.from(fileInput.files ?? []);
    fileInput.value = "";
    if (!files.length) return;
    importButton.disabled = true;
    importButton.textContent = "Importing…";
    try {
      showImportResult(await importFiles(files));
    } catch (err) {
      toast(`Import failed: ${(err as Error).message}`);
    } finally {
      importButton.disabled = false;
      importButton.textContent = "Import";
      await refresh();
    }
  });

  search.addEventListener("input", () => {
    query = search.value.trim().toLowerCase();
    draw();
  });

  async function refresh() {
    scores = await listScores();
    draw();
  }

  function draw() {
    const shown = scores.filter((s) => !query || s.title.toLowerCase().includes(query));
    grid.replaceChildren(...shown.map(card));
    empty.hidden = scores.length > 0;
  }

  function card(score: ScoreSummary): HTMLElement {
    const menu = h("button", { className: "card-menu", ariaLabel: "More", textContent: "⋯" });
    menu.addEventListener("click", (e) => {
      e.stopPropagation();
      void cardMenu(score);
    });
    const el = h(
      "div",
      { className: "card", role: "button", tabIndex: 0 },
      h("div", { className: "card-art", style: `--hue:${hue(score.title)}` }, h("span", {}, "𝄞")),
      h("div", { className: "card-title" }, score.title),
      h(
        "div",
        { className: "card-tags" },
        score.hasMusic ? h("span", { className: "tag tag-play" }, "▶ Playable") : h("span", { className: "tag" }, "PDF only"),
        score.hasMusic && score.hasPdf ? h("span", { className: "tag" }, "+ PDF") : "",
      ),
      menu,
    );
    el.addEventListener("click", () => openScore(score.id));
    el.addEventListener("keydown", (e) => e.key === "Enter" && openScore(score.id));
    return el;
  }

  async function cardMenu(score: ScoreSummary) {
    await actionSheet(score.title, [
      {
        label: "Rename",
        run: async () => {
          const name = prompt("New name", score.title)?.trim();
          if (name && name !== score.title) await updateScore(score.id, { title: name });
        },
      },
      {
        label: "Delete",
        destructive: true,
        run: async () => {
          if (!confirm(`Delete "${score.title}" from this iPad?`)) return;
          await deleteScore(score.id);
          toast(`Deleted "${score.title}"`);
        },
      },
    ]);
    await refresh();
  }

  void refresh();
  return { root, dispose() {} };
}

function showImportResult(r: ImportResult) {
  const parts = [];
  if (r.added.length) parts.push(`Added ${r.added.length}`);
  if (r.updated.length) parts.push(`updated ${r.updated.length}`);
  if (r.duplicates.length) parts.push(`${r.duplicates.length} already in library`);
  if (r.ignored.length) parts.push(`${r.ignored.length} not music files`);
  toast(parts.join(", ") || "Nothing imported");
}

function hue(text: string): number {
  let n = 0;
  for (const c of text) n = (n * 31 + c.charCodeAt(0)) % 360;
  return n;
}
