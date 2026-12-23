import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { execFileSync } from "node:child_process";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, runnerImport, type Plugin } from "vite";

/**
 * Builds the mock app: the real web app on a fake API with demo data, as four files that can
 * be published as a Claude artifact (SPEC: Mock app). `pnpm --filter @liftlog/web build:mock`.
 */

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trim();

const now = new Date();
const changed = git("status", "--porcelain") ? " with local changes" : "";
const label =
  process.env.MOCK_LABEL ??
  `${git("rev-parse", "--abbrev-ref", "HEAD")} ${git("rev-parse", "--short", "HEAD")}${changed}, ${now.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;

/** Downloads are kept, so only the first build needs the network for photos. */
async function download(url: string, cache: string): Promise<Buffer> {
  const path = file(`node_modules/.cache/liftlog-mock/${cache}`);
  try {
    return await readFile(path);
  } catch {
    /* not downloaded yet */
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const body = Buffer.from(await res.arrayBuffer());
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, body);
  return body;
}

/** The exercise library, photos for the exercises in the demo routines, our own yoga drawings and the demo avatars. */
function demoAssets(): Plugin {
  return {
    name: "liftlog-demo-assets",
    async generateBundle() {
      const { FREE_EXERCISE_DB, loadLibrary } = (await runnerImport<typeof import("./mock/library")>(file("mock/library.ts"))).module;
      const { ROUTINES } = (await runnerImport<typeof import("./mock/demo-data")>(file("mock/demo-data.ts"))).module;
      const photographed = new Set(ROUTINES.flatMap((r) => r.plan.map((p) => p.slug)));
      const library = (await loadLibrary()).map((e) => (photographed.has(e.slug) || e.category === "yoga" ? e : { ...e, imagePaths: [] }));

      const images: Record<string, string> = {};
      const add = (key: string, type: string, body: Buffer) => (images[key] = `data:image/${type};base64,${body.toString("base64")}`);
      await Promise.all(
        library.flatMap((e) => e.imagePaths).map(async (p) => {
          if (p.startsWith("yoga/")) add(p, "svg+xml", await readFile(file(`../../assets/exercises/${p}`)));
          else add(p, "jpeg", await download(`${FREE_EXERCISE_DB}/exercises/${p}`, p));
        }),
      );
      for (const name of await readdir(file("screenshots/avatars"))) add(`avatars/${name.replace(".jpg", "")}`, "jpeg", await readFile(file(`screenshots/avatars/${name}`)));
      this.emitFile({ type: "asset", fileName: "demo.json", source: JSON.stringify({ library, images }) });
    },
  };
}

/** Tailwind looks for class names under the Vite root, which is `mock/` here. */
const scanAppStyles: Plugin = {
  name: "liftlog-scan-app-styles",
  enforce: "pre",
  transform: (code, id) => (id.endsWith("/src/index.css") ? `${code}\n@source "./";` : undefined),
};

/** The page's own files, wherever it is served from: no cross-origin request needed. */
const plainTags: Plugin = {
  name: "liftlog-plain-tags",
  transformIndexHtml: { order: "post", handler: (html) => html.replaceAll(" crossorigin", "") },
};

export default defineConfig({
  root: file("mock"),
  // Artifacts are served from a path of their own.
  base: "./",
  publicDir: false,
  define: { __APP_BUILD__: JSON.stringify(now.toISOString()), __MOCK_LABEL__: JSON.stringify(label) },
  resolve: {
    alias: [
      { find: /^(\.\.?\/)+router$/, replacement: file("mock/router.ts") },
      { find: /^@liftlog\/shared$/, replacement: file("mock/shared.ts") },
    ],
  },
  plugins: [scanAppStyles, react(), tailwindcss(), demoAssets(), plainTags],
  build: {
    outDir: file("dist-mock"),
    emptyOutDir: true,
    target: "es2022",
    chunkSizeWarningLimit: 2000,
    // Always the same few names, so a new version replaces the published files one for one.
    rolldownOptions: { output: { codeSplitting: false, entryFileNames: "app.js", assetFileNames: "app[extname]" } },
  },
});
