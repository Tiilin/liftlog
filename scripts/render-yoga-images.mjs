// Renders the yoga pose illustrations into assets/exercises/yoga/ (issue #54).
// Uses asanakit (https://github.com/franzenzenhofer/asanakit, MIT) through npx, so it is not a
// dependency of the app. Run once after adding or changing a pose: node scripts/render-yoga-images.mjs
// The SVGs are committed and served via jsDelivr (never from Render).
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ASANAKIT = "@franzenzenhofer/asanakit@0.6.0";
const root = join(import.meta.dirname, "..");
const out = join(root, "assets/exercises/yoga");
mkdirSync(out, { recursive: true });

// Pairs of "slug" and "asanakitId" from the pose data, read as text so this needs no build step.
const src = readFileSync(join(root, "packages/db/src/yoga-poses.ts"), "utf8");
const poses = [...src.matchAll(/"slug": "([^"]+)",\s*"asanakitId": "([^"]+)"/g)].map((m) => ({ slug: m[1], id: m[2] }));
if (poses.length === 0) throw new Error("No poses found in yoga-poses.ts");

for (const { slug, id } of poses) {
  execFileSync("npx", ["--yes", ASANAKIT, "render", id, "-o", join(out, `${slug}.svg`), "--style", "ink", "--width", "600", "--height", "600", "--optimize"], { stdio: "inherit" });
}
console.log(`Rendered ${poses.length} poses into ${out}`);
