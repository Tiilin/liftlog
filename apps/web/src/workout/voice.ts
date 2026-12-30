/**
 * The guide's voice in yoga: the phone's own, so there is nothing to download and it works offline.
 * iOS only lets a page speak after a tap, so primeVoice() is called from the button that starts it.
 */
const synth = () => (typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null);
export const canSpeak = () => synth() !== null;

/** The softer English voices come first. Which ones there are depends on the phone. */
const LIKED = [/enhanced|premium/i, /samantha/i, /^ava/i, /karen/i, /moira/i, /google uk english female/i];
function pick(): SpeechSynthesisVoice | null {
  const all = (synth()?.getVoices() ?? []).filter((v) => v.lang.startsWith("en"));
  for (const like of LIKED) { const v = all.find((x) => like.test(x.name)); if (v) return v; }
  return all.find((v) => v.default) ?? all.find((v) => v.localService) ?? all[0] ?? null;
}

export function primeVoice() {
  try {
    const s = synth();
    if (!s) return;
    s.getVoices();
    const silent = new SpeechSynthesisUtterance(" ");
    silent.volume = 0;
    s.speak(silent);
  } catch {
    // No voice: the bells and the screen still guide.
  }
}

/** Says it now, in place of what it was saying. */
export function speak(text: string, rate = 0.9) {
  try {
    const s = synth();
    if (!s || !text) return;
    if (s.speaking || s.pending) s.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const voice = pick();
    if (voice) u.voice = voice;
    u.lang = voice?.lang ?? "en-US";
    u.rate = rate;
    s.speak(u);
  } catch {
    // ignore
  }
}
export const hush = () => { try { synth()?.cancel(); } catch { /* ignore */ } };
