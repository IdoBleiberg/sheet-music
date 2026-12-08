import { setVolume } from "../audio/instruments";
import { Player, type PlayerState } from "../audio/player";
import { getScore, updateScore, type ScoreRecord } from "../library/store";
import type { PdfView } from "../pdf/pdfView";
import { ScoreRenderer } from "../score/render";
import { firstStepOfMeasure } from "../score/timeline";
import { h, toast } from "./dom";
import { themeButton } from "./theme";

type Mode = "score" | "pdf";

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 2.5;
const VOLUME_KEY = "volume";

export interface ScoreView {
  root: HTMLElement;
  dispose(): void;
}

export function scoreView(id: string, goBack: () => void): ScoreView {
  let record: ScoreRecord | undefined;
  let renderer: ScoreRenderer | undefined;
  let player: Player | undefined;
  let pdf: PdfView | undefined;
  let pdfLoaded: Promise<void> | undefined;
  let mode: Mode = "score";
  let zoom = 1;
  let disposed = false;

  // --- elements -----------------------------------------------------------
  const title = h("div", { className: "bar-title" }, "…");
  const scoreTab = h("button", { onclick: () => setMode("score") }, "Score");
  const pdfTab = h("button", { onclick: () => setMode("pdf") }, "Original");
  const zoomOut = h("button", { className: "icon", title: "Smaller", onclick: () => changeZoom(-0.1) }, "−");
  const zoomIn = h("button", { className: "icon", title: "Bigger", onclick: () => changeZoom(0.1) }, "+");
  const zoomGroup = h("div", { className: "group" }, zoomOut, zoomIn);

  const host = h("div", { className: "score-host" });
  const scroll = h("div", { className: "score-scroll" }, host);
  const pdfRoot = h("div", { className: "pdf-root", hidden: true });
  const status = h("div", { className: "status" }, "Loading…");

  const playButton = h("button", { className: "play", ariaLabel: "Play", onclick: () => togglePlay() }, "▶");
  const rewindButton = h("button", { className: "icon", title: "Back to start", onclick: () => player?.stop() }, "⏮");
  const position = h("div", { className: "position" }, "");
  const tempoInput = h("input", { type: "range", min: "25", max: "200", step: "5", value: "100", ariaLabel: "Tempo" });
  const tempoLabel = h("span", { className: "tempo-label" }, "100%");
  const bpmLabel = h("span", { className: "bpm-label" }, "");
  const volumeInput = h("input", {
    type: "range",
    min: "0",
    max: "1",
    step: "0.05",
    value: localStorage.getItem(VOLUME_KEY) ?? "0.8",
    ariaLabel: "Volume",
  });
  const transport = h(
    "footer",
    { className: "transport", hidden: true },
    rewindButton,
    playButton,
    position,
    h("label", { className: "slider" }, h("span", {}, "Tempo"), tempoInput, tempoLabel, bpmLabel),
    h("label", { className: "slider volume" }, h("span", {}, "🔊"), volumeInput),
  );

  const root = h(
    "div",
    { className: "score-screen" },
    h(
      "header",
      { className: "bar" },
      h("button", { className: "back", onclick: goBack }, "‹ Library"),
      title,
      h("div", { className: "segmented" }, scoreTab, pdfTab),
      zoomGroup,
      themeButton(),
    ),
    h("div", { className: "score-body" }, scroll, pdfRoot, status),
    transport,
  );

  // --- behaviour ----------------------------------------------------------
  function setMode(next: Mode) {
    if (next === "pdf" && !record?.pdf) return;
    if (next === "score" && !renderer) return;
    mode = next;
    scoreTab.classList.toggle("active", mode === "score");
    pdfTab.classList.toggle("active", mode === "pdf");
    scroll.hidden = mode !== "score";
    pdfRoot.hidden = mode !== "pdf";
    zoomGroup.hidden = mode !== "score";
    if (mode === "pdf" && record?.pdf && !pdfLoaded) {
      const file = record.pdf;
      // pdf.js is big: fetch it the first time a PDF is opened, not when the app starts
      pdfLoaded = import("../pdf/pdfView")
        .then(({ PdfView }) => {
          if (disposed) return;
          pdf = new PdfView(pdfRoot);
          return pdf.load(file);
        })
        .catch((err) => toast(`Couldn't open the PDF: ${err.message}`));
    }
  }

  function changeZoom(delta: number) {
    if (!renderer) return;
    zoom = Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom + delta)) * 10) / 10;
    renderer.setZoom(zoom);
    void updateScore(id, { zoom });
  }

  async function togglePlay() {
    if (!player) return;
    try {
      if (player.state === "playing") player.pause();
      else await player.play();
    } catch (err) {
      console.error(err);
      toast(`Couldn't start the sound: ${(err as Error).message}`);
    }
  }

  function showState(state: PlayerState) {
    playButton.textContent = state === "playing" ? "⏸" : state === "loading" ? "…" : "▶";
    playButton.ariaLabel = state === "playing" ? "Pause" : "Play";
    root.classList.toggle("playing", state === "playing");
    if (state === "playing") void keepScreenOn();
  }

  /** "♩ = 132": the speed actually played at this point of the score. */
  function showBpm(step = renderer?.currentStep ?? 0) {
    const bpm = renderer?.timeline.steps[step]?.bpm;
    bpmLabel.textContent = bpm ? `♩ = ${Math.round((bpm * Number(tempoInput.value)) / 100)}` : "";
  }

  function showPosition(step: number) {
    showBpm(step);
    const sheetMeasures = renderer?.osmd.Sheet?.SourceMeasures;
    const measureIndex = renderer?.timeline.steps[step]?.measureIndex ?? 0;
    const number = sheetMeasures?.[measureIndex]?.MeasureNumber ?? measureIndex + 1;
    const total = sheetMeasures?.length ?? 0;
    position.textContent = total ? `Bar ${number} / ${total}` : "";
  }

  // Tap a bar to play from there.
  scroll.addEventListener("click", (e) => {
    if (!renderer || !player) return;
    const measure = renderer.measureAt(e.clientX, e.clientY);
    if (measure === undefined) return;
    const step = firstStepOfMeasure(renderer.timeline, measure);
    if (step !== undefined) player.seek(step);
  });

  tempoInput.addEventListener("input", () => {
    const percent = Number(tempoInput.value);
    tempoLabel.textContent = `${percent}%`;
    showBpm();
    player?.setTempo(percent / 100);
  });
  tempoInput.addEventListener("change", () => void updateScore(id, { tempo: Number(tempoInput.value) }));

  volumeInput.addEventListener("input", () => {
    setVolume(Number(volumeInput.value));
    localStorage.setItem(VOLUME_KEY, volumeInput.value);
  });

  // Keyboard and Bluetooth page-turner pedals (they send arrow / page keys).
  function onKey(e: KeyboardEvent) {
    if ((e.target as HTMLElement)?.tagName === "INPUT" && (e.target as HTMLInputElement).type !== "range") return;
    const forward = ["ArrowRight", "ArrowDown", "PageDown"].includes(e.key);
    const backward = ["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key);
    if (e.key === " ") {
      e.preventDefault();
      void togglePlay();
    } else if (forward || backward) {
      e.preventDefault();
      if (mode === "pdf") pdf?.turn(forward ? 1 : -1);
      else scroll.scrollBy({ top: (forward ? 1 : -1) * scroll.clientHeight * 0.8, behavior: "smooth" });
    }
  }
  document.addEventListener("keydown", onKey);

  // Keep the iPad from dimming while the music is up.
  let wakeLock: WakeLockSentinel | undefined;
  async function keepScreenOn() {
    if (wakeLock && !wakeLock.released) return;
    try {
      wakeLock = await navigator.wakeLock?.request("screen");
    } catch {
      // not supported or not allowed right now
    }
  }
  const onVisible = () => document.visibilityState === "visible" && void keepScreenOn();
  document.addEventListener("visibilitychange", onVisible);

  // --- load ---------------------------------------------------------------
  void (async () => {
    record = await getScore(id);
    if (disposed) return;
    if (!record) {
      status.textContent = "This score isn't in the library anymore.";
      return;
    }
    title.textContent = record.title;
    document.title = record.title;
    zoom = record.zoom ?? (window.innerWidth >= 1000 ? 1.1 : 0.9);
    tempoInput.value = String(record.tempo ?? 100);
    tempoLabel.textContent = `${tempoInput.value}%`;
    pdfTab.disabled = !record.pdf;
    void keepScreenOn();

    if (record.music) {
      try {
        renderer = new ScoreRenderer(host, scroll);
        await renderer.load(record.music, zoom, record.title);
        if (disposed) return;
        player = new Player(renderer);
        player.setTempo(Number(tempoInput.value) / 100);
        player.onStateChange = showState;
        renderer.onStep = showPosition;
        setVolume(Number(volumeInput.value));
        showPosition(0);
        transport.hidden = false;
        status.hidden = true;
        setMode("score");
        return;
      } catch (err) {
        renderer?.dispose();
        renderer = undefined;
        toast(`Couldn't read the MusicXML (${(err as Error).message}). Showing the PDF.`);
      }
    }
    scoreTab.disabled = true;
    if (record.pdf) {
      status.hidden = true;
      setMode("pdf");
    } else {
      status.textContent = "This score has no file that can be shown.";
    }
  })();

  return {
    root,
    dispose() {
      disposed = true;
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onVisible);
      void wakeLock?.release().catch(() => {});
      player?.dispose();
      renderer?.dispose();
      pdf?.dispose();
    },
  };
}
