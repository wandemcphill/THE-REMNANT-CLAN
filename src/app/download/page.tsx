import { Smartphone, Download, ShieldCheck, CheckCircle2, Share, PlusSquare } from "lucide-react";
import { InstallAppTrigger } from "@/components/pwa/InstallAppModal";
import { TrcLogo } from "@/components/brand/TrcLogo";

export default function DownloadAppPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8 py-4">
      <section className="trc-card-glow rounded-3xl p-6 sm:p-10 text-center">
        <div className="flex justify-center mb-4">
          <TrcLogo size="lg" showWordmark={false} />
        </div>
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300">
          <Smartphone className="h-3.5 w-3.5" /> Multi-Platform Clan App
        </div>
        <h1 className="mt-1.5 text-2xl sm:text-4xl font-black text-white">
          Download The Remnant Clan (TRC) App
        </h1>
        <p className="mt-2.5 text-xs sm:text-sm text-zinc-300 max-w-xl mx-auto leading-relaxed">
          Install TRC directly from your phone&apos;s browser in seconds — especially optimized for Android users — with full standalone app drawer launch, fast media caching, and Google Play / App Store native readiness.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <InstallAppTrigger />
          <a
            href="https://github.com/wandemcphill/THE-REMNANT-CLAN/releases/latest/download/The-Remnant-Clan-Android.apk"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-xl border border-amber-400/45 bg-amber-400/10 px-5 py-2.5 text-xs sm:text-sm font-bold text-amber-200 hover:bg-amber-400/20 transition"
          >
            <Download className="h-4 w-4" />
            <span>Direct Download Android .APK</span>
          </a>
        </div>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="trc-card rounded-2xl p-5 space-y-3 border border-amber-400/30">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
            RECOMMENDED FOR ANDROID
          </div>
          <h2 className="text-base font-extrabold text-white">
            1. Direct Browser Download (Android)
          </h2>
          <p className="text-xs text-zinc-300 leading-relaxed">
            Tap <strong>Download Android App</strong> above in Chrome, Samsung Internet, or Edge. Or open the browser <strong>⋮ Menu → Install App</strong> to place TRC directly into your Android app drawer — no waiting required!
          </p>
          <ul className="space-y-1.5 text-xs text-zinc-400">
            <li className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Instant homescreen &amp; app drawer icon
            </li>
            <li className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Full-screen native experience
            </li>
          </ul>
        </div>

        <div className="trc-card rounded-2xl p-5 space-y-3">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/15 border border-sky-400/35 px-2.5 py-0.5 text-[10px] font-bold text-sky-300">
            IPHONE &amp; IPAD
          </div>
          <h2 className="text-base font-extrabold text-white">
            2. iOS Browser Install (Safari)
          </h2>
          <p className="text-xs text-zinc-300 leading-relaxed">
            Open TRC in <strong>Safari</strong>, tap the{" "}
            <Share className="inline h-3.5 w-3.5 text-sky-400" /> <strong>Share</strong> button, and choose{" "}
            <PlusSquare className="inline h-3.5 w-3.5 text-amber-300" />{" "}
            <strong>Add to Home Screen</strong> to launch TRC as a standalone iOS app.
          </p>
        </div>

        <div className="trc-card rounded-2xl p-5 space-y-3">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 border border-amber-400/35 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
            GOOGLE PLAY &amp; APP STORE
          </div>
          <h2 className="text-base font-extrabold text-white">
            3. Native Store &amp; Direct APK Builds
          </h2>
          <p className="text-xs text-zinc-300 leading-relaxed">
            Native Android (<code className="font-mono text-amber-200">android/</code>) and iOS (<code className="font-mono text-amber-200">ios/</code>) Capacitor store shells (<code className="font-mono text-amber-200">com.theremnantclan.app</code>) are pre-built for Play Store <code className="font-mono text-amber-200">.aab</code>, direct <code className="font-mono text-amber-200">.apk</code> hosting, and App Store <code className="font-mono text-amber-200">.ipa</code> submission.
          </p>
          <div className="flex items-center gap-1.5 text-[11px] text-emerald-300 font-semibold pt-1">
            <ShieldCheck className="h-4 w-4" /> Store Bundle Configured
          </div>
        </div>
      </section>
    </div>
  );
}
