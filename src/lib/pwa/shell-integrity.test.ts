import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { unpackIHDR } from "./png-ihdr";

const REPO_ROOT = join(__dirname, "../../..");

function readRepo(...parts: string[]) {
  return readFileSync(join(REPO_ROOT, ...parts), "utf8");
}

describe("PWA / Capacitor shell integrity", () => {
  it("ships installable web manifest fields and mobile shortcuts", () => {
    const source = readRepo("src/app/manifest.ts");
    expect(source).toMatch(/id:\s*"\/"/);
    expect(source).toMatch(/scope:\s*"\/"/);
    expect(source).toMatch(/display:\s*"standalone"/);
    expect(source).toMatch(/orientation:\s*"portrait"/);
    expect(source).toMatch(/prefer_related_applications:\s*false/);
    expect(source).toContain('url: "/live"');
    expect(source).toContain('url: "/arena"');
    expect(source).toContain('url: "/download"');
    expect(source).toContain("/icons/icon-192.png");
    expect(source).toContain("/icons/icon-512.png");
  });

  it("keeps service worker core assets and same-origin notification navigation", () => {
    const sw = readRepo("public/sw.js");
    expect(sw).toContain('CACHE_NAME = "trc-pwa-v5"');
    expect(sw).toContain("isImmutableNextAsset");
    expect(sw).toContain('"/download"');
    expect(sw).toContain('"/icons/icon-512.png"');
    expect(sw).toContain('"/icons/apple-touch-icon.png"');
    expect(sw).toContain('"/_next/static/"');
    expect(sw).toContain("notificationclick");
    expect(sw).toContain("self.clients.claim()");
    expect(sw).toContain('url: data.url || "/live"');
    expect(sw).not.toContain(
      "https://www.tiktok.com/@mumcyimisiioluwa/live"
    );
  });

  it("aligns Capacitor shell identity with Android / iOS package ids", () => {
    const cap = readRepo("capacitor.config.ts");
    expect(cap).toContain('appId: "com.theremnantclan.app"');
    expect(cap).toContain('webDir: "mobile-shell"');
    expect(cap).toContain('backgroundColor: "#070709"');
    expect(cap).toContain('contentInset: "automatic"');
    expect(cap).toContain('preferredContentMode: "mobile"');

    const gradle = readRepo("android/app/build.gradle");
    expect(gradle).toContain('applicationId "com.theremnantclan.app"');
    expect(gradle).toContain('namespace = "com.theremnantclan.app"');

    const androidManifest = readRepo(
      "android/app/src/main/AndroidManifest.xml"
    );
    expect(androidManifest).toContain("android.permission.INTERNET");
    expect(androidManifest).toContain(".MainActivity");

    const instrumented = readRepo(
      "android/app/src/androidTest/java/com/theremnantclan/app/ExampleInstrumentedTest.java"
    );
    expect(instrumented).toContain("package com.theremnantclan.app;");
    expect(instrumented).toContain(
      'assertEquals("com.theremnantclan.app", appContext.getPackageName())'
    );
    expect(
      existsSync(
        join(
          REPO_ROOT,
          "android/app/src/androidTest/java/com/getcapacitor/myapp/ExampleInstrumentedTest.java"
        )
      )
    ).toBe(false);

    const plist = readRepo("ios/App/App/Info.plist");
    expect(plist).toContain("UIInterfaceOrientationPortrait");
    expect(plist).not.toContain("UIInterfaceOrientationLandscapeLeft");
    expect(plist).toContain("ITSAppUsesNonExemptEncryption");
    expect(plist).toContain("<false/>");
  });

  it("uses a mobile-safe viewport and offline Capacitor fallback shell", () => {
    const layout = readRepo("src/app/layout.tsx");
    expect(layout).toMatch(/viewportFit:\s*"cover"/);
    expect(layout).toContain('apple: "/icons/apple-touch-icon.png"');

    const shell = readRepo("mobile-shell/index.html");
    expect(shell).toContain("viewport-fit=cover");
    expect(shell).toContain('name="theme-color" content="#070709"');
    expect(shell).toContain("CAPACITOR_SERVER_URL");
    expect(shell).toContain("env(safe-area-inset-top)");
  });

  it("keeps install UX honest about store listing status", () => {
    const modal = readRepo("src/components/pwa/InstallAppModal.tsx");
    expect(modal).toContain("standalone?: boolean");
    expect(modal).toMatch(/\.standalone/);
    expect(modal).toContain("Play Store / App Store listing still pending");
    expect(modal).not.toMatch(/Play Store &amp; App Store native Capacitor bundle[\s\S]*verified/);

    const download = readRepo("src/app/download/page.tsx");
    expect(download).toContain("not listed on Google Play or the App Store yet");
  });

  it("keeps PWA icon assets at required pixel sizes", () => {
    const icons = [
      ["public/icons/icon-192.png", 192],
      ["public/icons/icon-512.png", 512],
      ["public/icons/apple-touch-icon.png", 180],
    ] as const;

    for (const [rel, size] of icons) {
      const bytes = readFileSync(join(REPO_ROOT, rel));
      const { width, height } = unpackIHDR(bytes);
      expect(width, rel).toBe(size);
      expect(height, rel).toBe(size);
    }
  });
});
