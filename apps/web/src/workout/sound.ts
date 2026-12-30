/**
 * Rest-over chime via Web Audio. iOS only lets a page play audio after a user
 * gesture, so unlockAudio() is called from the ✓ tap that starts the timer.
 * Vibration is not available in Safari; we call it where supported.
 */
let ctx: AudioContext | null = null;

type AudioSessionNavigator = Navigator & { audioSession?: { type: string } };

/** While a voice guides, sound plays also with the phone on silent. */
let playing = false;
export const keepPlaying = (on: boolean) => { playing = on; const nav = navigator as AudioSessionNavigator; if (nav.audioSession) nav.audioSession.type = on ? "playback" : "transient"; };
export const audioContext = () => ctx;

export function unlockAudio() {
  try {
    const nav = navigator as AudioSessionNavigator;
    // Short sound that briefly ducks music instead of stopping it (Safari 16.4+).
    if (nav.audioSession) nav.audioSession.type = playing ? "playback" : "transient";
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    // A silent buffer finishes the unlock on older iOS versions.
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, 22050);
    src.connect(ctx.destination);
    src.start();
  } catch {
    // No audio available – the visual timer still works.
  }
}

/**
 * Output chain for the timer sounds: a compressor lets us drive the beeps close to full
 * scale without clipping, which matters on weak phone speakers (issue #10).
 */
let loud: AudioNode | null = null;
function loudOut(c: AudioContext): AudioNode {
  if (loud) return loud;
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.knee.value = 6;
  comp.ratio.value = 8;
  comp.attack.value = 0.002;
  comp.release.value = 0.1;
  comp.connect(c.destination);
  loud = comp;
  return comp;
}

/**
 * One loud beep: a square wave (rich in harmonics) plus a sine an octave down for body,
 * with a fast attack and a short decay at the end.
 */
function beep(c: AudioContext, at: number, freq: number, len: number, peak = 0.9) {
  const out = loudOut(c);
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.01);
  gain.gain.setValueAtTime(peak, at + len - 0.05);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + len);
  gain.connect(out);
  for (const [type, f, level] of [["square", freq, 0.6], ["sine", freq / 2, 0.4]] as const) {
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.value = f;
    g.gain.value = level;
    osc.connect(g).connect(gain);
    osc.start(at);
    osc.stop(at + len + 0.02);
  }
}

/** End of rest: two pairs of beeps around 1.8–2.1 kHz (A6 and C7): loud on phone speakers without sounding shrill. */
export function playChime() {
  try {
    navigator.vibrate?.([200, 100, 200]);
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume();
    const t0 = ctx.currentTime;
    [0, 0.32, 0.8, 1.12].forEach((offset, i) => beep(ctx!, t0 + offset, i % 2 === 0 ? 1760 : 2093, 0.27));
  } catch {
    // ignore
  }
}

/** 10 seconds left: one short beep, lower than the end chime so the two are easy to tell apart. */
export function playWarning() {
  try {
    navigator.vibrate?.(100);
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume();
    beep(ctx, ctx.currentTime, 1320, 0.2, 0.8);
  } catch {
    // ignore
  }
}

/**
 * Reward sound when a completed set beats last time ("beat": a soft two-note blip) or sets a
 * personal record ("pr": a short rising arpeggio). Uses the context unlocked by the ✓ tap.
 */
export function playReward(kind: "beat" | "pr") {
  try {
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume();
    const t0 = ctx.currentTime;
    const notes = kind === "pr" ? [523.25, 659.25, 783.99, 1046.5] : [659.25, 987.77];
    const step = kind === "pr" ? 0.09 : 0.07;
    const peak = kind === "pr" ? 0.35 : 0.2;
    notes.forEach((freq, i) => {
      const at = t0 + i * step;
      const len = i === notes.length - 1 ? 0.3 : 0.12;
      const osc = ctx!.createOscillator();
      const gain = ctx!.createGain();
      osc.type = "triangle";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(peak, at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + len);
      osc.connect(gain).connect(ctx!.destination);
      osc.start(at);
      osc.stop(at + len + 0.02);
    });
    if (kind === "pr") navigator.vibrate?.(80);
  } catch {
    // No audio – the visual reward still shows.
  }
}

/** A singing bowl, for the next pose in yoga: a few pure tones that ring out slowly. Nobody should be startled by it. */
export function playBowl(times = 1) {
  try {
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume();
    const c = ctx;
    for (let n = 0; n < times; n++) {
      const at = c.currentTime + n * 2.6;
      for (const [freq, level, len] of [[261.6, 0.34, 4.5], [263.4, 0.2, 4.5], [710, 0.16, 2.8], [1340, 0.06, 1.4]] as const) {
        const osc = c.createOscillator(), gain = c.createGain();
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(level, at + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + len);
        osc.connect(gain).connect(c.destination);
        osc.start(at);
        osc.stop(at + len + 0.05);
      }
    }
  } catch {
    // ignore
  }
}
