"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Gamepad2, ShieldCheck, Sparkles, Trophy, User } from "lucide-react";
import {
  createHttpSoloClient,
  fetchQuizArenaMe,
  HttpTournamentService,
  saveCosmeticProfileHttp,
  type QuizArenaMeBundle,
} from "@/games/trc-quiz-arena/services/httpAdapters";
import type { SpecificCategoryId, TrcUserIdentity } from "@/games/trc-quiz-arena/types";

const TrcQuizArena = dynamic(
  () => import("@/games/trc-quiz-arena/TrcQuizArena").then((m) => m.TrcQuizArena),
  {
    ssr: false,
    loading: () => (
      <div
        role="status"
        className="mx-auto my-12 max-w-2xl rounded-3xl border border-white/15 bg-[#0A1332]/90 p-10 text-center text-sm font-semibold text-slate-200"
      >
        Preparing TRC Quiz Arena studio stage...
      </div>
    ),
  }
);

export interface TrcQuizArenaRouteInitial {
  view: "lobby" | "tournaments" | "profile";
  roomSlug?: string | null;
  spectateToken?: string;
}

export function TrcQuizArenaClientEntry({
  initial,
  lockedCategory,
}: {
  initial: TrcQuizArenaRouteInitial;
  lockedCategory?: SpecificCategoryId;
}) {
  const arenaBasePath = lockedCategory === "english-language"
    ? "/quizzes/ielts-prep-quiz"
    : "/quizzes/trc-quiz-arena";
  const router = useRouter();
  const [me, setMe] = useState<QuizArenaMeBundle | null>(null);
  const [meLoaded, setMeLoaded] = useState(false);

  const tournamentService = useMemo(() => new HttpTournamentService(), []);

  useEffect(() => {
    let mounted = true;
    void fetchQuizArenaMe()
      .then((bundle) => {
        if (!mounted) return;
        setMe(bundle);
      })
      .finally(() => {
        if (mounted) setMeLoaded(true);
      });

    return () => {
      mounted = false;
      try {
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          window.speechSynthesis.cancel();
        }
      } catch {
        // Ignore cleanup errors if speechSynthesis is unavailable
      }
    };
  }, []);

  const guestId = useMemo(() => {
    if (typeof window === "undefined") return "guest-ssr";
    try {
      const key = "trc_quiz_arena_guest_session_v1";
      const existing = window.localStorage.getItem(key);
      if (existing && existing.startsWith("guest_")) return existing;
      const bytes = new Uint8Array(6);
      window.crypto.getRandomValues(bytes);
      const id = `guest_${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
      window.localStorage.setItem(key, id);
      return id;
    } catch {
      return "guest_local";
    }
  }, []);

  const soloClient = useMemo(
    () => createHttpSoloClient(me?.authenticated ? undefined : guestId),
    [guestId, me?.authenticated]
  );

  const activeUser: TrcUserIdentity | null = useMemo(() => {
    if (!meLoaded) return null;
    if (me?.authenticated && me.identity?.id) {
      return {
        id: me.identity.id,
        displayName: me.identity.displayName,
        isAuthenticated: true,
      };
    }
    return {
      id: guestId,
      displayName: "Guest Player",
      isAuthenticated: false,
    };
  }, [guestId, me, meLoaded]);

  const handleSaveCosmetics = useCallback(
    async (patch: Parameters<typeof saveCosmeticProfileHttp>[0]) => {
      const res = await saveCosmeticProfileHttp(patch);
      if (res.ok && res.bundle) {
        setMe(res.bundle);
      }
      return { ok: res.ok, error: res.error };
    },
    []
  );

  const handleExit = useCallback(() => {
    router.push("/quizzes");
  }, [router]);

  return (
    <div
      data-testid="trc-quiz-arena-shell"
      className="min-h-[calc(100dvh-4.5rem)] w-full bg-[#060B1F] text-white pb-24 lg:pb-8 overflow-x-clip"
    >
      {/* Slim Native TRC Return & Route Context Bar (preserves AppShell & MobilePillDock) */}
      <nav
        aria-label="TRC Quiz Arena navigation bar"
        className="border-b border-white/10 bg-[#08102C]/95 backdrop-blur px-3 sm:px-5 py-2"
      >
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/quizzes"
              data-testid="qa-return-to-games"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0E1A42] hover:bg-[#162761] px-2.5 py-1.5 font-bold text-slate-200 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Return to Quiz Hub</span>
            </Link>
            <Link
              href={arenaBasePath}
              data-testid="qa-nav-arena-home"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 px-2.5 py-1.5 font-semibold text-slate-200"
            >
              <Gamepad2 className="h-3.5 w-3.5 text-[#F5B731]" aria-hidden="true" />
              <span>{lockedCategory === "english-language" ? "IELTS Prep Quiz" : "Arena Hub"}</span>
            </Link>
            <Link
              href={`${arenaBasePath}/tournaments`}
              data-testid="qa-nav-tournaments"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 px-2.5 py-1.5 font-semibold text-sky-200"
            >
              <Trophy className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
              <span>Tournaments</span>
            </Link>
            <Link
              href={`${arenaBasePath}/profile`}
              data-testid="qa-nav-profile"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 px-2.5 py-1.5 font-semibold text-purple-200"
            >
              <Sparkles className="h-3.5 w-3.5 text-purple-300" aria-hidden="true" />
              <span>Studio Profile</span>
            </Link>
          </div>

          <div className="flex items-center gap-2">
            {me?.authenticated ? (
              <span
                data-testid="qa-authenticated-identity-pill"
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/45 bg-emerald-500/15 px-3 py-1 font-bold text-emerald-200"
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{me.identity.displayName}</span>
                {typeof me.seenQuestionCount === "number" && (
                  <span className="text-[11px] text-emerald-300/80">
                    · {me.seenQuestionCount} seen
                  </span>
                )}
              </span>
            ) : (
              <Link
                href={`/login?next=${encodeURIComponent(arenaBasePath)}`}
                data-testid="qa-guest-identity-pill"
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/45 bg-amber-500/15 px-3 py-1 font-bold text-amber-200 hover:bg-amber-500/25"
              >
                <User className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Guest Player · Sign In for Tournaments</span>
              </Link>
            )}
          </div>
        </div>
      </nav>

      {!meLoaded || !activeUser ? (
        <div
          role="status"
          className="mx-auto my-12 max-w-2xl rounded-3xl border border-white/15 bg-[#0A1332]/90 p-10 text-center text-sm font-semibold text-slate-200"
        >
          Connecting TRC Quiz Arena identity &amp; question bank...
        </div>
      ) : (
        <TrcQuizArena
          currentUser={activeUser}
          initialView={initial.view}
          initialRoomSlug={initial.roomSlug ?? null}
          initialSpectateToken={initial.spectateToken}
          tournamentService={tournamentService}
          soloClient={soloClient}
          lockedCategory={lockedCategory}
          initialCosmeticProfile={me?.profile}
          onSaveCosmeticProfile={me?.authenticated ? handleSaveCosmetics : undefined}
          onExit={handleExit}
        />
      )}
    </div>
  );
}
