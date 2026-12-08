import * as Tone from "tone";

// Salamander Grand Piano (CC-BY 3.0, Alexander Holm), every minor third from A0 to C8.
// Tone.Sampler pitch-shifts the nearest sample for the notes in between.
const SAMPLE_NAMES = ["A0", ...[1, 2, 3, 4, 5, 6, 7].flatMap((o) => [`C${o}`, `Ds${o}`, `Fs${o}`, `A${o}`]), "C8"];

let pianoPromise: Promise<Tone.Sampler> | undefined;
let volumeNode: Tone.Volume | undefined;
let loadedPiano: Tone.Sampler | undefined;
let volumeLevel = 0.8;

/**
 * Starts the audio engine and loads the piano. Must first be called from a tap:
 * iOS only lets a page make sound after the user has touched it.
 */
export async function getPiano(): Promise<Tone.Sampler> {
  if (!("AudioContext" in window) && !("webkitAudioContext" in window)) {
    throw new Error("this browser can't play audio");
  }
  // set "playback" before the audio starts, or iOS keeps it muted by the silent switch
  setAudioSessionToPlayback();
  await Tone.start();
  pianoPromise ??= new Promise<Tone.Sampler>((resolve, reject) => {
    volumeNode = new Tone.Volume(0).toDestination();
    setVolume(volumeLevel);
    const urls = Object.fromEntries(SAMPLE_NAMES.map((n) => [n.replace("s", "#"), `${n}.mp3`]));
    const sampler = new Tone.Sampler({
      urls,
      baseUrl: `${import.meta.env.BASE_URL}samples/`,
      release: 1,
      onload: () => {
        loadedPiano = sampler;
        resolve(sampler);
      },
      onerror: (err) => {
        pianoPromise = undefined;
        reject(err);
      },
    }).connect(volumeNode);
  });
  return pianoPromise;
}

/** Silences every sounding note (no-op before the piano is loaded). */
export function releaseAll(): void {
  loadedPiano?.releaseAll();
}

/** 0..1 */
export function setVolume(level: number): void {
  volumeLevel = level;
  if (!volumeNode) return;
  volumeNode.mute = level <= 0;
  volumeNode.volume.value = level > 0 ? Tone.gainToDb(level) : -Infinity;
}

/** Play through the speaker even when the iPad/iPhone is set to silent (Safari 16.4+). */
function setAudioSessionToPlayback(): void {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) {
    try {
      session.type = "playback";
    } catch {
      // ignore
    }
  }
}

export function midiToNote(midi: number): string {
  return Tone.Frequency(midi, "midi").toNote();
}
