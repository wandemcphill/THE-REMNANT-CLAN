export type InstallPlatform = "android" | "ios" | "desktop";

/** Map a user-agent string to the install guide platform. */
export function detectInstallPlatform(userAgent: string): InstallPlatform {
  const ua = userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return "ios";
  if (/android/.test(ua)) return "android";
  return "desktop";
}

/**
 * When Chromium has fired `beforeinstallprompt`, use the native sheet.
 * Otherwise open the manual iOS/Android/desktop guide.
 */
export function resolveInstallAction(
  hasDeferredPrompt: boolean
): "native_prompt" | "manual_guide" {
  return hasDeferredPrompt ? "native_prompt" : "manual_guide";
}

export function isStandaloneDisplayMode(
  matchesStandalone: boolean
): boolean {
  return matchesStandalone;
}
