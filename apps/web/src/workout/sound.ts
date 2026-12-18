/**
 * Rest-over chime via Web Audio. iOS only lets a page play audio after a user
 * gesture, so unlockAudio() is called from the ✓ tap that starts the timer.
 * Vibration is not available in Safari; we call it where supported.
 */
let ctx: AudioContext | null = null;

type AudioSessionNavigator = Navigator & { audioSession?: { type: string } };

export function unlockAudio() {
  try {
    const nav = navigator as AudioSessionNavigator;
    // Short sound that briefly ducks music instead of stopping it (Safari 16.4+).
    if (nav.audioSession) nav.audioSession.type = "transient";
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

export function playChime() {
  try {
    navigator.vibrate?.([200, 100, 200]);
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume();
    const t0 = ctx.currentTime;
    // Three rising beeps.
    [0, 0.18, 0.36].forEach((offset, i) => {
      const osc = ctx!.createOscillator();
      const gain = ctx!.createGain();
      osc.type = "sine";
      osc.frequency.value = 880 + i * 220;
      gain.gain.setValueAtTime(0.0001, t0 + offset);
      gain.gain.exponentialRampToValueAtTime(0.5, t0 + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + offset + 0.15);
      osc.connect(gain).connect(ctx!.destination);
      osc.start(t0 + offset);
      osc.stop(t0 + offset + 0.16);
    });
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
