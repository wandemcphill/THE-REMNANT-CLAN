import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { isClanAdmin, isClanStaff } from "@/lib/clan-config";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";
import { QuizArenaCosmeticsService } from "./cosmetics-service";
import { QuizArenaLedgerService } from "./ledger";
import { QuizArenaMatchEngineService } from "./match-engine-service";
import { InMemoryQuizArenaStore } from "./memory-store";
import { initQuestionBankDiskReader } from "./question-bank-disk";
import { QuizArenaSoloService } from "./solo-service";
import type { QuizArenaStore } from "./store-types";
import { createSupabaseQuizArenaStore } from "./supabase-store";
import { QuizArenaTournamentService } from "./tournament-service";

export interface QuizArenaRuntime {
  store: QuizArenaStore;
  persistent: boolean;
  cosmetics: QuizArenaCosmeticsService;
  solo: QuizArenaSoloService;
  ledger: QuizArenaLedgerService;
  matches: QuizArenaMatchEngineService;
  tournaments: QuizArenaTournamentService;
}

export interface QuizArenaAuthContext {
  userId: string | null;
  displayName: string | null;
  isStaff: boolean;
  isAdmin: boolean;
}

function broadcastChannel(topic: string, event: string, payload: Record<string, unknown>) {
  const db = createServiceRoleClient();
  if (!db) return;
  void (async () => {
    try {
      const ch = db.channel(topic);
      await ch.send({ type: "broadcast", event, payload });
      await db.removeChannel(ch);
    } catch {
      // Realtime broadcast is an advisory wakeup; authoritative DB state & polling always succeed
    }
  })();
}

export function buildQuizArenaRuntime(
  store: QuizArenaStore,
  opts: { persistent?: boolean; now?: () => number } = {}
): QuizArenaRuntime {
  initQuestionBankDiskReader();
  const ledger = new QuizArenaLedgerService(store);
  const cosmetics = new QuizArenaCosmeticsService(store);
  const solo = new QuizArenaSoloService(store);

  let tournamentsRef: QuizArenaTournamentService | null = null;
  const matches = new QuizArenaMatchEngineService(store, {
    now: opts.now,
    broadcast: (matchId, version) =>
      broadcastChannel(`quiz-arena:match:${matchId}`, "tick", { version }),
    onMatchCompleted: async (tournamentId, matchId, participants, details) => {
      await tournamentsRef?.onMatchCompleted(
        tournamentId,
        matchId,
        participants,
        details
      );
    },
  });

  const tournaments = new QuizArenaTournamentService(store, matches, ledger, {
    now: opts.now,
    broadcastTournament: (tournamentId, version) =>
      broadcastChannel(`quiz-arena:tournament:${tournamentId}`, "tick", { version }),
  });
  tournamentsRef = tournaments;

  return {
    store,
    persistent: Boolean(opts.persistent),
    cosmetics,
    solo,
    ledger,
    matches,
    tournaments,
  };
}

let cachedRuntime: QuizArenaRuntime | null = null;
let rehearsalStore: InMemoryQuizArenaStore | null = null;

export function getQuizArenaRuntime(): QuizArenaRuntime {
  if (cachedRuntime) return cachedRuntime;

  const useDb = process.env.TRC_ARENA_DB_ENABLED === "1";
  const supaStore = useDb ? createSupabaseQuizArenaStore() : null;
  if (supaStore) {
    cachedRuntime = buildQuizArenaRuntime(supaStore, { persistent: true });
    return cachedRuntime;
  }

  rehearsalStore ??= new InMemoryQuizArenaStore({ withMockLedger: false });
  cachedRuntime = buildQuizArenaRuntime(rehearsalStore, { persistent: false });
  return cachedRuntime;
}

export function resetQuizArenaRuntimeForTests(next: QuizArenaRuntime | null): void {
  cachedRuntime = next;
}

/**
 * Resolves authoritative identity from TRC Supabase session + `public.profiles`
 * (never trusts user-editable metadata or client headers).
 */
export async function resolveQuizArenaAuth(): Promise<QuizArenaAuthContext> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return { userId: null, displayName: null, isStaff: false, isAdmin: false };
    }

    const adminDb = createServiceRoleClient();
    const client = adminDb ?? supabase;
    const { data: profileRow } = await client
      .from("profiles")
      .select("display_name, username, role")
      .eq("id", user.id)
      .maybeSingle();

    const p = profileRow as Pick<Profile, "display_name" | "username" | "role"> | null;
    const displayName =
      p?.display_name?.trim() || p?.username?.trim() || "TRC Challenger";

    // Sync identity into rehearsal in-memory store when DB flag is off in dev/preview
    if (!process.env.TRC_ARENA_DB_ENABLED || process.env.TRC_ARENA_DB_ENABLED !== "1") {
      const rt = getQuizArenaRuntime();
      if (rt.store instanceof InMemoryQuizArenaStore) {
        rt.store.seedUser(user.id, displayName);
      }
    }

    return {
      userId: user.id,
      displayName,
      isStaff: isClanStaff(p?.role),
      isAdmin: isClanAdmin(p?.role),
    };
  } catch {
    return { userId: null, displayName: null, isStaff: false, isAdmin: false };
  }
}

export function extractClientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]?.trim() || "unknown";
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export function unauthorizedResponse(msg = "Authentication required.") {
  return NextResponse.json({ ok: false, code: "UNAUTHORIZED", error: msg }, { status: 401 });
}

export function forbiddenResponse(msg = "Access denied.") {
  return NextResponse.json({ ok: false, code: "FORBIDDEN", error: msg }, { status: 403 });
}
