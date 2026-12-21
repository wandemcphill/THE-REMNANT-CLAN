"use client";

import { useEffect, useState } from "react";
import { Download, Smartphone, CheckCircle2, Share, PlusSquare, X, ShieldCheck } from "lucide-react";
import {
  detectInstallPlatform,
  isStandaloneDisplayMode,
  resolveInstallAction,
  type InstallPlatform,
} from "@/lib/pwa/install";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function InstallAppTrigger({ compact = false }: { compact?: boolean }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [openGuide, setOpenGuide] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [platform, setPlatform] = useState<InstallPlatform>("desktop");

  useEffect(() => {
    if (typeof window === "undefined") return;

    // Register PWA Service Worker
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    setPlatform(detectInstallPlatform(window.navigator.userAgent));

    const iosStandalone = Boolean(
      (window.navigator as Navigator & { standalone?: boolean }).standalone
    );
    if (
      isStandaloneDisplayMode(
        typeof window.matchMedia === "function" && window.matchMedia("(display-mode: standalone)").matches,
        iosStandalone
      )
    ) {
      setInstalled(true);
    }

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      setOpenGuide(false);
    };
    window.addEventListener("beforeinstallprompt", handler);
    window.addEventListener("appinstalled", onInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handler);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  useEffect(() => {
    if (!openGuide) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpenGuide(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openGuide]);

  async function handleInstallClick() {
    if (resolveInstallAction(Boolean(deferredPrompt)) === "native_prompt" && deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setDeferredPrompt(null);
      }
      return;
    }
    setOpenGuide(true);
  }

  if (installed) {
    return compact ? null : (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
        <CheckCircle2 className="h-3.5 w-3.5" /> App Installed
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className={
          compact
            ? "inline-flex items-center gap-1.5 rounded-full border border-[var(--trc-border-strong)] bg-[var(--trc-surface-elevated)] px-3 py-1 text-[11px] font-bold text-[var(--trc-ink)] hover:border-[var(--trc-blue)] transition cursor-pointer"
            : "trc-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm cursor-pointer"
        }
      >
        <Download className="h-3.5 w-3.5" />
        <span>{platform === "android" ? "Download Android App" : "Download TRC App"}</span>
      </button>

      {openGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Install The Remnant Clan App"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
        >
          <div className="trc-sheet relative w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl p-6 text-left">
            <button
              type="button"
              onClick={() => setOpenGuide(false)}
              aria-label="Close install guide"
              className="absolute right-4 top-4 rounded-full p-1.5 text-[var(--trc-ink-muted)] hover:bg-[var(--trc-surface-elevated)] hover:text-[var(--trc-ink)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--trc-blue)]/12 border border-[var(--trc-blue)]/35 text-[var(--trc-blue)]">
                <Smartphone className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[var(--trc-ink)]">
                  Install The Remnant Clan (TRC)
                </h3>
                <p className="text-xs text-[var(--trc-ink-muted)]">
                  Browser-direct download + Google Play & App Store ready
                </p>
              </div>
            </div>

            <div className="space-y-3 text-xs text-[var(--trc-ink-muted)]">
              <div className="rounded-xl border border-[var(--trc-blue)]/30 bg-[var(--trc-surface-elevated)] p-3.5">
                <div className="font-bold text-[var(--trc-blue)] mb-1">
                  Android Users (Instant Browser Download)
                </div>
                <p className="leading-relaxed text-[var(--trc-ink-muted)]">
                  In Chrome, Samsung Internet, or Edge: tap the browser{" "}
                  <strong className="text-[var(--trc-ink)]">⋮ Menu</strong> at the top right and select{" "}
                  <strong className="text-[var(--trc-blue)]">&ldquo;Install App&rdquo;</strong> or{" "}
                  <strong className="text-[var(--trc-blue)]">&ldquo;Add to Home Screen&rdquo;</strong>. TRC installs directly into your Android app drawer with full-screen performance.
                </p>
                <a
                  href="https://github.com/wandemcphill/THE-REMNANT-CLAN/releases/latest/download/The-Remnant-Clan-Android.apk"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--trc-blue)]/35 bg-[var(--trc-blue)]/12 py-2 text-xs font-bold text-[var(--trc-blue)] hover:bg-[var(--trc-blue)]/20 transition"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Or Download Direct Android .APK</span>
                </a>
              </div>

              <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-3.5">
                <div className="font-bold text-[var(--trc-ink)] mb-1 flex items-center gap-1.5">
                  iPhone / iPad (Safari)
                </div>
                <p className="leading-relaxed text-[var(--trc-ink-muted)]">
                  Tap the <Share className="inline h-3.5 w-3.5 text-sky-400 mx-0.5" />{" "}
                  <strong className="text-[var(--trc-ink)]">Share</strong> icon at the bottom of Safari, then tap{" "}
                  <PlusSquare className="inline h-3.5 w-3.5 text-[var(--trc-blue)] mx-0.5" />{" "}
                  <strong className="text-[var(--trc-blue)]">&ldquo;Add to Home Screen&rdquo;</strong>.
                </p>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-[var(--trc-mint)]/30 bg-emerald-500/10 px-3.5 py-2.5 text-[11px] text-[var(--trc-mint)]">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--trc-mint)]" />
                <span>
                  Capacitor native shell (<code className="font-mono">com.theremnantclan.app</code>) is ready; Play Store / App Store listing still pending owner signing.
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setOpenGuide(false)}
              className="mt-5 w-full trc-btn-primary rounded-xl py-2.5 text-xs font-bold cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
}
