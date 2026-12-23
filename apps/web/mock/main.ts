import type { Exercise } from "@liftlog/shared";
import { db } from "../src/data/db";
import { APP_BUILD } from "../src/data/sync-exercises";
import { mountControls } from "./controls";
import { buildDemoRows } from "./demo-data";
import { createFakeApi, mockState, type FakeState } from "./fake-api";
import { navigate } from "./router";
import { demoImages } from "./shared";

/**
 * Starts the real app (`src/main.tsx`) with `/api` answered in the browser. What is logged stays in
 * this browser until the demo data is reset or a new build is published.
 */

const STATE_KEY = "liftlog-mock.state";
const BUILD_KEY = "liftlog-mock.build";

const { library, images } = (await (await fetch("./demo.json")).json()) as { library: Exercise[]; images: Record<string, string> };
Object.assign(demoImages, images);
const controls = mountControls({ onReset: reset });
let api = await start();

const realFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const req = input instanceof Request ? input : null;
  const url = new URL(req?.url ?? String(input), location.href);
  const at = url.pathname.indexOf("/api/");
  if (at < 0) return realFetch(input, init);
  const path = url.pathname.slice(at) + url.search;
  const method = (init?.method ?? req?.method ?? "GET").toUpperCase();
  if (path.startsWith("/api/auth/sign-out")) {
    // The app would load "/" next, which isn't this page. Start over instead and leave it waiting.
    await reset();
    return new Promise<Response>(() => undefined);
  }
  const text = req ? await req.clone().text() : typeof init?.body === "string" ? init.body : "";
  const answer = api(method, path, text ? JSON.parse(text) : undefined);
  if (!answer) {
    controls.unanswered(`${method} ${url.pathname.slice(at)}`);
    return Response.json({ error: "This isn't in the mock yet." }, { status: 501 });
  }
  return answer.json === undefined ? new Response(null, { status: answer.status }) : Response.json(answer.json, { status: answer.status });
};

await import("../src/main");

function readState(): FakeState | null {
  try {
    return JSON.parse(localStorage.getItem(STATE_KEY) ?? "null") as FakeState | null;
  } catch {
    return null;
  }
}

/** Continue where this browser left off, or start fresh after a new build. */
async function start() {
  if (localStorage.getItem(BUILD_KEY) !== APP_BUILD) await clear();
  const now = new Date();
  const state = readState() ?? mockState(now, library);
  return createFakeApi({ library, rows: buildDemoRows(library, now), state, onChange: (s) => localStorage.setItem(STATE_KEY, JSON.stringify(s)) });
}

async function clear() {
  await db.open();
  await Promise.all(db.tables.map((t) => t.clear()));
  for (const k of Object.keys(localStorage)) if (k.startsWith("liftlog") && k !== "liftlog.theme") localStorage.removeItem(k);
  localStorage.setItem(BUILD_KEY, APP_BUILD);
}

/** The app keeps running: it goes to the start page and syncs again, as when a phone comes online. */
async function reset() {
  await clear();
  api = await start();
  navigate("/");
  window.dispatchEvent(new Event("online"));
}
