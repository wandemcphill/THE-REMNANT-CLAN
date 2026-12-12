import { pageMetadata } from "@/lib/seo";
import { PageFrame } from "@/components/layout/PageChrome";
import { Smartphone, Download, CheckCircle2, Share, PlusSquare } from "lucide-react";
import { InstallAppTrigger } from "@/components/pwa/InstallAppModal";
import { TrcLogo } from "@/components/brand/TrcLogo";

export const metadata = pageMetadata("/download");

export default function DownloadAppPage() {
  return (
    <PageFrame width="read">
      <section className="trc-card-glow trc-fade-in rounded-3xl p-6 sm:p-10 text-center">
        <div className="flex justify-center mb-4">
          <TrcLogo size="lg" showWordmark={false} />
        </div>
        <div className="trc-eyebrow inline-flex items-center gap-1.5">
          <Smartphone className="h-3.5 w-3.5" /> Multi-Platform Clan App
        </div>
        <h1 className="mt-1.5 font-display text-2xl font-bold text-[var(--trc-ink)] sm:text-4xl">
          Download The Remnant Clan (TRC) App
        </h1>
        <p className="mt-2.5 text-sm text-[var(--trc-ink-soft)] max-w-xl mx-auto leading-relaxed">
          Install The Remnant Clan from your phone&apos;s browser. It opens like an app from your home screen.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <InstallAppTrigger />
          <a
            href="https://github.com/wandemcphill/THE-REMNANT-CLAN/releases/latest/download/The-Remnant-Clan-Android.apk"
            target="_blank"
            rel="noopener noreferrer"
            className="trc-btn-quiet"
          >
            <Download className="h-4 w-4" />
            <span>Direct Download Android .APK</span>
          </a>
        </div>
      </section>

      <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="trc-row space-y-2">
          <p className="trc-eyebrow">Android</p>
          <h2 className="font-display text-base font-bold text-[var(--trc-ink)]">
            Direct browser download
          </h2>
          <p className="text-sm text-[var(--trc-ink-soft)] leading-relaxed">
            Tap <strong>Download Android App</strong> above in Chrome, Samsung Internet, or Edge. Or open the browser <strong>⋮ Menu → Install App</strong> to place TRC directly into your Android app drawer.
          </p>
          <ul className="space-y-1.5 text-sm text-[var(--trc-ink-soft)]">
            <li className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--trc-mint)]" /> Homescreen and app drawer icon
            </li>
            <li className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--trc-mint)]" /> Full-screen experience
            </li>
          </ul>
        </div>

        <div className="trc-row space-y-2">
          <p className="trc-eyebrow">iPhone and iPad</p>
          <h2 className="font-display text-base font-bold text-[var(--trc-ink)]">
            Safari install
          </h2>
          <p className="text-sm text-[var(--trc-ink-soft)] leading-relaxed">
            Open TRC in <strong>Safari</strong>, tap the{" "}
            <Share className="inline h-3.5 w-3.5 text-[var(--trc-blue)]" /> <strong>Share</strong> button, and choose{" "}
            <PlusSquare className="inline h-3.5 w-3.5 text-[var(--trc-blue)]" />{" "}
            <strong>Add to Home Screen</strong>.
          </p>
        </div>

        <div className="trc-row space-y-2">
          <p className="trc-eyebrow">Stores</p>
          <h2 className="font-display text-base font-bold text-[var(--trc-ink)]">
            App stores
          </h2>
          <p className="text-sm text-[var(--trc-ink-soft)] leading-relaxed">
            The Remnant Clan is not listed on Google Play or the App Store yet.
            Until those listings open, install it from your browser or use the Android file above.
          </p>
        </div>
      </section>
    </PageFrame>
  );
}
