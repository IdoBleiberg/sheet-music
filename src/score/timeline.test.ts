// @vitest-environment jsdom
import { describe, expect, test, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { OpenSheetMusicDisplay } from "opensheetmusicdisplay";
import { buildTimeline, firstStepOfMeasure, stepAtTime, type Timeline } from "./timeline";

let timeline: Timeline;

beforeAll(async () => {
  const div = document.createElement("div");
  document.body.appendChild(div);
  const osmd = new OpenSheetMusicDisplay(div, { autoResize: false, backend: "svg" });
  await osmd.load(readFileSync("src/score/__fixtures__/simple.musicxml", "utf8"));
  timeline = buildTimeline(osmd.Sheet.MusicPartManager.getIterator());
});

describe("buildTimeline", () => {
  test("times each cursor step using the tempo in force", () => {
    // 4 quarters at 120 bpm (0.5 s each), then at 60 bpm: half (tied), quarter (tie end), quarter rest
    expect(timeline.steps.map((s) => s.time)).toEqual([0, 0.5, 1, 1.5, 2, 4, 5]);
    expect(timeline.steps.map((s) => s.measureIndex)).toEqual([0, 0, 0, 0, 1, 1, 1]);
    expect(timeline.steps.map((s) => s.bpm)).toEqual([120, 120, 120, 120, 60, 60, 60]);
  });

  test("plays pitches as MIDI numbers, chords together, ties held and rests silent", () => {
    const events = timeline.events.map((e) => [e.midi, e.time, e.duration, e.step]);
    expect(events).toEqual([
      [60, 0, 0.5, 0], // C4
      [62, 0.5, 0.5, 1], // D4
      [64, 1, 0.5, 2], // E4
      [67, 1.5, 0.5, 3], // G4 + C5 chord
      [72, 1.5, 0.5, 3],
      [69, 2, 3, 4], // A4 half tied to a quarter at 60 bpm: 3 s, struck once
    ]);
  });

  test("reports the total length", () => {
    expect(timeline.duration).toBe(5);
  });
});

describe("lookups", () => {
  test("stepAtTime finds the step sounding at a time", () => {
    expect(stepAtTime(timeline, 0)).toBe(0);
    expect(stepAtTime(timeline, 0.7)).toBe(1);
    expect(stepAtTime(timeline, 3.9)).toBe(4);
    expect(stepAtTime(timeline, 99)).toBe(6);
  });

  test("firstStepOfMeasure finds where a measure starts", () => {
    expect(firstStepOfMeasure(timeline, 1)).toBe(4);
    expect(firstStepOfMeasure(timeline, 7)).toBeUndefined();
  });
});
