import type { MusicPartManagerIterator, Note } from "opensheetmusicdisplay";

/** One sounding note, timed in seconds at 100% tempo. */
export interface NoteEvent {
  midi: number;
  time: number;
  duration: number;
  staff: number;
  /** Index of the cursor step that starts this note. */
  step: number;
}

/** One cursor position (what cursor.next() moves to), timed in seconds at 100% tempo. */
export interface Step {
  time: number;
  measureIndex: number;
  /** Tempo in force, quarter notes per minute. */
  bpm: number;
}

export interface Timeline {
  steps: Step[];
  events: NoteEvent[];
  /** Total length in seconds at 100% tempo. */
  duration: number;
}

const DEFAULT_BPM = 100;
const MAX_STEPS = 50_000; // guards against a malformed score looping forever

/** Seconds for a length given in whole notes at a tempo in quarter notes per minute. */
const wholeNotesToSeconds = (wholeNotes: number, bpm: number) => (wholeNotes * 4 * 60) / bpm;

/**
 * Walks the score the same way the OSMD cursor does (moveToNextVisibleVoiceEntry), so that
 * step i of the timeline is exactly where the cursor is after i calls of cursor.next().
 * Pass a clone of the cursor's iterator right after cursor.reset().
 */
export function buildTimeline(iterator: MusicPartManagerIterator): Timeline {
  const steps: Step[] = [];
  const events: NoteEvent[] = [];

  let seconds = 0;
  let prevWhole: number | undefined;
  let prevBpm = DEFAULT_BPM;

  while (!iterator.EndReached && steps.length < MAX_STEPS) {
    const whole = iterator.CurrentEnrolledTimestamp.RealValue;
    const bpm = validBpm(iterator.CurrentBpm, prevBpm);
    if (prevWhole !== undefined) seconds += wholeNotesToSeconds(Math.max(0, whole - prevWhole), prevBpm);

    const step = steps.length;
    steps.push({ time: seconds, measureIndex: iterator.CurrentMeasureIndex, bpm });

    for (const voiceEntry of iterator.CurrentVoiceEntries) {
      if (voiceEntry.IsGrace) continue;
      for (const note of voiceEntry.Notes) {
        const length = soundingLength(note);
        if (length === undefined) continue;
        events.push({
          midi: note.halfTone + 12,
          time: seconds,
          duration: wholeNotesToSeconds(length, bpm),
          staff: note.ParentStaffEntry?.ParentStaff?.Id ?? 0,
          step,
        });
      }
    }

    prevWhole = whole;
    prevBpm = bpm;
    iterator.moveToNextVisibleVoiceEntry(false);
  }

  const lastEnd = events.reduce((end, e) => Math.max(end, e.time + e.duration), 0);
  return { steps, events, duration: Math.max(lastEnd, steps.at(-1)?.time ?? 0) };
}

function validBpm(bpm: number, fallback: number): number {
  return Number.isFinite(bpm) && bpm >= 10 && bpm <= 400 ? bpm : fallback;
}

/** Length in whole notes the note sounds for, or undefined if it shouldn't be (re)struck. */
function soundingLength(note: Note): number | undefined {
  if (note.isRest()) return undefined;
  const tie = note.NoteTie;
  if (tie) {
    if (tie.StartNote !== note) return undefined; // continuation of a held note
    return tie.Duration.RealValue;
  }
  return note.Length.RealValue;
}

/** Index of the last step that starts at or before the given time. */
export function stepAtTime(timeline: Timeline, time: number): number {
  const { steps } = timeline;
  let lo = 0;
  let hi = steps.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (steps[mid].time <= time + 1e-6) lo = mid;
    else hi = mid - 1;
  }
  return Math.max(0, lo);
}

/** First step in the given measure (first pass of a repeat), or undefined. */
export function firstStepOfMeasure(timeline: Timeline, measureIndex: number): number | undefined {
  const i = timeline.steps.findIndex((s) => s.measureIndex === measureIndex);
  return i < 0 ? undefined : i;
}
