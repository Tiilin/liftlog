import { describe, expect, it, vi } from "vitest";
import { exerciseUrl, shareLink } from "./share";

const data = { title: "Barbell Squat", url: "https://liftlog.example/exercises/abc" };

describe("exerciseUrl", () => {
  it("builds an absolute link to the detail page", () => {
    expect(exerciseUrl("abc", "https://liftlog.example")).toBe("https://liftlog.example/exercises/abc");
  });
});

describe("shareLink", () => {
  it("uses the native share sheet when there is one", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const writeText = vi.fn();
    expect(await shareLink(data, { share, clipboard: { writeText } as unknown as Clipboard })).toBe("shared");
    expect(share).toHaveBeenCalledWith(data);
    expect(writeText).not.toHaveBeenCalled();
  });

  it("treats closing the share sheet as cancelled, without copying", async () => {
    const share = vi.fn().mockRejectedValue(new DOMException("closed", "AbortError"));
    const writeText = vi.fn();
    expect(await shareLink(data, { share, clipboard: { writeText } as unknown as Clipboard })).toBe("cancelled");
    expect(writeText).not.toHaveBeenCalled();
  });

  it("copies the link when sharing is missing or refused", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const clipboard = { writeText } as unknown as Clipboard;
    expect(await shareLink(data, { clipboard })).toBe("copied");
    const share = vi.fn().mockRejectedValue(new DOMException("no", "NotAllowedError"));
    expect(await shareLink(data, { share, clipboard })).toBe("copied");
    expect(writeText).toHaveBeenCalledWith(data.url);
  });

  it("fails when neither works", async () => {
    expect(await shareLink(data, {})).toBe("failed");
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    expect(await shareLink(data, { clipboard: { writeText } as unknown as Clipboard })).toBe("failed");
  });
});
