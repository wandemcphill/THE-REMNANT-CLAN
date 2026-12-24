 "use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import {
  CalendarDays,
  Check,
  Compass,
  Handshake,
  Heart,
  HeartHandshake,
  KeyRound,
  LockKeyhole,
  MapPin,
  Moon,
  Radar,
  ShieldCheck,
  Users,
} from "lucide-react";
import { AnimatedStickerCover } from "@/components/discovery/AnimatedStickerCover";

const SCENES = [
  {
    id: "community",
    label: "Find your people",
    title: "Your circle is bigger than romance.",
    caption: "Build friendships, meet people with shared interests and discover your kind of community.",
    stamp: "FRIENDS · COMMUNITY",
  },
  {
    id: "events",
    label: "Make a plan",
    title: "Turn shared interests into real plans.",
    caption: "Explore member-hosted hangouts, nights out, club events and travel-buddy requests.",
    stamp: "EVENTS · ACTIVITIES",
  },
  {
    id: "introductions",
    label: "Bring people together",
    title: "Good introductions begin with consent.",
    caption: "Suggest two people you know. Each person decides privately; nothing connects until both agree.",
    stamp: "REQUESTS · INTRODUCTIONS",
  },
  {
    id: "love",
    label: "Choose your pace",
    title: "Explore love without giving up control.",
    caption: "Choose how visible you are. A conversation opens only after a mutual match, and chats stay text-only.",
    stamp: "LOVE · PRIVACY CONTROLS",
  },
  {
    id: "nikah",
    label: "Move with intention",
    title: "Marriage-minded, with support when wanted.",
    caption: "Create a private Nikah profile and invite an optional Wali with limited, revocable access.",
    stamp: "NIKAH · OPTIONAL WALI",
  },
  {
    id: "blueprint",
    label: "Keep your compass",
    title: "Your Blueprint keeps your criteria yours.",
    caption: "Set must-haves, dealbreakers and a fit threshold, then choose private watch alerts.",
    stamp: "BLUEPRINT · PRIVATE ALERTS",
  },
] as const;

const SCENE_INTERVAL_MS = 3900;

function useConnectionsScene(hostRef: RefObject<HTMLDivElement | null>) {
  const [sceneIndex, setSceneIndex] = useState(0);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const reducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) return;

    let intervalId: number | null = null;
    const stop = () => {
      if (intervalId !== null) window.clearInterval(intervalId);
      intervalId = null;
    };
    const start = () => {
      if (intervalId !== null) return;
      intervalId = window.setInterval(() => {
        setSceneIndex((current) => (current + 1) % SCENES.length);
      }, SCENE_INTERVAL_MS);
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
  }, [hostRef]);

  return sceneIndex;
}

function Avatar({
  initials,
  tone,
  className = "",
}: {
  initials: string;
  tone: string;
  className?: string;
}) {
  return (
    <span className={`trc-connections-avatar ${tone} ${className}`}>
      {initials}
    </span>
  );
}

function ConnectionsSceneArt({ sceneIndex }: { sceneIndex: number }) {
  if (sceneIndex === 0) {
    return (
      <div className="trc-connections-orbit-stage">
        <div className="trc-connections-orbit-ring" />
        <div className="trc-connections-orbit-center">
          <HeartHandshake className="h-9 w-9 text-white" strokeWidth={1.7} />
          <span>YOUR CIRCLE</span>
        </div>
        <Avatar initials="AM" tone="trc-connections-avatar-violet" className="trc-connections-node-one" />
        <Avatar initials="K" tone="trc-connections-avatar-coral" className="trc-connections-node-two" />
        <Avatar initials="T" tone="trc-connections-avatar-blue" className="trc-connections-node-three" />
        <Avatar initials="N" tone="trc-connections-avatar-gold" className="trc-connections-node-four" />
        <span className="trc-connections-orbit-label"><Users className="h-3 w-3" /> FRIENDS &amp; COMMUNITY</span>
      </div>
    );
  }

  if (sceneIndex === 1) {
    return (
      <div className="trc-connections-activity-stage">
        <div className="trc-connections-event-card trc-connections-event-one">
          <span className="trc-connections-event-icon bg-[#2E6BFF]/20 text-[#9AB8FF]"><Users className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1"><strong>Community hangout</strong><small><MapPin className="h-3 w-3" /> Lagos · Area shown</small></span>
          <span className="trc-connections-event-tag">ACTIVITY</span>
        </div>
        <div className="trc-connections-event-card trc-connections-event-two">
          <span className="trc-connections-event-icon bg-[#FF5A36]/20 text-[#FFB09D]"><CalendarDays className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1"><strong>Night out</strong><small><Compass className="h-3 w-3" /> Host-listed event</small></span>
          <span className="trc-connections-event-tag">EVENT</span>
        </div>
        <div className="trc-connections-event-card trc-connections-event-three">
          <span className="trc-connections-event-icon bg-[#2CEAA3]/15 text-[#78EAC1]"><MapPin className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1"><strong>Travel buddy request</strong><small><Users className="h-3 w-3" /> Meet around shared plans</small></span>
          <span className="trc-connections-event-tag">REQUEST</span>
        </div>
        <span className="trc-connections-stage-note">ILLUSTRATIVE PREVIEW · NO LIVE MEMBER DATA</span>
      </div>
    );
  }

  if (sceneIndex === 2) {
    return (
      <div className="trc-connections-intro-stage">
        <div className="trc-connections-intro-person">
          <Avatar initials="A" tone="trc-connections-avatar-violet" />
          <strong>Person A</strong>
          <span>Private choice</span>
          <span className="trc-connections-yes"><Check className="h-3 w-3" /> ACCEPTED</span>
        </div>
        <div className="trc-connections-intro-link">
          <Handshake className="h-8 w-8 text-[#D7C7FF]" />
          <span>INTRODUCTION</span>
          <div className="trc-connections-link-line" />
        </div>
        <div className="trc-connections-intro-person">
          <Avatar initials="B" tone="trc-connections-avatar-coral" />
          <strong>Person B</strong>
          <span>Private choice</span>
          <span className="trc-connections-yes"><Check className="h-3 w-3" /> ACCEPTED</span>
        </div>
        <span className="trc-connections-stage-note">BOTH PEOPLE MUST AGREE</span>
      </div>
    );
  }

  if (sceneIndex === 3) {
    return (
      <div className="trc-connections-love-stage">
        <div className="trc-connections-visibility-card">
          <span className="trc-connections-card-label"><LockKeyhole className="h-3.5 w-3.5" /> YOU CONTROL VISIBILITY</span>
          <div className="trc-connections-visibility-grid">
            <span className="is-selected">Discoverable</span>
            <span>Private browsing</span>
            <span>Request only</span>
            <span>Hidden</span>
          </div>
        </div>
        <div className="trc-connections-match-flow">
          <Avatar initials="YOU" tone="trc-connections-avatar-violet" />
          <span className="trc-connections-match-heart"><Heart className="h-5 w-5 fill-current" /></span>
          <Avatar initials="?" tone="trc-connections-avatar-coral" />
        </div>
        <div className="trc-connections-match-confirm"><Check className="h-3.5 w-3.5" /> MUTUAL MATCH → TEXT CHAT</div>
      </div>
    );
  }

  if (sceneIndex === 4) {
    return (
      <div className="trc-connections-nikah-stage">
        <div className="trc-connections-nikah-profile">
          <span className="trc-connections-nikah-moon"><Moon className="h-7 w-7" /></span>
          <strong>PRIVATE NIKAH PROFILE</strong>
          <small>Marriage-minded introductions</small>
        </div>
        <div className="trc-connections-wali-connector"><span /> <span /> <span /></div>
        <div className="trc-connections-wali-card">
          <span className="trc-connections-wali-icon"><ShieldCheck className="h-6 w-6" /></span>
          <span><strong>Optional Wali</strong><small>Limited approved access</small></span>
          <span className="trc-connections-wali-status">REVOCABLE</span>
        </div>
        <span className="trc-connections-stage-note">FAMILY SUPPORT IS YOUR CHOICE</span>
      </div>
    );
  }

  return (
    <div className="trc-connections-blueprint-stage">
      <div className="trc-connections-blueprint-card">
        <div className="flex items-center justify-between gap-2">
          <span className="trc-connections-card-label"><Radar className="h-3.5 w-3.5" /> MY BLUEPRINT</span>
          <span className="trc-connections-private-tag"><KeyRound className="h-3 w-3" /> PRIVATE</span>
        </div>
        <div className="trc-connections-blueprint-row"><span>Must-haves</span><i className="is-long" /></div>
        <div className="trc-connections-blueprint-row"><span>Dealbreakers</span><i className="is-short" /></div>
        <div className="trc-connections-blueprint-row"><span>Fit threshold</span><i className="is-mid" /></div>
        <div className="trc-connections-alert"><span className="trc-connections-alert-pulse" /> Watch alert · Your schedule</div>
      </div>
      <div className="trc-connections-blueprint-orbit"><Radar className="h-7 w-7 text-[#D7C7FF]" /></div>
    </div>
  );
}

export function ConnectionsStoryPreview() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const sceneIndex = useConnectionsScene(hostRef);
  const scene = SCENES[sceneIndex];

  return (
    <div
      ref={hostRef}
      className="space-y-3"
      data-testid="connections-story-preview"
      aria-label="Animated overview of TRC Connections"
    >
      <AnimatedStickerCover className="h-[260px] rounded-2xl border border-[#A78BFA]/35 bg-[#0B1029] sm:h-[286px]">
        <div className="relative flex h-full w-full flex-col overflow-hidden rounded-2xl bg-[radial-gradient(circle_at_50%_40%,rgba(139,92,246,0.22),transparent_55%),linear-gradient(140deg,#17133A,#080F24)] p-4">
          <div className="relative z-10 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A78BFA]/40 bg-[#120F2F]/85 px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.16em] text-[#DDD6FE]">
              <HeartHandshake className="h-3.5 w-3.5" /> TRC CONNECTIONS
            </span>
            <span className="rounded-full border border-[#F5C542]/40 bg-[#2B2110]/85 px-2.5 py-1 text-[9px] font-black text-[#FDE68A]">
              18+ ONLY
            </span>
          </div>
          <div key={scene.id} className="trc-connections-scene-in relative z-10 flex min-h-0 flex-1 items-center justify-center">
            <ConnectionsSceneArt sceneIndex={sceneIndex} />
          </div>
          <div className="relative z-10 flex items-center justify-between gap-2 border-t border-white/10 pt-2">
            <span className="text-[9px] font-black uppercase tracking-[0.16em] text-[#C4B5FD]">{scene.stamp}</span>
            <span className="text-[9px] font-semibold text-white/55">SCENE {sceneIndex + 1} / {SCENES.length}</span>
          </div>
        </div>
      </AnimatedStickerCover>
      <div className="flex items-center justify-between gap-2 px-1">
        <span className="text-[9px] font-black uppercase tracking-[0.16em] text-[#C4B5FD]">{scene.label}</span>
        <div className="flex gap-1" aria-hidden="true">
          {SCENES.map((item, index) => (
            <span key={item.id} className={`h-1 w-5 rounded-full transition-colors ${index === sceneIndex ? "bg-[#C4B5FD]" : "bg-white/15"}`} />
          ))}
        </div>
      </div>
      <div className="min-h-[74px] px-1">
        <h3 className="font-display text-lg font-black leading-tight text-white sm:text-xl" aria-live="off">{scene.title}</h3>
        <p className="mt-1.5 text-xs leading-relaxed text-[#C9D6EE]">{scene.caption}</p>
      </div>
    </div>
  );
}
