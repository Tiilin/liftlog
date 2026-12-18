import { describe, expect, it } from "vitest";
import { blockedNotificationsHelp, capitalized, deviceName, platform, unlockName } from "./device";

const PIXEL = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

describe("device", () => {
  it("tells iPhone, Android and the rest apart", () => {
    expect(platform(IPHONE)).toBe("ios");
    expect(platform(PIXEL)).toBe("android");
    expect(platform(MAC)).toBe("other");
  });

  it("uses Android words on Android and keeps the iPhone ones elsewhere", () => {
    expect(unlockName("android")).toBe("fingerprint");
    expect(capitalized(unlockName("android"))).toBe("Fingerprint");
    expect(unlockName("ios")).toBe("Face ID");
    expect(unlockName("other")).toBe("Face ID");
    expect(deviceName("android")).toBe("Android");
    expect(deviceName("ios")).toBe("iPhone");
    expect(blockedNotificationsHelp("android")).toMatch(/Chrome/);
    expect(blockedNotificationsHelp("ios")).toMatch(/phone's Settings/);
  });
});
