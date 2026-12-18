import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { toYogaRows } from "../src/exercise-import";
import { MIGRATIONS_FOLDER } from "../src/migrate";
import { applyPrivateImages, checkPng, checkSvg, loadPrivateImages, pngToDataUrl, toDataUrl } from "../src/private-images";
import * as schema from "../src/schema";
import { upsertLibraryExercises } from "../src/seed-exercises";

const SVG = '<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><linearGradient id="g"/></defs><path fill="url(#g)" d="M0 0h10v10z"/></svg>';

describe("checkSvg", () => {
  it("accepts a plain self-contained SVG", () => {
    expect(checkSvg(SVG)).toBeNull();
  });
  it("rejects scripts, handlers, external references and non-SVG", () => {
    expect(checkSvg('<svg><script>alert(1)</script></svg>')).toMatch(/script/);
    expect(checkSvg('<svg onload="x()"></svg>')).toMatch(/script/);
    expect(checkSvg('<svg><image href="https://evil.example/x.png"/></svg>')).toMatch(/external/);
    expect(checkSvg('<svg><rect style="fill:url(https://x.example/a)"/></svg>')).toMatch(/external/);
    expect(checkSvg("<html></html>")).toMatch(/not an SVG/);
    expect(checkSvg(`<svg>${"x".repeat(70_000)}</svg>`)).toMatch(/larger/);
  });
});

// Smallest valid PNG (1x1 transparent pixel).
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");

describe("checkPng", () => {
  it("accepts a PNG and rejects other or oversized files", () => {
    expect(checkPng(PNG)).toBeNull();
    expect(checkPng(Buffer.from(SVG))).toMatch(/not a PNG/);
    expect(checkPng(Buffer.concat([PNG, Buffer.alloc(70_000)]))).toMatch(/larger/);
  });
});

describe("private images", () => {
  it("prefer PNG over SVG for the same pose", () => {
    const dir = mkdtempSync(join(tmpdir(), "assets-"));
    mkdirSync(join(dir, "yoga"));
    writeFileSync(join(dir, "yoga", "Yoga_Lotus_Pose.png"), PNG);
    writeFileSync(join(dir, "yoga", "Yoga_Lotus_Pose.svg"), SVG);
    writeFileSync(join(dir, "yoga", "Yoga_Boat_Pose.png"), "not a png");
    expect(() => loadPrivateImages(dir)).toThrow(/Yoga_Boat_Pose.png: not a PNG/);
    writeFileSync(join(dir, "yoga", "Yoga_Boat_Pose.png"), PNG);
    const images = loadPrivateImages(dir);
    expect(images.get("Yoga_Lotus_Pose")).toBe(pngToDataUrl(PNG));
    expect(images.get("Yoga_Lotus_Pose")).toMatch(/^data:image\/png;base64,/);
  });

  it("load from the assets dir and update only changed library rows", async () => {
    const dir = mkdtempSync(join(tmpdir(), "assets-"));
    mkdirSync(join(dir, "yoga"));
    writeFileSync(join(dir, "yoga", "Yoga_Tree_Pose.svg"), SVG);
    writeFileSync(join(dir, "yoga", "Not_A_Pose.svg"), SVG); // ignored: no credit entry
    const images = loadPrivateImages(dir);
    expect([...images.keys()]).toEqual(["Yoga_Tree_Pose"]);
    expect(images.get("Yoga_Tree_Pose")).toBe(toDataUrl(SVG));

    const db = drizzle(new PGlite(), { schema });
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    await upsertLibraryExercises(db, toYogaRows());
    await db.insert(schema.user).values({ id: "u1", name: "Tim", email: "t@x.se" });
    const tree = toYogaRows().find((r) => r.slug === "Yoga_Tree_Pose")!;
    const customId = crypto.randomUUID();
    await db.insert(schema.exercises).values({ ...tree, id: customId, isCustom: true, ownerId: "u1" });

    expect(await applyPrivateImages(db, images)).toBe(1);
    expect(await applyPrivateImages(db, images)).toBe(0); // unchanged: no updated_at bump
    const [row] = await db.select().from(schema.exercises).where(eq(schema.exercises.id, tree.id!));
    expect(row?.imagePaths).toEqual([toDataUrl(SVG)]);
    const [custom] = await db.select().from(schema.exercises).where(eq(schema.exercises.id, customId));
    expect(custom?.imagePaths).toEqual([]);
  }, 30_000);

  it("refuses an unsafe file", () => {
    const dir = mkdtempSync(join(tmpdir(), "assets-"));
    mkdirSync(join(dir, "yoga"));
    writeFileSync(join(dir, "yoga", "Yoga_Crow_Pose.svg"), '<svg onload="x()"></svg>');
    expect(() => loadPrivateImages(dir)).toThrow(/Yoga_Crow_Pose.svg: contains script/);
  });
});
