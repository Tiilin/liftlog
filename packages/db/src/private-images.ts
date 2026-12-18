// Licensed illustrations that must not be published (issue #60): Flaticon's free licence allows
// showing them in the app with attribution, but not redistributing the files, so they can't live in
// this public repo or on jsDelivr. They are kept in the private repo Tiilin/liftlog-assets, read by
// the CI release step, and stored inline (as data: URLs) in exercises.image_paths. Clients only get
// them through the authenticated /api/exercises sync and keep them in Dexie for offline use.
import { FLATICON_CREDITS } from "@liftlog/shared";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { exercises } from "./schema";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyPgDb = PgDatabase<PgQueryResultHKT, any>;

const MAX_BYTES = 60_000;

/** Reject anything that is not a plain, self-contained SVG (no scripts, handlers or external refs). */
export function checkSvg(svg: string): string | null {
  if (Buffer.byteLength(svg) > MAX_BYTES) return `larger than ${MAX_BYTES} bytes`;
  if (!/^\s*(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(svg)) return "not an SVG";
  if (/<script|<foreignObject|\son\w+\s*=|javascript:/i.test(svg)) return "contains script";
  if (/(?:xlink:)?href\s*=\s*["']\s*(?!#)/i.test(svg) || /url\(\s*["']?\s*(?!#)/i.test(svg)) return "references an external resource";
  return null;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Reject anything that is not a reasonably small PNG. */
export function checkPng(png: Buffer): string | null {
  if (png.byteLength > MAX_BYTES) return `larger than ${MAX_BYTES} bytes`;
  if (png.byteLength < PNG_SIGNATURE.length || !png.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) return "not a PNG";
  return null;
}

export const toDataUrl = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg.trim()).toString("base64")}`;
export const pngToDataUrl = (png: Buffer) => `data:image/png;base64,${png.toString("base64")}`;

/**
 * Read `<dir>/yoga/<slug>.png` (Flaticon's free licence only offers PNG downloads) or `<slug>.svg`
 * for every Flaticon-credited pose that has a file. Throws on an unsafe file.
 */
export function loadPrivateImages(dir: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const slug of Object.keys(FLATICON_CREDITS)) {
    const png = join(dir, "yoga", `${slug}.png`);
    const svg = join(dir, "yoga", `${slug}.svg`);
    if (existsSync(png)) {
      const bytes = readFileSync(png);
      const problem = checkPng(bytes);
      if (problem) throw new Error(`${png}: ${problem}`);
      out.set(slug, pngToDataUrl(bytes));
    } else if (existsSync(svg)) {
      const text = readFileSync(svg, "utf8");
      const problem = checkSvg(text);
      if (problem) throw new Error(`${svg}: ${problem}`);
      out.set(slug, toDataUrl(text));
    }
  }
  return out;
}

/** Set image_paths on library rows whose image changed; returns how many rows were updated. */
export async function applyPrivateImages(db: AnyPgDb, images: Map<string, string>): Promise<number> {
  let n = 0;
  for (const [slug, url] of images) {
    const rows = await db
      .update(exercises)
      .set({ imagePaths: [url], updatedAt: sql`now()` })
      .where(and(eq(exercises.slug, slug), isNull(exercises.ownerId), sql`${exercises.imagePaths} is distinct from array[${url}]::text[]`))
      .returning({ id: exercises.id });
    n += rows.length;
  }
  return n;
}
