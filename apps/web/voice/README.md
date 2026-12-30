# The voice in guided yoga

`voice.json` holds every line the guide can say, `{ line: MP3 in base64 }`. `bell.json` is a singing bowl, struck once and twice. The voice is synthetic: [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0), voice `af_nicole`. The bowl is made of sine waves.

The app gets the files from jsDelivr at a fixed commit (`BASE` in `src/workout/voice.ts`), never from Render, and keeps them for offline use after the first time.

## When a line changes

`voice.test.ts` fails and names the lines without a recording.

1. Write all lines to a file: `LINES=/tmp/lines.json pnpm --filter @liftlog/web exec vitest run src/workout/voice.test.ts`
2. Get `kokoro-v1.0.onnx` and `voices-v1.0.bin` from [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx/releases), and run `pip install kokoro-onnx numpy`. ffmpeg is needed too
3. Record: `python3 record.py /tmp/lines.json <folder with the model>`
4. Commit the files and push, then put that commit in `BASE` and commit again. Test the new address before merging
