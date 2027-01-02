"""Records what the guide in yoga and stretching says: record.py <lines.json> <folder with the Kokoro model> [voice|stretch]. See README.md.
Writes voice.json (or stretch.json) and bell.json beside this file, {line: MP3 in base64}."""
import base64, json, pathlib, subprocess, sys
import numpy as np
from kokoro_onnx import Kokoro
lines = json.load(open(sys.argv[1]))
model = sys.argv[2]
name = sys.argv[3] if len(sys.argv) > 3 else "voice"
out = pathlib.Path(__file__).parent
k = Kokoro(f"{model}/kokoro-v1.0.onnx", f"{model}/voices-v1.0.bin")
VOICE, SPEED = {"voice": ("af_nicole", 0.95), "stretch": ("af_heart", 0.92)}[name]
SR = 24000
def spoken(t):
    for a, b in (("Warrior III", "Warrior Three"), ("Warrior II", "Warrior Two"), ("Warrior I.", "Warrior One.")): t = t.replace(a, b)
    return t
def slower_pauses(x):
    """Every real pause gets longer, as a calm teacher speaks."""
    w = SR // 100; e = np.sqrt(np.convolve(x**2, np.ones(w * 2) / (w * 2), "same"))[::w]; quiet = e < 0.006
    parts, i, last = [], 0, 0
    while i < len(quiet):
        if quiet[i]:
            j = i
            while j < len(quiet) and quiet[j]: j += 1
            if j - i >= 18 and i > 0 and j < len(quiet):
                mid = (i + j) // 2 * w; parts += [x[last:mid], np.zeros(int(min(0.55, (j - i) / 100 * 0.9) * SR))]; last = mid
            i = j
        else: i += 1
    return np.concatenate(parts + [x[last:]]).astype(np.float32)
def encode(x, af):
    return subprocess.run(["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-af", af, "-c:a", "libmp3lame", "-b:a", "48k", "-write_xing", "0", "-id3v2_version", "0", "-f", "mp3", "-"], input=x.astype("<f4").tobytes(), capture_output=True, check=True).stdout
def bowl(times):
    n = int((2.6 * (times - 1) + 4.6) * SR); x = np.zeros(n)
    for k_ in range(times):
        a = int(2.6 * k_ * SR); t = np.arange(n - a) / SR
        for f, level, length in ((261.6, .34, 4.5), (263.4, .2, 4.5), (710, .16, 2.8), (1340, .06, 1.4)):
            x[a:] += np.sin(2 * np.pi * f * t) * np.minimum(1, t / .03) * level * (0.0003 ** np.minimum(1, t / length)) * (t < length)
    return x.astype(np.float32)
(out / "bell.json").write_text(json.dumps({str(n): base64.b64encode(encode(bowl(n), "anull")).decode() for n in (1, 2)}))
clips = {}
for t in lines:
    x, _ = k.create(spoken(t), voice=VOICE, speed=SPEED, lang="en-us")
    x = slower_pauses(x)
    # An even level, a little less sharpness, and soft ends.
    x = x * min(6, 0.13 / max(1e-4, float(np.sqrt((x[np.abs(x) > 0.01] ** 2).mean()))))
    n = int(0.04 * SR); x[:n] *= np.linspace(0, 1, n); x[-n:] *= np.linspace(1, 0, n)
    clips[t] = base64.b64encode(encode(x, "highpass=f=70,treble=g=-3:f=6000,alimiter=limit=0.9")).decode()
(out / f"{name}.json").write_text(json.dumps(clips))
print(len(lines), "lines")
