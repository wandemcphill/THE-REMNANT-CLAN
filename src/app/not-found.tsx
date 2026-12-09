import Link from "next/link";
import { PageFrame } from "@/components/layout/PageChrome";
import { Home, Compass, Swords } from "lucide-react";

export default function NotFound() {
  return (
    <PageFrame width="auth">
      <div className="trc-card-glow trc-fade-in rounded-3xl p-8 text-center space-y-4">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-400/15 text-amber-300">
          <Compass className="h-7 w-7" />
        </div>
        <span className="trc-eyebrow">
          404 · Page Not Found
        </span>
        <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">
          That TRC Page Moved or Doesn&apos;t Exist
        </h1>
        <p className="text-xs sm:text-sm text-zinc-400">
          Head back to The Remnant Clan Official HQ or jump straight into active Box Battles, Quizzes, and Coin Trading.
        </p>
        <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="trc-gold-btn inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs"
          >
            <Home className="h-4 w-4" />
            <span>Back to HQ Home</span>
          </Link>
          <Link
            href="/battles"
            className="trc-btn-quiet"
          >
            <Swords className="h-4 w-4 text-amber-300" />
            <span>Open Box Battles</span>
          </Link>
        </div>
      </div>
    </PageFrame>
  );
}
