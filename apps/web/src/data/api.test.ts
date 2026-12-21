import { describe, expect, it, vi } from "vitest";
import { z, ZodError } from "zod";
import { ApiError, apiErrorText, createApi } from "./api";

const answer = (status: number, body?: unknown) => vi.fn(async (_input: string, _init?: RequestInit) => new Response(body === undefined ? null : JSON.stringify(body), { status }));
const schema = z.object({ n: z.number() });

describe("api client", () => {
  it("get sends the session cookie and parses the answer", async () => {
    const fetchFn = answer(200, { n: 1, extra: true });
    expect(await createApi(fetchFn).get("/api/x", schema)).toEqual({ n: 1 });
    expect(fetchFn).toHaveBeenCalledWith("/api/x", { credentials: "same-origin" });
  });

  it("an answer that doesn't match its schema is an error", async () => {
    await expect(createApi(answer(200, { n: "1" })).get("/api/x", schema)).rejects.toBeInstanceOf(ZodError);
  });

  it("send posts JSON and parses the answer when given a schema", async () => {
    const fetchFn = answer(201, { n: 2 });
    expect(await createApi(fetchFn).send("POST", "/api/x", { a: 1 }, schema)).toEqual({ n: 2 });
    expect(fetchFn).toHaveBeenCalledWith("/api/x", { credentials: "same-origin", method: "POST", headers: { "content-type": "application/json" }, body: '{"a":1}' });
  });

  it("send without a body or schema sends no content type and accepts an empty answer", async () => {
    const fetchFn = answer(204);
    expect(await createApi(fetchFn).send("DELETE", "/api/x")).toBeUndefined();
    expect(fetchFn).toHaveBeenCalledWith("/api/x", { credentials: "same-origin", method: "DELETE" });
  });

  it("sends a Blob as it is, with its own type", async () => {
    const fetchFn = answer(204);
    const image = new Blob(["x"], { type: "image/webp" });
    await createApi(fetchFn).send("PUT", "/api/x", image);
    expect(fetchFn.mock.calls[0]![1]).toMatchObject({ headers: { "content-type": "image/webp" }, body: image });
  });

  it("throws ApiError with the status and the API's message", async () => {
    await expect(createApi(answer(400, { error: "Enter a valid email address" })).send("POST", "/api/x")).rejects.toMatchObject({ status: 400, userMessage: "Enter a valid email address" });
    const html = vi.fn(async () => new Response("<h1>Bad gateway</h1>", { status: 502 }));
    await expect(createApi(html).get("/api/x", schema)).rejects.toMatchObject({ status: 502, userMessage: null });
  });

  it("picks the text to show: the API's message, the fallback, or can't reach", () => {
    expect(apiErrorText(new ApiError(400, "Nope"), "fallback", "offline")).toBe("Nope");
    expect(apiErrorText(new ApiError(502, null), "fallback", "offline")).toBe("fallback");
    expect(apiErrorText(new TypeError("Failed to fetch"), "fallback", "offline")).toBe("offline");
  });
});
