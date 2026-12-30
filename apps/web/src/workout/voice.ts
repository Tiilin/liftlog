import { audioContext, keepPlaying } from "./sound";

/**
 * The guide's voice in yoga: recorded beforehand with Kokoro (an open speech model, Apache 2.0), so it is the same calm
 * voice on every phone. All lines of a voice are one MP3 file, and an index says where in it each line is.
 */
export const VOICES = ["soft", "warm", "clear"] as const;
export type Voice = (typeof VOICES)[number];
type Index = Record<string, [from: number, bytes: number]>;

let base = "/voice/";
export const setVoiceBase = (url: string) => { base = url; };

const loaded = new Map<Voice, Promise<{ index: Index; sound: ArrayBuffer }>>();
function load(voice: Voice) {
  let v = loaded.get(voice);
  if (!v) {
    const get = async (file: string) => { const r = await fetch(base + file); if (!r.ok) throw new Error(`${file}: ${r.status}`); return r; };
    v = Promise.all([get(`${voice}.json`).then((r) => r.json() as Promise<Index>), get(`${voice}.mp3`).then((r) => r.arrayBuffer())]).then(([index, sound]) => ({ index, sound }));
    // Tried again the next time it is needed.
    v.catch(() => loaded.delete(voice));
    loaded.set(voice, v);
  }
  return v;
}

/** From a tap: iOS plays nothing before one. Starts to fetch the voice, too. */
export function primeVoice(voice: Voice) {
  keepPlaying(true);
  load(voice).catch(() => { /* The bells and the screen still guide. */ });
}

let turn = 0;
let now: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
/** Says it `after` some seconds, in place of what it was saying. */
export async function speak(voice: Voice, text: string, after = 0): Promise<void> {
  fade();
  const mine = ++turn, due = performance.now() + after * 1000;
  try {
    const { index, sound } = await load(voice), c = audioContext(), at = index[text];
    if (!c || !at || mine !== turn) return;
    const clip = await c.decodeAudioData(sound.slice(at[0], at[0] + at[1]));
    if (mine !== turn) return;
    const source = c.createBufferSource(), gain = c.createGain();
    source.buffer = clip;
    source.connect(gain).connect(c.destination);
    source.start(c.currentTime + Math.max(0, (due - performance.now()) / 1000));
    now = { source, gain };
  } catch {
    // No voice this time.
  }
}
/** Lets the voice die away instead of cutting it off. */
function fade() {
  const c = audioContext();
  if (!now || !c) return;
  try { now.gain.gain.setTargetAtTime(0, c.currentTime, 0.08); now.source.stop(c.currentTime + 0.5); } catch { /* already over */ }
  now = null;
}
export const hush = () => { turn++; fade(); };
