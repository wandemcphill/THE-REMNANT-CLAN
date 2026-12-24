"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type RefObject } from "react";
import { ArrowLeftRight, CalendarClock, CheckCircle2, CircleDollarSign, ShieldCheck, Sparkles, Ticket, Users } from "lucide-react";

const PROMO_SCENE_MS = 3600;

function usePromoSceneSequence(
  hostRef: RefObject<HTMLDivElement | null>,
  sceneCount: number,
): number {
  const [sceneIndex, setSceneIndex] = useState(0);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const reducedMotion = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) return;

    let intervalId: number | null = null;
    const stop = () => {
      if (intervalId !== null) window.clearInterval(intervalId);
      intervalId = null;
    };
    const start = () => {
      if (intervalId !== null) return;
      intervalId = window.setInterval(() => {
        setSceneIndex((current) => (current + 1) % sceneCount);
      }, PROMO_SCENE_MS);
    };

    if (typeof IntersectionObserver === "undefined") {
      start();
      return stop;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) start();
        else stop();
      },
      { threshold: 0.2 },
    );
    observer.observe(host);

    return () => {
      stop();
      observer.disconnect();
    };
  }, [hostRef, sceneCount]);

  return sceneIndex;
}

const AJO_SCENES = [
  {
    title: "Start with a circle",
    caption: "Choose a contribution amount, cadence and member count.",
  },
  {
    title: "Track every contribution",
    caption: "Keep obligations, updates and room activity in one place.",
  },
  {
    title: "Understand the rotation",
    caption: "Review payout order, safeguards and terms before joining.",
  },
] as const;

const RAFFLE_SCENES = [
  {
    title: "Find an eligible draw",
    caption: "Review the prize, entry requirement, draw time and rules.",
  },
  {
    title: "Follow the draw",
    caption: "See the published commitment and the settled result.",
  },
  {
    title: "Celebrate big-win moments",
    caption: "Explore published results and winner celebrations.",
  },
] as const;

export function AjoAdvertPreview({
  liveFinancialsEnabled,
}: {
  liveFinancialsEnabled: boolean;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const sceneIndex = usePromoSceneSequence(hostRef, AJO_SCENES.length);
  const scene = AJO_SCENES[sceneIndex];

  return (
    <div
      ref={hostRef}
      className="relative isolate min-h-[176px] overflow-hidden rounded-2xl border border-[#2CEAA3]/25 bg-[#071B1A] p-4"
      data-testid="ajo-advert-preview"
      aria-label="Animated TRC Ajo advert"
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_78%_22%,rgba(44,234,163,0.2),transparent_45%),linear-gradient(120deg,#071B1A,#101A2B)]" />
      <div className="absolute -right-5 top-1 h-32 w-32 opacity-30">
        <Image
          src="/stickers/pidgin/clan-reactions/together-we-win.webp"
          alt=""
          fill
          sizes="128px"
          className="object-contain"
        />
      </div>
      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2CEAA3]/35 bg-[#0A2A22]/85 px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.15em] text-[#7DF2C2]">
          <Users className="h-3 w-3" /> TRC Ajo / Isusu
        </span>
        <span className="rounded-full border border-white/15 bg-black/25 px-2 py-1 text-[9px] font-bold text-[#D5E0F5]">
          {liveFinancialsEnabled ? "Live programme" : "Preview mode"}
        </span>
      </div>

      <div className="relative z-10 mt-3 flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col justify-center">
          <p className="font-display text-base font-black text-white sm:text-lg">
            {scene.title}
          </p>
          <p className="mt-1 max-w-[18rem] text-[10px] leading-relaxed text-[#B7C8D8] sm:text-[11px]">
            {scene.caption}
          </p>
          <div className="mt-3 flex gap-1.5" aria-hidden="true">
            {AJO_SCENES.map((item, index) => (
              <span
                key={item.title}
                className={
                  "h-1 w-8 rounded-full transition-colors " +
                  (index === sceneIndex ? "bg-[#2CEAA3]" : "bg-white/20")
                }
              />
            ))}
          </div>
        </div>

        <div className="relative flex h-[88px] w-[116px] shrink-0 items-center justify-center rounded-xl border border-[#2CEAA3]/20 bg-[#0A2925]/80 p-2">
          {sceneIndex === 0 ? (
            <div className="flex items-center gap-1.5" aria-hidden="true">
              {["A", "B", "C", "D"].map((member, index) => (
                <span
                  key={member}
                  className={
                    "flex h-8 w-8 items-center justify-center rounded-full border text-[10px] font-black text-white shadow-lg " +
                    (index % 2 === 0
                      ? "border-[#2CEAA3]/60 bg-[#12634D]"
                      : "border-[#F5C542]/60 bg-[#73571A]")
                  }
                >
                  {member}
                </span>
              ))}
            </div>
          ) : sceneIndex === 1 ? (
            <div className="w-full space-y-2" aria-hidden="true">
              <div className="flex items-center justify-between text-[8px] font-bold text-[#B7C8D8]">
                <span>Contributions</span>
                <span>3 / 5</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-white/10">
                <div className="h-full w-3/5 rounded-full bg-gradient-to-r from-[#10B981] to-[#F5C542] transition-all duration-700" />
              </div>
              <div className="flex items-center gap-1 text-[8px] font-bold text-[#7DF2C2]">
                <CheckCircle2 className="h-3 w-3" /> Activity tracked
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2" aria-hidden="true">
              <span className="flex h-10 w-10 items-center justify-center rounded-full border border-[#2CEAA3]/50 bg-[#0E513F] text-white">
                <CalendarClock className="h-5 w-5" />
              </span>
              <ArrowLeftRight className="h-4 w-4 text-[#F5C542]" />
              <span className="flex h-10 w-10 items-center justify-center rounded-full border border-[#F5C542]/50 bg-[#584313] text-white">
                <CircleDollarSign className="h-5 w-5" />
              </span>
            </div>
          )}
        </div>
      </div>
      <p className="relative z-10 mt-2 text-[9px] font-medium text-[#86A99F]">
        Explore room details and safeguards before you join.
      </p>
    </div>
  );
}

export function RaffleWinsAdvertPreview() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const sceneIndex = usePromoSceneSequence(hostRef, RAFFLE_SCENES.length);
  const scene = RAFFLE_SCENES[sceneIndex];

  return (
    <div
      ref={hostRef}
      className="relative isolate min-h-[176px] overflow-hidden rounded-2xl border border-[#FF5A36]/35 bg-[#151126] p-4"
      data-testid="raffle-wins-advert-preview"
      aria-label="Animated TRC raffle and winner celebration advert"
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_75%_30%,rgba(245,197,66,0.22),transparent_38%),linear-gradient(130deg,#1B1027,#11152F)]" />
      {sceneIndex === 2 ? (
        <div className="absolute -right-3 -top-2 h-36 w-36 opacity-80">
          <Image
            src="/stickers/pidgin/celebration-owambe/big-win.webp"
            alt=""
            fill
            sizes="144px"
            className="object-contain"
          />
        </div>
      ) : null}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FF5A36]/40 bg-[#241326]/85 px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.15em] text-[#FFB09D]">
          <Ticket className="h-3 w-3" /> TRC Coin Raffle
        </span>
        <span className="rounded-full border border-[#F5C542]/35 bg-black/35 px-2 py-1 text-[9px] font-black text-[#FDE68A]">
          18+
        </span>
      </div>

      <div className="relative z-10 mt-3 flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col justify-center">
          <p className="font-display text-base font-black text-white sm:text-lg">
            {scene.title}
          </p>
          <p className="mt-1 max-w-[18rem] text-[10px] leading-relaxed text-[#C5CBE0] sm:text-[11px]">
            {scene.caption}
          </p>
          <div className="mt-3 flex gap-1.5" aria-hidden="true">
            {RAFFLE_SCENES.map((item, index) => (
              <span
                key={item.title}
                className={
                  "h-1 w-8 rounded-full transition-colors " +
                  (index === sceneIndex ? "bg-[#FF5A36]" : "bg-white/20")
                }
              />
            ))}
          </div>
        </div>

        <div className="relative flex h-[88px] w-[116px] shrink-0 items-center justify-center rounded-xl border border-[#F5C542]/20 bg-[#19152D]/90 p-2">
          {sceneIndex === 0 ? (
            <div
              className="relative flex h-[68px] w-[68px] items-center justify-center rounded-full border-[5px] border-[#F5C542] shadow-[0_0_22px_rgba(245,197,66,0.28)] transition-transform duration-[3600ms]"
              style={{
                background: "conic-gradient(#F5C542 0 45deg,#E85B3F 45deg 90deg,#3867B7 90deg 135deg,#F5C542 135deg 180deg,#E85B3F 180deg 225deg,#3867B7 225deg 270deg,#F5C542 270deg 315deg,#E85B3F 315deg 360deg)",
                transform: "rotate(58deg)",
              }}
              aria-hidden="true"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#F5C542] bg-[#11152F] text-[7px] font-black text-white">
                TRC
              </span>
            </div>
          ) : sceneIndex === 1 ? (
            <div className="flex flex-col items-center gap-1.5" aria-hidden="true">
              <ShieldCheck className="h-8 w-8 text-[#7DF2C2]" />
              <span className="text-[8px] font-black uppercase tracking-wider text-[#D5E0F5]">
                Seed revealed
              </span>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1.5" aria-hidden="true">
              <Sparkles className="h-7 w-7 text-[#F5C542]" />
              <span className="text-[8px] font-black uppercase tracking-wider text-[#FDE68A]">
                Winner moment
              </span>
            </div>
          )}
        </div>
      </div>
      <p className="relative z-10 mt-2 text-[9px] font-medium text-[#A9A3BD]">
        Promotional preview only · entry does not guarantee a prize.
      </p>
    </div>
  );
}
