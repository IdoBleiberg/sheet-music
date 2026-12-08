// The "legacy" build runs on older iPadOS/Safari versions too; the default one needs the newest.
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/**
 * The original PDF, a page (portrait) or two pages side by side (landscape) at a time.
 * Turn pages by swiping, tapping the left/right edge, or with arrow keys / a page-turner pedal.
 */
export class PdfView {
  private task?: PDFDocumentLoadingTask;
  private doc?: PDFDocumentProxy;
  private first = 0; // index of the left/only page shown
  private renderToken = 0;
  private readonly stage: HTMLDivElement;
  private readonly counter: HTMLDivElement;
  private readonly resizeObserver: ResizeObserver;
  private touchStartX?: number;

  constructor(private readonly root: HTMLElement) {
    root.classList.add("pdf-view");
    this.stage = document.createElement("div");
    this.stage.className = "pdf-stage";
    this.counter = document.createElement("div");
    this.counter.className = "pdf-counter";
    root.append(this.stage, this.counter);

    root.addEventListener("click", (e) => {
      const x = e.clientX - root.getBoundingClientRect().left;
      if (x < root.clientWidth * 0.3) this.turn(-1);
      else if (x > root.clientWidth * 0.7) this.turn(1);
    });
    root.addEventListener("touchstart", (e) => (this.touchStartX = e.touches[0]?.clientX), { passive: true });
    root.addEventListener("touchend", (e) => {
      const end = e.changedTouches[0]?.clientX;
      if (this.touchStartX === undefined || end === undefined) return;
      const dx = end - this.touchStartX;
      if (Math.abs(dx) > 50) this.turn(dx < 0 ? 1 : -1);
      this.touchStartX = undefined;
    });
    let lastSize = "";
    this.resizeObserver = new ResizeObserver(() => {
      const size = `${root.clientWidth}x${root.clientHeight}`;
      if (size !== lastSize) {
        lastSize = size;
        void this.draw();
      }
    });
    this.resizeObserver.observe(root);
  }

  async load(pdf: Blob): Promise<void> {
    this.task = pdfjs.getDocument({ data: new Uint8Array(await pdf.arrayBuffer()) });
    this.doc = await this.task.promise;
    this.first = 0;
    await this.draw();
  }

  /** Called for arrow keys / Bluetooth page turners while this view is showing. */
  turn(direction: 1 | -1): void {
    if (!this.doc) return;
    const per = this.pagesPerView();
    const next = Math.max(0, Math.min(this.first + direction * per, this.doc.numPages - 1));
    if (next === this.first) return;
    this.first = per === 2 ? next - (next % 2) : next;
    void this.draw();
  }

  dispose(): void {
    this.resizeObserver.disconnect();
    void this.task?.destroy();
  }

  private pagesPerView(): 1 | 2 {
    return this.root.clientWidth > this.root.clientHeight * 1.2 ? 2 : 1;
  }

  private async draw(): Promise<void> {
    const doc = this.doc;
    if (!doc || !this.root.clientWidth) return;
    const token = ++this.renderToken;
    const per = this.pagesPerView();
    if (per === 2) this.first -= this.first % 2;
    const indices = [this.first, this.first + 1].slice(0, per).filter((i) => i < doc.numPages);

    const gap = 12;
    const boxW = (this.root.clientWidth - gap * (per + 1)) / per;
    const boxH = this.root.clientHeight - gap * 2;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);

    const canvases = await Promise.all(
      indices.map(async (i) => {
        const page = await doc.getPage(i + 1);
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(boxW / base.width, boxH / base.height);
        const viewport = page.getViewport({ scale: scale * dpr });
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${Math.floor(base.width * scale)}px`;
        canvas.style.height = `${Math.floor(base.height * scale)}px`;
        await page.render({ canvas, viewport }).promise;
        return canvas;
      }),
    );
    if (token !== this.renderToken) return; // a newer draw started meanwhile
    this.stage.replaceChildren(...canvases);
    const shown = indices.map((i) => i + 1).join("–");
    this.counter.textContent = `${shown} / ${doc.numPages}`;
  }
}
