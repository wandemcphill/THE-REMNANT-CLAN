import { redirect } from "next/navigation";
import Link from "next/link";
import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import { resolveAdminPageGate } from "@/lib/auth/admin-page-gate";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { isPlatformOwnerRole } from "@/lib/finance/permissions";
import type { Profile } from "@/types/database";

export const dynamic = "force-dynamic";

interface ReadinessRow {
  product: string;
  adminHref: string;
  envSwitch: string;
  dbSwitch: string;
  financialSwitch: string;
  workerStatus: string;
  status: "Configured (Checks Only)" | "Partial (Free Only)" | "Blocked";
  blockers: string[];
}

const hasEnv = (k: string) => Boolean(process.env[k]?.trim());
const isOn = (k: string) => process.env[k]?.trim() === "1";

export default async function AdminReadinessPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: me } = user
    ? await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle()
    : { data: null };
  const currentUser = me as Profile | null;

  const gate = resolveAdminPageGate({
    userId: user?.id,
    role: currentUser?.role,
    required: "platform_owner",
    nextPath: "/admin/readiness",
  });

  if (gate.status === "unauthenticated") redirect(gate.signInHref);
  if (gate.status === "forbidden" || !currentUser || !isPlatformOwnerRole(currentUser.role)) {
    return (
      <PageFrame>
        <AccessDeniedState
          required="platform_owner"
          description="Launch Readiness & Feature Controls are restricted strictly to the Platform Owner."
        />
      </PageFrame>
    );
  }

  const svc = createServiceRoleClient();
  const [
    ajoRes,
    connRes,
    boardRes,
    whotRes,
    ludoRes,
    quizRes,
    finRes,
    bucketRes,
  ] = svc
    ? await Promise.all([
        svc.from("trc_ajo_settings").select("enabled, live_financials_enabled").limit(1).maybeSingle(),
        svc.from("connections_settings").select("id").limit(1).maybeSingle(),
        svc.from("trc_board_settings").select("game, enabled, wagering_enabled"),
        svc.from("trc_whot_settings").select("enabled, paid_enabled").limit(1).maybeSingle(),
        svc.from("trc_ludo_settings").select("enabled, classic_enabled, naija_enabled").limit(1).maybeSingle(),
        svc.from("trc_quiz_arena_settings").select("tournaments_enabled, paid_entry_enabled, payouts_enabled, compliance_approved").limit(1).maybeSingle(),
        svc.from("trc_coin_finance_settings").select("payment_mode, paystack_enabled, korapay_enabled").eq("id", "trc").maybeSingle(),
        svc.storage.listBuckets(),
      ])
    : Array(8).fill({ data: null });

  const workerConfigured = hasEnv("TRC_FINANCE_WORKER_SECRET");
  const buckets = new Set(((bucketRes.data ?? []) as Array<{ id: string }>).map((b) => b.id));

  const rows: ReadinessRow[] = [];

  // 1. Ajo / Isusu
  {
    const envOk = isOn("TRC_AJO_ENABLED");
    const realEnv = isOn("TRC_AJO_REAL_VALUE");
    const dbEnabled = Boolean(ajoRes.data?.enabled);
    const dbLive = Boolean(ajoRes.data?.live_financials_enabled);
    const blockers: string[] = [];
    if (!envOk) blockers.push("TRC_AJO_ENABLED != 1");
    if (!dbEnabled) blockers.push("trc_ajo_settings.enabled = false");
    if (!realEnv) blockers.push("TRC_AJO_REAL_VALUE = 0 (real-value circles disabled)");
    if (!dbLive) blockers.push("trc_ajo_settings.live_financials_enabled = false");
    if (!workerConfigured) blockers.push("TRC_FINANCE_WORKER_SECRET missing");
    rows.push({
      product: "TRC Ajo / Isusu",
      adminHref: "/admin/ajo",
      envSwitch: envOk ? "Yes (1)" : "No (0)",
      dbSwitch: dbEnabled ? "Yes" : "No",
      financialSwitch: realEnv && dbLive ? "Yes" : `Paused (env=${realEnv ? 1 : 0}, db=${dbLive})`,
      workerStatus: workerConfigured ? "Shared secret present" : "Shared secret missing",
      status: !envOk || !dbEnabled ? "Blocked" : realEnv && dbLive ? "Configured (Checks Only)" : "Partial (Free Only)",
      blockers,
    });
  }

  // 2. Connections + Didit
  {
    const envOk = isOn("TRC_CONNECTIONS_ENABLED");
    const purchEnv = isOn("TRC_CONNECTIONS_PURCHASES");
    const dbOk = Boolean(connRes.data?.id);
    const bucketOk = buckets.has(process.env.TRC_CONNECTIONS_MEDIA_BUCKET?.trim() || "connections-private");
    const diditOk = hasEnv("DIDIT_API_KEY") && hasEnv("DIDIT_WORKFLOW_ID") && hasEnv("DIDIT_WEBHOOK_SECRET");
    const blockers: string[] = [];
    if (!envOk) blockers.push("TRC_CONNECTIONS_ENABLED != 1");
    if (!dbOk) blockers.push("connections_settings row missing");
    if (!bucketOk) blockers.push("Private storage bucket connections-private missing");
    if (!purchEnv) blockers.push("TRC_CONNECTIONS_PURCHASES = 0 (paid products off)");
    if (!diditOk) blockers.push("DIDIT_API_KEY / DIDIT_WORKFLOW_ID / DIDIT_WEBHOOK_SECRET missing");
    rows.push({
      product: "TRC Connections & Didit V3",
      adminHref: "/admin/connections",
      envSwitch: envOk ? "Yes (1)" : "No (0)",
      dbSwitch: dbOk && bucketOk ? "Yes" : "Partial",
      financialSwitch: purchEnv ? "Yes (1)" : "Paused (0)",
      workerStatus: workerConfigured ? "Shared secret present" : "Shared secret missing",
      status: !envOk || !dbOk || !bucketOk ? "Blocked" : purchEnv && diditOk ? "Configured (Checks Only)" : "Partial (Free Only)",
      blockers,
    });
  }

  // 3. Platform Host
  {
    rows.push({
      product: "Platform Host",
      adminHref: "/admin",
      envSwitch: "Always On",
      dbSwitch: "Yes (clan_settings)",
      financialSwitch: finRes.data?.payment_mode ?? "paused",
      workerStatus: "N/A",
      status: "Configured (Checks Only)",
      blockers: [],
    });
  }

  // 4. Board Games (Scrabble & Checkers)
  {
    const envOk = isOn("TRC_BOARD_GAMES_ENABLED");
    const realEnv = isOn("TRC_BOARD_GAMES_REAL_VALUE");
    const bgRows = (boardRes.data ?? []) as Array<{ game: string; enabled: boolean; wagering_enabled: boolean }>;
    const dbEnabled = bgRows.length >= 2 && bgRows.every((r) => r.enabled);
    const dbWager = bgRows.length >= 2 && bgRows.every((r) => r.wagering_enabled);
    const blockers: string[] = [];
    if (!envOk) blockers.push("TRC_BOARD_GAMES_ENABLED != 1");
    if (!dbEnabled) blockers.push("trc_board_settings disabled");
    if (!realEnv) blockers.push("TRC_BOARD_GAMES_REAL_VALUE = 0");
    rows.push({
      product: "Scrabble & Checkers / Draughts",
      adminHref: "/admin/board-games",
      envSwitch: envOk ? "Yes (1)" : "No (0)",
      dbSwitch: dbEnabled ? "Yes" : "No",
      financialSwitch: realEnv && dbWager ? "Yes" : `Paused (env=${realEnv ? 1 : 0}, db=${dbWager})`,
      workerStatus: workerConfigured ? "Shared secret present" : "Shared secret missing",
      status: !envOk || !dbEnabled ? "Blocked" : realEnv && dbWager ? "Configured (Checks Only)" : "Partial (Free Only)",
      blockers,
    });
  }

  // 5. WHOT Arena
  {
    const envOk = isOn("TRC_WHOT_ENABLED");
    const realEnv = isOn("TRC_WHOT_REAL_VALUE");
    const dbEnabled = Boolean(whotRes.data?.enabled);
    const dbPaid = Boolean(whotRes.data?.paid_enabled);
    const blockers: string[] = [];
    if (!envOk) blockers.push("TRC_WHOT_ENABLED != 1");
    if (!dbEnabled) blockers.push("trc_whot_settings.enabled = false");
    if (!realEnv) blockers.push("TRC_WHOT_REAL_VALUE = 0");
    if (!dbPaid) blockers.push("trc_whot_settings.paid_enabled = false");
    if (!hasEnv("TRC_WHOT_SESSION_SECRET")) blockers.push("TRC_WHOT_SESSION_SECRET missing");
    rows.push({
      product: "WHOT Arena",
      adminHref: "/admin/whot-arena",
      envSwitch: envOk ? "Yes (1)" : "No (0)",
      dbSwitch: dbEnabled ? "Yes" : "No",
      financialSwitch: realEnv && dbPaid ? "Yes" : `Paused (env=${realEnv ? 1 : 0}, db=${dbPaid})`,
      workerStatus: workerConfigured ? "Shared secret present" : "Shared secret missing",
      status: !envOk || !dbEnabled ? "Blocked" : realEnv && dbPaid ? "Configured (Checks Only)" : "Partial (Free Only)",
      blockers,
    });
  }

  // 6. Ludo 3D
  {
    const envOk = isOn("TRC_LUDO_ENABLED");
    const realEnv = isOn("TRC_LUDO_REAL_VALUE");
    const dbEnabled = Boolean(ludoRes.data?.enabled && ludoRes.data?.classic_enabled && ludoRes.data?.naija_enabled);
    const blockers: string[] = [];
    if (!envOk) blockers.push("TRC_LUDO_ENABLED != 1");
    if (!dbEnabled) blockers.push("trc_ludo_settings disabled");
    if (!realEnv) blockers.push("TRC_LUDO_REAL_VALUE = 0");
    if (!hasEnv("TRC_LUDO_SESSION_SECRET")) blockers.push("TRC_LUDO_SESSION_SECRET missing");
    rows.push({
      product: "Ludo 3D (Classic & Naija)",
      adminHref: "/admin/ludo",
      envSwitch: envOk ? "Yes (1)" : "No (0)",
      dbSwitch: dbEnabled ? "Yes" : "No",
      financialSwitch: realEnv ? "Yes (1)" : "Paused (0)",
      workerStatus: workerConfigured ? "Shared secret present" : "Shared secret missing",
      status: !envOk || !dbEnabled ? "Blocked" : realEnv ? "Configured (Checks Only)" : "Partial (Free Only)",
      blockers,
    });
  }

  // 7. Quiz Arena & Quizzes
  {
    const dbEnv = isOn("TRC_ARENA_DB_ENABLED");
    const rngOk = hasEnv("TRC_ARENA_RNG_SALT");
    const tournEnv = isOn("QUIZ_TOURNAMENTS_ENABLED");
    const paidEnv = isOn("QUIZ_TOURNAMENT_PAID_ENTRY_ENABLED");
    const compEnv = isOn("QUIZ_TOURNAMENT_COMPLIANCE_APPROVED");
    const dbEnabled = Boolean(quizRes.data?.tournaments_enabled);
    const dbPaid = Boolean(quizRes.data?.paid_entry_enabled && quizRes.data?.payouts_enabled && quizRes.data?.compliance_approved);
    const blockers: string[] = [];
    if (!dbEnv) blockers.push("TRC_ARENA_DB_ENABLED != 1");
    if (!rngOk) blockers.push("TRC_ARENA_RNG_SALT missing");
    if (!tournEnv) blockers.push("QUIZ_TOURNAMENTS_ENABLED != 1");
    if (!paidEnv || !compEnv || !dbPaid) blockers.push("Quiz paid entry / compliance approval disabled");
    rows.push({
      product: "Quiz Arena & All TRC Quizzes",
      adminHref: "/admin/quiz-arena",
      envSwitch: dbEnv && tournEnv ? "Yes (1)" : `Partial (DB=${dbEnv ? 1 : 0})`,
      dbSwitch: dbEnabled ? "Yes" : "No",
      financialSwitch: paidEnv && compEnv && dbPaid ? "Yes" : "Paused (Free Open)",
      workerStatus: workerConfigured ? "Shared secret present" : "Shared secret missing",
      status: !dbEnv || !rngOk || !dbEnabled ? "Blocked" : paidEnv && dbPaid ? "Configured (Checks Only)" : "Partial (Free Only)",
      blockers,
    });
  }

  // 8. TRC Coin Payment Providers
  {
    const paystackOk = hasEnv("PAYSTACK_SECRET_KEY");
    const koraOk = hasEnv("KORAPAY_SECRET_KEY") && hasEnv("KORAPAY_WEBHOOK_SECRET");
    const mode = finRes.data?.payment_mode ?? "paused";
    const blockers: string[] = [];
    if (!paystackOk) blockers.push("PAYSTACK_SECRET_KEY missing");
    if (!koraOk) blockers.push("KORAPAY_SECRET_KEY / KORAPAY_WEBHOOK_SECRET missing");
    if (mode === "paused") blockers.push("trc_coin_finance_settings.payment_mode = paused");
    rows.push({
      product: "TRC Coin Wholesale Providers",
      adminHref: "/admin/finance",
      envSwitch: paystackOk && koraOk ? "Yes (Both)" : paystackOk ? "Paystack Only" : "Missing",
      dbSwitch: `mode=${mode}`,
      financialSwitch: mode === "automatic" ? "Automatic" : mode,
      workerStatus: workerConfigured ? "Shared secret present" : "Shared secret missing",
      status: paystackOk && koraOk && mode !== "paused" ? "Configured (Checks Only)" : "Blocked",
      blockers,
    });
  }

  return (
    <PageFrame width="wide">
      <AdminSubNav viewerRole={currentUser.role} hasTreasuryAccess />
      <PageHeader
        eyebrow="Platform Owner · Launch Control"
        title="Launch Readiness & Feature Matrix"
        description="Configuration snapshot across Render variables, Supabase settings/storage, and finance switches. This page does not run live payment or Didit sandbox tests, verify scheduled-job health, or prove two-account gameplay. Secrets are never displayed."
      />
      <div className="trc-card overflow-x-auto rounded-2xl p-4">
        <table className="w-full min-w-[780px] text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--trc-border)] text-xs uppercase tracking-wider text-[var(--trc-ink-muted)]">
              <th className="py-2 pr-4">Product</th>
              <th className="py-2 pr-4">Env Switch</th>
              <th className="py-2 pr-4">DB Switch</th>
              <th className="py-2 pr-4">Financial Switch</th>
              <th className="py-2 pr-4">Worker auth secret</th>
              <th className="py-2 pr-4">Configuration Status</th>
              <th className="py-2">Exact Blockers</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--trc-border)]">
            {rows.map((r) => (
              <tr key={r.product} className="align-top">
                <td className="py-3 pr-4 font-semibold">
                  <Link href={r.adminHref} className="underline-offset-4 hover:underline">
                    {r.product}
                  </Link>
                </td>
                <td className="py-3 pr-4 text-xs">{r.envSwitch}</td>
                <td className="py-3 pr-4 text-xs">{r.dbSwitch}</td>
                <td className="py-3 pr-4 text-xs">{r.financialSwitch}</td>
                <td className="py-3 pr-4 text-xs">{r.workerStatus}</td>
                <td className="py-3 pr-4">
                  <span
                    className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      r.status === "Configured (Checks Only)"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : r.status === "Partial (Free Only)"
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-rose-500/20 text-rose-300"
                    }`}
                  >
                    {r.status}
                  </span>
                </td>
                <td className="py-3 text-xs text-[var(--trc-ink-muted)]">
                  {r.blockers.length === 0 ? "None" : r.blockers.join(" · ")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PageFrame>
  );
}
