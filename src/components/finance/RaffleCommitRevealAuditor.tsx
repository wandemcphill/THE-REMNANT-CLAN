"use client";

import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { formatTrcCoin } from "@/lib/finance/money";

const WEEKDAYS = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Props mirror server `RaffleAuditReport` without importing server-side audit modules. */
export type RaffleAuditorReportView = {
  draw: {
    id: string;
    weekday: number;
    ticket_price: number | string;
    status: string;
    draw_at?: string | null;
    seed_commit?: string | null;
    seed_reveal?: string | null;
    snapshot_hash?: string | null;
    selection_algorithm_version?: string | null;
    ranked_splits?: number[] | null;
  };
  commitOk: boolean;
  snapshotOk: boolean | null;
  winnersOk: boolean | null;
  ticketCount: number;
  winners: Array<{
    rank: number;
    ticket_id: string;
    winner_user_id: string;
    payout_amount?: number | string | null;
  }>;
  issues: string[];
};

function formatSchedule(iso: string | null | undefined) {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(ms));
}

function shortHex(value: string | null | undefined, keep = 10) {
  if (!value) return "—";
  if (value.length <= keep + 1) return value;
  return `${value.slice(0, keep)}…`;
}

function checkLabel(ok: boolean | null, missingLabel: string) {
  if (ok === true) return { text: "Pass", className: "text-emerald-200" };
  if (ok === false) return { text: "Fail", className: "text-rose-200" };
  return { text: missingLabel, className: "text-zinc-500" };
}

type Props = {
  reports: RaffleAuditorReportView[];
};

export function RaffleCommitRevealAuditor({ reports }: Props) {
  return (
    <section
      id="raffle-auditor"
      className="trc-card scroll-mt-24 rounded-3xl p-5 sm:p-6 space-y-4"
    >
      <div>
        <p className="trc-eyebrow">Raffle</p>
        <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">
          Commit-reveal auditor
        </h2>
        <p className="mt-1 max-w-2xl text-xs text-zinc-500">
          Independent checks against stored seed_commit, seed_reveal, snapshot_hash, and
          winners. Uses rejection_sha256_v2 recomputation when snapshots exist.
        </p>
      </div>

      {reports.length === 0 ? (
        <EmptyState
          title="No settled draws to audit yet"
          description="After a draw settles (or cancels with a reveal), verification inputs appear here for owner review."
        />
      ) : (
        <div className="space-y-3">
          {reports.map((report) => {
            const commit = checkLabel(report.commitOk, "Pending");
            const snap = checkLabel(report.snapshotOk, "n/a");
            const winners = checkLabel(report.winnersOk, "n/a");
            const hasIssues = report.issues.length > 0;
            return (
              <article
                key={report.draw.id}
                className="rounded-2xl border border-[var(--trc-card-border)] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-zinc-100">
                      {WEEKDAYS[report.draw.weekday] || "Draw"} ·{" "}
                      {formatTrcCoin(report.draw.ticket_price)} TRC
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                      {report.draw.id} · {report.draw.status} · draw{" "}
                      {formatSchedule(report.draw.draw_at)}
                    </p>
                    <p className="mt-1 text-[11px] text-zinc-500">
                      Algo{" "}
                      <span className="font-mono text-zinc-300">
                        {report.draw.selection_algorithm_version || "—"}
                      </span>
                      {" · "}
                      {report.ticketCount} snapshot ticket
                      {report.ticketCount === 1 ? "" : "s"}
                    </p>
                  </div>
                  <ul className="flex flex-wrap gap-3 text-xs font-mono">
                    <li>
                      Commit{" "}
                      <span className={commit.className}>{commit.text}</span>
                    </li>
                    <li>
                      Snapshot{" "}
                      <span className={snap.className}>{snap.text}</span>
                    </li>
                    <li>
                      Winners{" "}
                      <span className={winners.className}>{winners.text}</span>
                    </li>
                  </ul>
                </div>

                <dl className="grid gap-2 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="trc-eyebrow">seed_commit</dt>
                    <dd
                      className="mt-0.5 break-all font-mono text-zinc-300"
                      title={report.draw.seed_commit || undefined}
                    >
                      {shortHex(report.draw.seed_commit, 16)}
                    </dd>
                  </div>
                  <div>
                    <dt className="trc-eyebrow">seed_reveal</dt>
                    <dd
                      className="mt-0.5 break-all font-mono text-zinc-300"
                      title={report.draw.seed_reveal || undefined}
                    >
                      {shortHex(report.draw.seed_reveal, 16)}
                    </dd>
                  </div>
                  <div>
                    <dt className="trc-eyebrow">snapshot_hash</dt>
                    <dd
                      className="mt-0.5 break-all font-mono text-zinc-300"
                      title={report.draw.snapshot_hash || undefined}
                    >
                      {shortHex(report.draw.snapshot_hash, 16)}
                    </dd>
                  </div>
                  <div>
                    <dt className="trc-eyebrow">ranked_splits</dt>
                    <dd className="mt-0.5 font-mono text-zinc-300">
                      {Array.isArray(report.draw.ranked_splits) &&
                      report.draw.ranked_splits.length > 0
                        ? report.draw.ranked_splits.join(" / ")
                        : "—"}
                    </dd>
                  </div>
                </dl>

                {report.winners.length > 0 ? (
                  <div className="overflow-x-auto rounded-xl border border-[var(--trc-card-border)]">
                    <table className="trc-data-table min-w-[420px]">
                      <thead>
                        <tr>
                          <th scope="col">Rank</th>
                          <th scope="col">Ticket</th>
                          <th scope="col">Winner</th>
                          <th scope="col">Payout</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.winners.map((w) => (
                          <tr key={`${report.draw.id}-${w.rank}`}>
                            <td className="tabular">{w.rank}</td>
                            <td className="font-mono text-[11px]">
                              {shortHex(w.ticket_id, 8)}
                            </td>
                            <td className="font-mono text-[11px]">
                              {shortHex(w.winner_user_id, 8)}
                            </td>
                            <td className="tabular">
                              {w.payout_amount != null
                                ? `${formatTrcCoin(w.payout_amount)} TRC`
                                : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}

                {hasIssues ? (
                  <StatusBanner
                    tone="warning"
                    title="Verification notes"
                    message={report.issues.join(" · ")}
                  />
                ) : (
                  <StatusBanner
                    tone="success"
                    message="Commit, snapshot, and winners checks passed for this draw."
                  />
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
