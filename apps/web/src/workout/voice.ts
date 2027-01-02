import { useSyncExternalStore } from "react";

/**
 * The guide in yoga and stretching: voices recorded beforehand with Kokoro (an open speech model, Apache 2.0), so it is
 * the same voice on every phone, and a singing bowl. Played by ordinary media elements and not Web Audio, because an iPhone
 * plays those also when it is on silent. The files (apps/web/voice) hold MP3 clips in base64 by the line they say, and
 * come from jsDelivr at a fixed commit. New recordings need a new commit here, see apps/web/voice/README.md.
 */
type Sounds = "voice" | "bell";
/** Files with spoken lines: yoga and stretching each have their own, so that nobody downloads both for one of them. */
export type Lines = "voice" | "stretch";
type Clips = Record<string, string>;

/** Each file has a commit of its own, so that a new recording of one doesn't make phones fetch the others again. */
const YOGA = "ff5a64b9296bed745f7ed455b3fe6df5e1f7578d";
const COMMIT: Record<Sounds | Lines, string> = { voice: YOGA, bell: YOGA, stretch: "7fa007441eb375e4e884cdd27055e63a60b4129d" };
const urlFor = (name: Sounds | Lines) => `https://cdn.jsdelivr.net/gh/Tiilin/liftlog@${COMMIT[name]}/apps/web/voice/${name}.json`;

const loaded = new Map<string, Promise<Clips>>();
export function loadClips(name: Sounds | Lines): Promise<Clips> {
  let clips = loaded.get(name);
  if (!clips) {
    clips = fetch(urlFor(name)).then((r) => { if (!r.ok) throw new Error(`${name}: ${r.status}`); return r.json() as Promise<Clips>; });
    // Tried again the next time it is needed.
    clips.catch(() => loaded.delete(name));
    loaded.set(name, clips);
  }
  return clips;
}

/** Whether the last sound failed to start, so that the screen can say so. */
let trouble = false;
const listeners = new Set<() => void>();
const setTrouble = (on: boolean) => { if (on === trouble) return; trouble = on; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useGuideTrouble = () => useSyncExternalStore(subscribe, () => trouble, () => false);

/** 50 ms of silence, 8 kHz. */
const SILENCE = (() => {
  const n = 400, b = new Uint8Array(44 + n).fill(128), v = new DataView(b.buffer), text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF"); v.setUint32(4, 36 + n, true); text(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); text(36, "data"); v.setUint32(40, n, true);
  return `data:audio/wav;base64,${btoa(String.fromCharCode(...b))}`;
})();

/** One element for each kind of sound. An element that has played once from a tap may play again later without one. */
const players: Partial<Record<Sounds, HTMLAudioElement>> = {};
const player = (kind: Sounds) => (players[kind] ??= new Audio());
async function start(kind: Sounds, src: string): Promise<void> {
  const el = player(kind);
  el.src = src;
  try {
    await el.play();
    setTrouble(false);
  } catch (e) {
    // Replaced by the next sound before it started: nothing is wrong.
    if ((e as Error).name !== "AbortError") setTrouble(true);
  }
}
const urls = new Map<string, string>();
function urlOf(clip: string): string {
  let url = urls.get(clip);
  if (!url) urls.set(clip, (url = URL.createObjectURL(new Blob([Uint8Array.from(atob(clip), (c) => c.charCodeAt(0))], { type: "audio/mpeg" }))));
  return url;
}

/** From a tap, because iOS plays nothing before one. Starts to fetch the sounds, too. */
export function primeGuide(voice: boolean, lines: Lines = "voice") {
  // The timer's sounds ask for a kind of audio that is quiet when the phone is on silent.
  const { audioSession } = navigator as Navigator & { audioSession?: { type: string } };
  try { if (audioSession) audioSession.type = "auto"; } catch { /* older iOS */ }
  void start("voice", SILENCE);
  void start("bell", SILENCE);
  for (const name of voice ? ([lines, "bell"] as const) : (["bell"] as const)) loadClips(name).catch(() => setTrouble(true));
}

let turn = 0;
/** Says it `after` some seconds, in place of what it was saying. */
export async function speak(text: string, after = 0, lines: Lines = "voice"): Promise<void> {
  hush();
  const mine = turn, due = performance.now() + after * 1000;
  const clip = (await loadClips(lines).catch(() => null))?.[text];
  if (!clip) return;
  await new Promise((done) => setTimeout(done, Math.max(0, due - performance.now())));
  if (mine === turn) await start("voice", urlOf(clip));
}
export function hush() {
  turn++;
  players.voice?.pause();
}

/** A singing bowl, once or twice: time for the next pose. Nobody should be startled by it. */
export function playBowl(times: 1 | 2 = 1) {
  loadClips("bell").then((clips) => start("bell", urlOf(clips[times]!)), () => setTrouble(true));
}
