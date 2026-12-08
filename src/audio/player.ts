import * as Tone from "tone";
import { getPiano, midiToNote, releaseAll } from "./instruments";
import type { ScoreRenderer } from "../score/render";

export type PlayerState = "stopped" | "loading" | "playing" | "paused";

const VELOCITY = 0.7;
const START_DELAY = 0.1; // seconds, so the first notes aren't clipped

/**
 * Plays a rendered score's timeline on the piano and moves the cursor in time with it.
 * Tempo is a factor of the score's own tempo (1 = as written).
 */
export class Player {
  state: PlayerState = "stopped";
  onStateChange: (state: PlayerState) => void = () => {};
  /** Where playback (re)starts: set by tapping a measure, kept on pause. */
  private startStep = 0;
  private tempo = 1;
  /** Notes are queued on the transport (cleared by halt). */
  private scheduled = false;

  constructor(private readonly score: ScoreRenderer) {}

  get position(): number {
    return this.state === "playing" ? this.score.currentStep : this.startStep;
  }

  async play(): Promise<void> {
    if (this.state === "playing" || this.state === "loading") return;
    if (!this.score.timeline.steps.length) return;
    this.setState("loading");
    let piano: Tone.Sampler;
    try {
      piano = await getPiano();
    } catch (err) {
      this.setState("stopped");
      throw err;
    }
    if ((this.state as PlayerState) !== "loading") return; // stopped while the piano loaded
    this.schedule(piano, this.startStep);
    this.setState("playing");
  }

  pause(): void {
    if (this.state !== "playing") return;
    this.startStep = this.score.currentStep;
    this.halt();
    this.setState("paused");
  }

  stop(): void {
    this.halt();
    this.startStep = 0;
    this.score.showStep(0);
    this.setState("stopped");
  }

  /** Jump to a step, e.g. a tapped measure. Keeps playing if it was. */
  seek(step: number): void {
    const wasPlaying = this.state === "playing";
    this.halt();
    this.startStep = step;
    this.score.showStep(step, false); // the tapped bar is already on screen
    if (wasPlaying) {
      this.state = "paused";
      void this.play();
    } else if (this.state === "stopped") {
      this.setState("paused");
    }
  }

  setTempo(factor: number): void {
    this.tempo = factor;
    if (this.state === "playing") this.seek(this.score.currentStep);
  }

  dispose(): void {
    this.halt();
  }

  private schedule(piano: Tone.Sampler, fromStep: number): void {
    this.scheduled = true;
    const transport = Tone.getTransport();
    const draw = Tone.getDraw();
    const { steps, events, duration } = this.score.timeline;
    const offset = steps[fromStep].time;
    const at = (time: number) => (time - offset) / this.tempo;

    if (this.score.currentStep !== fromStep) this.score.showStep(fromStep);

    for (const e of events) {
      if (e.step < fromStep) continue;
      const note = midiToNote(e.midi);
      const length = Math.max(0.05, e.duration / this.tempo);
      transport.schedule((t) => piano.triggerAttackRelease(note, length, t, VELOCITY), at(e.time));
    }
    for (let i = fromStep + 1; i < steps.length; i++) {
      const step = i;
      transport.schedule((t) => draw.schedule(() => this.score.showStep(step), t), at(steps[i].time));
    }
    transport.schedule(
      (t) => draw.schedule(() => {
        this.halt();
        this.startStep = 0;
        this.setState("stopped");
      }, t),
      at(duration) + 0.5,
    );

    transport.start(`+${START_DELAY}`);
  }

  private halt(): void {
    // nothing to stop if it never played (and don't start up the audio system just to stop it)
    if (!this.scheduled) return;
    this.scheduled = false;
    const transport = Tone.getTransport();
    transport.stop();
    transport.cancel(0);
    transport.position = 0;
    Tone.getDraw().cancel(0);
    releaseAll();
  }

  private setState(state: PlayerState): void {
    this.state = state;
    this.onStateChange(state);
  }
}

