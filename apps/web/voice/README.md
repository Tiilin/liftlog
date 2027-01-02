# The voices in guided yoga and stretching

`voice.json` holds every line the guide in yoga can say and `stretch.json` every line for stretching, `{ line: MP3 in base64 }`. `bell.json` is a singing bowl, struck once and twice. The voices are synthetic: [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0), `af_nicole` whispering in yoga and `af_heart` speaking as usual for stretching. The bowl is made of sine waves.

The app gets the files from jsDelivr at a fixed commit (`COMMIT` in `src/workout/voice.ts`), never from Render, and keeps them for offline use after the first time.

## When a line changes

`voice.test.ts` fails and names the lines without a recording.

1. Write all lines to a file: `LINES=/tmp/lines.json pnpm --filter @liftlog/web exec vitest run src/workout/voice.test.ts`. For stretching, use `STRETCH_LINES` in place of `LINES`
2. Get `kokoro-v1.0.onnx` and `voices-v1.0.bin` from [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx/releases), and run `pip install kokoro-onnx numpy`. ffmpeg is needed too
3. Record: `python3 record.py /tmp/lines.json <folder with the model>`, with `stretch` last for stretching
4. Commit the files and push, then put that commit in `COMMIT` for the file that changed and commit again. Test the new address before merging
