import { OpenSheetMusicDisplay, PointF2D } from "opensheetmusicdisplay";
import { buildTimeline, type Timeline } from "./timeline";

/**
 * Draws a MusicXML score into a scrolling element and owns its cursor.
 * The cursor position is tracked as a timeline step (see timeline.ts).
 */
export class ScoreRenderer {
  readonly osmd: OpenSheetMusicDisplay;
  timeline: Timeline = { steps: [], events: [], duration: 0 };
  /** Called whenever the cursor moves to another step. */
  onStep: (step: number) => void = () => {};
  private step = 0;

  constructor(
    host: HTMLElement,
    private readonly scroller: HTMLElement,
  ) {
    this.osmd = new OpenSheetMusicDisplay(host, {
      backend: "svg",
      autoResize: true,
      drawTitle: true,
      drawComposer: true,
      drawCredits: true,
      drawPartNames: false,
      followCursor: false,
      cursorsOptions: [{ type: 0, color: "#2f80ed", alpha: 0.35, follow: false }],
    });
    // A re-render (zoom, rotation) creates the cursor anew: put it back where playback is.
    this.osmd.OnRender = () => queueMicrotask(() => this.showStep(this.step, false));
  }

  async load(music: Blob, zoom: number, fallbackTitle: string): Promise<void> {
    await this.osmd.load(music);
    const sheet = this.osmd.Sheet;
    // Audiveris output has no title: use the song name rather than "Untitled Score"
    if (!sheet.TitleString?.trim() || /^untitled/i.test(sheet.TitleString)) sheet.TitleString = fallbackTitle;
    // OSMD doesn't wrap the title: shrink long ones so they fit the page
    this.osmd.EngravingRules.SheetTitleHeight = 4 * Math.min(1, 34 / Math.max(1, sheet.TitleString.length));
    this.osmd.Zoom = zoom;
    this.osmd.render();
    this.osmd.cursor.reset();
    this.osmd.cursor.show();
    this.timeline = buildTimeline(this.osmd.cursor.Iterator.clone());
    this.step = 0;
  }

  get currentStep(): number {
    return this.step;
  }

  setZoom(zoom: number): void {
    this.osmd.Zoom = zoom;
    this.osmd.render();
  }

  /** Moves the cursor to a step: one next() when playing along, a silent walk for jumps. */
  showStep(step: number, scroll = true): void {
    const cursor = this.osmd.cursor;
    if (!cursor?.Iterator) return;
    step = Math.max(0, Math.min(step, this.timeline.steps.length - 1));
    if (step === this.step + 1 && !cursor.Hidden) {
      cursor.next();
    } else {
      cursor.reset();
      const it = cursor.Iterator;
      for (let i = 0; i < step && !it.EndReached; i++) it.moveToNextVisibleVoiceEntry(false);
      cursor.update();
      cursor.show();
    }
    this.step = step;
    this.onStep(step);
    if (scroll) this.scrollToCursor();
  }

  /** Keeps the line being played in the top third of the screen. */
  scrollToCursor(smooth = true): void {
    const el = this.osmd.cursor?.cursorElement;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const view = this.scroller.getBoundingClientRect();
    const top = box.top - view.top;
    if (top < view.height * 0.1 || box.bottom - view.top > view.height * 0.85) {
      this.scroller.scrollTo({
        top: this.scroller.scrollTop + top - view.height * 0.25,
        behavior: smooth ? "smooth" : "auto",
      });
    }
  }

  /** The measure index (0-based) under a tap, or undefined if the tap missed the music. */
  measureAt(clientX: number, clientY: number): number | undefined {
    const sheet = this.osmd.GraphicSheet;
    if (!sheet) return undefined;
    try {
      const svgPoint = sheet.domToSvg(new PointF2D(clientX, clientY));
      const entry = sheet.GetNearestVoiceEntry(sheet.svgToOsmd(svgPoint));
      return entry?.parentStaffEntry?.parentMeasure?.parentSourceMeasure?.measureListIndex;
    } catch {
      return undefined;
    }
  }

  dispose(): void {
    this.osmd.setOptions({ autoResize: false });
    this.osmd.clear();
  }
}
