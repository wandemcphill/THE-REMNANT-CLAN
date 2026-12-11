import { describe, expect, it } from "vitest";
import {
  detectInstallPlatform,
  isStandaloneDisplayMode,
  resolveInstallAction,
} from "@/lib/pwa/install";

describe("PWA install helpers", () => {
  it("detects iOS, Android, and desktop from user-agent", () => {
    expect(
      detectInstallPlatform(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)"
      )
    ).toBe("ios");
    expect(
      detectInstallPlatform(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36"
      )
    ).toBe("android");
    expect(
      detectInstallPlatform(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0"
      )
    ).toBe("desktop");
  });

  it("uses native prompt only when beforeinstallprompt was captured", () => {
    expect(resolveInstallAction(true)).toBe("native_prompt");
    expect(resolveInstallAction(false)).toBe("manual_guide");
  });

  it("treats Chromium standalone or iOS navigator.standalone as installed", () => {
    expect(isStandaloneDisplayMode(true)).toBe(true);
    expect(isStandaloneDisplayMode(false)).toBe(false);
    expect(isStandaloneDisplayMode(false, true)).toBe(true);
    expect(isStandaloneDisplayMode(true, true)).toBe(true);
  });
});
