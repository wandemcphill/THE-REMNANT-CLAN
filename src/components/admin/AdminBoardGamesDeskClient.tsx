"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { MANDATORY_HOUSE_COMMISSION_BPS } from "@/lib/board-games/finance";
import { CHECKERS_RULES, SCRABBLE_RULES, type DisputeRow, type GameId, type GameSettings, type LedgerRefRow, type MatchRow, type SuspensionRow } from "@/lib/board-games/model";
import type { RoomView } from "@/lib/board-games/service";

interface AdminOverviewPayload {
  settings: { scrabble: GameSettings; checkers: GameSettings };
  dictionary: { id: string; name: string; version: string; wordCount: number; nigerianWordCount: number };
  rooms: RoomView[];
  matches: MatchRow[];
  completedMatches: MatchRow[];
  suspiciousMatches: MatchRow[];
  disputes: DisputeRow[];
  suspensions: SuspensionRow[];
  escrow: { heldEntries: number; heldTrc: number; pendingSettlements: number };
  recentLedger: LedgerRefRow[];
}

const field =
  "w-full rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface-2)] px-3 py-2 text-sm text-[var(--trc-ink)]";
const btn =
  "rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface-2)] px-3 py-2 text-xs font-semibold text-[var(--trc-ink)] hover:border-[var(--trc-blue)] disabled:opacity-50";

export function AdminBoardGamesDeskClient() {
  const [game, setGame] = useState<GameId>("scrabble");
  const [data, setData] = useState<AdminOverviewPayload | null>(null);
  const [draft, setDraft] = useState<GameSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [targetUser, setTargetUser] = useState("");
  const [suspendReason, setSuspendReason] = useState("");
  const [suspendHours, setSuspendHours] = useState("24");
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const res = await fetch("/api/board-games/admin", { cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      setError(json?.error ?? "Could not load board games admin desk (staff access required).");
      return;
    }
    setError(null);
    const overview = json as AdminOverviewPayload;
    setData(overview);
    setDraft(overview.settings[game]);
  }, [game]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (data) setDraft(data.settings[game]);
  }, [game, data]);

  async function postAdmin(payload: Record<string, unknown>, okMessage: string) {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/board-games/admin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      setFeedback(res.ok && json.ok ? okMessage : json?.error ?? "Action failed.");
      if (res.ok && json.ok) await load();
    } finally {
      setBusy(false);
    }
  }

  async function runSweep() {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/board-games/process-due", { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.ok) {
        setFeedback(
          `Sweep done: ${json.forfeits ?? 0} timeouts, ${json.refunds ?? 0} refunds, ${json.settled ?? 0} settlements retried, ${json.expiredRooms ?? 0} rooms & ${json.expiredTickets ?? 0} tickets expired.`,
        );
        await load();
      } else {
        setFeedback(json?.error ?? "Sweeper run failed.");
      }
    } finally {
      setBusy(false);
    }
  }

  if (error) return <p role="alert" className="text-sm text-[var(--trc-flame)]">{error}</p>;
  if (!data || !draft) return <p className="text-sm text-[var(--trc-ink-muted)]">Loading Board Games Ops Desk…</p>;

  const allRules = game === "scrabble" ? [...SCRABBLE_RULES] : [...CHECKERS_RULES];

  const toggleRuleset = (r: string) => {
    const has = draft.rulesets.includes(r);
    const next = has ? draft.rulesets.filter((x) => x !== r) : [...draft.rulesets, r];
    if (next.length > 0) setDraft({ ...draft, rulesets: next });
  };

  return (
    <div className="space-y-6" data-testid="admin-board-games-desk">
      {feedback ? (
        <p role="status" className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface)] px-4 py-2.5 text-sm">
          {feedback}
        </p>
      ) : null}

      {/* Top Game Switch & Manual Sweeper */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {(["scrabble", "checkers"] as const).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGame(g)}
              className={`rounded-full px-4 py-2 text-xs font-bold capitalize ${
                game === g
                  ? "bg-[var(--trc-blue)] text-[var(--trc-blue-ink)]"
                  : "border border-[var(--trc-border)] text-[var(--trc-ink)]"
              }`}
            >
              {g} Settings
            </button>
          ))}
        </div>
        <button type="button" disabled={busy} onClick={() => void runSweep()} className={btn}>
          Run Sweeper Now (Timeouts &amp; Settlements)
        </button>
      </div>

      {/* KPI Strip */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          ["Open / Active Rooms", String(data.rooms.length)],
          ["Live Matches", String(data.matches.length)],
          ["Held Escrow Entries", String(data.escrow.heldEntries)],
          ["Held TRC in Escrow", data.escrow.heldTrc.toLocaleString()],
          ["Pending Settlements", String(data.escrow.pendingSettlements)],
        ].map(([k, v]) => (
          <div key={k} className="trc-card rounded-2xl p-4">
            <div className="text-xs text-[var(--trc-ink-muted)]">{k}</div>
            <div className="mt-1 text-2xl font-black tabular-nums">{v}</div>
          </div>
        ))}
      </section>

      {/* Game Settings, Commission, Buy-Ins, Rulesets, Dictionary, Spectators, Clocks */}
      <section className="trc-card space-y-4 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-black capitalize">{game} Rules &amp; Economy Controls</h2>
          <span className="text-xs text-[var(--trc-ink-muted)]">
            Fixed commission: {(MANDATORY_HOUSE_COMMISSION_BPS / 100).toFixed(0)}% ({MANDATORY_HOUSE_COMMISSION_BPS} bps)
          </span>
        </div>

        <div className="flex flex-wrap gap-5 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={draft.enabled} onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })} />
            Game Enabled
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={draft.wageringEnabled}
              onChange={(e) => setDraft({ ...draft, wageringEnabled: e.target.checked })}
            />
            Wagering Enabled
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={draft.spectatorsEnabled}
              onChange={(e) => setDraft({ ...draft, spectatorsEnabled: e.target.checked })}
            />
            Spectators Permitted
          </label>
          {game === "scrabble" ? (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={draft.nigerianPackEnabled}
                onChange={(e) => setDraft({ ...draft, nigerianPackEnabled: e.target.checked })}
              />
              Nigerian English Dictionary Pack Enabled
            </label>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs">
            <p className="font-semibold">Platform commission: fixed 10%</p>
            <p className="mt-1 text-[var(--trc-ink-muted)]">The same 10% applies to every TRC Coin wager game and cannot be changed per game.</p>
          </div>
          <label className="text-xs font-semibold">
            Min Buy-In (TRC)
            <input
              className={`${field} mt-1`}
              type="number"
              min={1}
              value={draft.minBuyIn}
              onChange={(e) => setDraft({ ...draft, minBuyIn: Number(e.target.value) })}
            />
          </label>
          <label className="text-xs font-semibold">
            Max Buy-In (TRC)
            <input
              className={`${field} mt-1`}
              type="number"
              min={1}
              value={draft.maxBuyIn}
              onChange={(e) => setDraft({ ...draft, maxBuyIn: Number(e.target.value) })}
            />
          </label>
          <label className="text-xs font-semibold">
            Default Spectator Delay (s)
            <input
              className={`${field} mt-1`}
              type="number"
              min={0}
              max={300}
              value={draft.defaultSpectatorDelay}
              onChange={(e) => setDraft({ ...draft, defaultSpectatorDelay: Number(e.target.value) })}
            />
          </label>
          <label className="text-xs font-semibold">
            Min Turn Clock (s)
            <input
              className={`${field} mt-1`}
              type="number"
              min={10}
              value={draft.minTurnTimer}
              onChange={(e) => setDraft({ ...draft, minTurnTimer: Number(e.target.value) })}
            />
          </label>
          <label className="text-xs font-semibold">
            Max Turn Clock (s)
            <input
              className={`${field} mt-1`}
              type="number"
              min={10}
              value={draft.maxTurnTimer}
              onChange={(e) => setDraft({ ...draft, maxTurnTimer: Number(e.target.value) })}
            />
          </label>
          <label className="text-xs font-semibold">
            Min Match Minutes
            <input
              className={`${field} mt-1`}
              type="number"
              min={1}
              value={draft.minMatchMinutes}
              onChange={(e) => setDraft({ ...draft, minMatchMinutes: Number(e.target.value) })}
            />
          </label>
          <label className="text-xs font-semibold">
            Max Match Minutes
            <input
              className={`${field} mt-1`}
              type="number"
              min={1}
              value={draft.maxMatchMinutes}
              onChange={(e) => setDraft({ ...draft, maxMatchMinutes: Number(e.target.value) })}
            />
          </label>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold">Supported Rulesets</p>
          <div className="flex flex-wrap gap-3 text-sm">
            {allRules.map((r) => (
              <label key={r} className="flex items-center gap-2 rounded-lg border border-[var(--trc-border)] px-3 py-1.5 text-xs">
                <input type="checkbox" checked={draft.rulesets.includes(r)} onChange={() => toggleRuleset(r)} />
                <span>{r}</span>
              </label>
            ))}
          </div>
        </div>

        {game === "scrabble" ? (
          <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-2)] p-3 text-xs">
            <strong>Approved Word Dictionary:</strong> {data.dictionary.name} ({data.dictionary.version}) ·{" "}
            {data.dictionary.wordCount.toLocaleString()} standard entries + {data.dictionary.nigerianWordCount.toLocaleString()} Nigerian pack words
          </div>
        ) : null}

        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void postAdmin(
              {
                game,
                enabled: draft.enabled,
                wageringEnabled: draft.wageringEnabled,
                commissionBps: MANDATORY_HOUSE_COMMISSION_BPS,
                minBuyIn: draft.minBuyIn,
                maxBuyIn: draft.maxBuyIn,
                rulesets: draft.rulesets,
                spectatorsEnabled: draft.spectatorsEnabled,
                defaultSpectatorDelay: draft.defaultSpectatorDelay,
                minTurnTimer: draft.minTurnTimer,
                maxTurnTimer: draft.maxTurnTimer,
                minMatchMinutes: draft.minMatchMinutes,
                maxMatchMinutes: draft.maxMatchMinutes,
                nigerianPackEnabled: draft.nigerianPackEnabled,
              },
              `${game} settings saved (audited).`,
            )
          }
          className="rounded-full bg-[var(--trc-blue)] px-5 py-2 text-xs font-bold text-[var(--trc-blue-ink)] disabled:opacity-50"
        >
          Save {game} Configuration
        </button>
      </section>

      {/* Player Moderation & Suspensions */}
      <section className="trc-card space-y-3 rounded-2xl p-5">
        <h2 className="text-lg font-black">Player Moderation &amp; Suspensions ({game})</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            className={field}
            placeholder="Member @username or UUID"
            value={targetUser}
            onChange={(e) => setTargetUser(e.target.value)}
          />
          <input
            className={field}
            placeholder="Suspension reason"
            value={suspendReason}
            onChange={(e) => setSuspendReason(e.target.value)}
          />
          <input
            className={field}
            type="number"
            min={0}
            placeholder="Duration hours (0 = indefinite)"
            value={suspendHours}
            onChange={(e) => setSuspendHours(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy || !targetUser.trim()}
            onClick={() => {
              const hrs = Number(suspendHours);
              const untilAt = hrs > 0 ? Date.now() + hrs * 3_600_000 : null;
              void postAdmin(
                { action: "suspend", game, handle: targetUser.trim(), reason: suspendReason.trim() || "Suspended by staff", untilAt },
                `Suspended player from ${game}.`,
              );
            }}
            className={btn}
          >
            Suspend from {game}
          </button>
          <button
            type="button"
            disabled={busy || !targetUser.trim()}
            onClick={() =>
              void postAdmin({ action: "unsuspend", game, handle: targetUser.trim() }, `Lifted ${game} suspension.`)
            }
            className={btn}
          >
            Lift Suspension
          </button>
        </div>
        {data.suspensions.length > 0 ? (
          <ul className="space-y-1.5 text-xs">
            {data.suspensions.map((s) => (
              <li
                key={`${s.game}-${s.userId}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--trc-border)] px-3 py-2"
              >
                <span>
                  <strong>{s.game}</strong> · <span className="font-mono">{s.userId}</span> · {s.reason}
                  {s.untilAt ? ` · until ${new Date(s.untilAt).toLocaleString()}` : " · indefinite"}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void postAdmin({ action: "unsuspend", game: s.game, userId: s.userId }, "Suspension lifted.")}
                  className={btn}
                >
                  Unsuspend
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      {/* Active Rooms & Live Matches */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="trc-card space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-black">Active Rooms ({data.rooms.length})</h2>
          {data.rooms.length === 0 ? (
            <p className="text-xs text-[var(--trc-ink-muted)]">No open or live rooms right now.</p>
          ) : (
            <ul className="max-h-72 space-y-2 overflow-y-auto text-xs">
              {data.rooms.map((r) => (
                <li key={r.id} className="rounded-xl border border-[var(--trc-border)] p-3">
                  <div className="flex items-center justify-between font-semibold">
                    <span>
                      [{r.game}] {r.name} ({r.visibility})
                    </span>
                    <span className="font-mono">{r.entryFee > 0 ? `${r.entryFee} TRC` : "Free"}</span>
                  </div>
                  <p className="mt-1 text-[var(--trc-ink-muted)]">
                    Status: {r.status} · Seated ({r.seated}/{r.maxPlayers}): {r.players.map((p) => p.displayName).join(", ")}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="trc-card space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-black">Live Matches ({data.matches.length})</h2>
          {data.matches.length === 0 ? (
            <p className="text-xs text-[var(--trc-ink-muted)]">No matches currently in progress.</p>
          ) : (
            <ul className="max-h-72 space-y-2 overflow-y-auto text-xs">
              {data.matches.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--trc-border)] p-3">
                  <div>
                    <p className="font-semibold">
                      [{m.game}] {m.roomName}
                    </p>
                    <p className="font-mono text-[11px] text-[var(--trc-ink-muted)]">
                      {m.ruleset} · v{m.version} · {m.stake > 0 ? `${m.stake} TRC` : "Free"}
                    </p>
                  </div>
                  <Link href={`/games/${m.game}/spectate/${encodeURIComponent(m.id)}`} className={btn}>
                    Observe
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Suspicious Activity & Completed Matches */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="trc-card space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-black">Suspicious Activity Flags ({data.suspiciousMatches.length})</h2>
          {data.suspiciousMatches.length === 0 ? (
            <p className="text-xs text-[var(--trc-ink-muted)]">No flagged matches detected.</p>
          ) : (
            <ul className="max-h-64 space-y-2 overflow-y-auto text-xs">
              {data.suspiciousMatches.map((m) => (
                <li key={m.id} className="rounded-xl border border-rose-500/35 bg-rose-950/20 p-3">
                  <p className="font-semibold text-rose-200">
                    [{m.game}] {m.roomName} · Flag: {m.suspiciousFlag}
                  </p>
                  <p className="font-mono text-[11px] text-[var(--trc-ink-muted)]">Match ID: {m.id}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="trc-card space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-black">Recent Completed Matches &amp; Settlements ({data.completedMatches.length})</h2>
          {data.completedMatches.length === 0 ? (
            <p className="text-xs text-[var(--trc-ink-muted)]">No completed matches yet.</p>
          ) : (
            <ul className="max-h-64 space-y-2 overflow-y-auto text-xs">
              {data.completedMatches.map((m) => (
                <li key={m.id} className="rounded-xl border border-[var(--trc-border)] p-3">
                  <div className="flex items-center justify-between font-semibold">
                    <span>[{m.game}] {m.roomName}</span>
                    <span className="font-mono">{m.settlementStatus}</span>
                  </div>
                  <p className="text-[11px] text-[var(--trc-ink-muted)]">
                    Stake {m.stake} TRC · Fee {m.commission} TRC ·{" "}
                    {m.payouts ? `Payouts: ${JSON.stringify(m.payouts)}` : "Free"}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Disputes Queue & Ledger Settlement Refs */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="trc-card space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-black">Disputes &amp; Match Reports ({data.disputes.length})</h2>
          {data.disputes.length === 0 ? (
            <p className="text-xs text-[var(--trc-ink-muted)]">No disputes reported.</p>
          ) : (
            <ul className="max-h-80 space-y-2 overflow-y-auto text-xs">
              {data.disputes.map((d) => (
                <li key={d.id} className="space-y-2 rounded-xl border border-[var(--trc-border)] p-3">
                  <div className="flex justify-between font-mono text-[11px] text-[var(--trc-ink-muted)]">
                    <span>[{d.game}] match {d.matchId.slice(0, 8)}… · user {d.userId.slice(0, 8)}…</span>
                    <span className="font-bold uppercase">{d.status}</span>
                  </div>
                  <p>{d.note}</p>
                  {d.resolutionNote ? <p className="text-[var(--trc-ink-muted)]">Staff note: {d.resolutionNote}</p> : null}
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      className="flex-1 rounded border border-[var(--trc-border)] bg-transparent px-2 py-1 text-xs"
                      placeholder="Staff resolution note"
                      value={resolutionNotes[d.id] ?? ""}
                      onChange={(e) => setResolutionNotes((prev) => ({ ...prev, [d.id]: e.target.value }))}
                    />
                    {(["reviewing", "upheld", "dismissed"] as const).map((status) => (
                      <button
                        key={status}
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void postAdmin(
                            { action: "dispute", disputeId: d.id, status, resolutionNote: resolutionNotes[d.id] ?? "" },
                            `Dispute marked ${status}.`,
                          )
                        }
                        className={btn}
                      >
                        {status}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="trc-card space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-black">Wager Escrow &amp; Commission Settlement Log</h2>
          {data.recentLedger.length === 0 ? (
            <p className="text-xs text-[var(--trc-ink-muted)]">No escrow transactions posted yet.</p>
          ) : (
            <ul className="max-h-80 space-y-1.5 overflow-y-auto text-xs">
              {data.recentLedger.map((ref) => (
                <li key={ref.idempotencyKey} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--trc-border)] px-3 py-2">
                  <div className="min-w-0">
                    <p className="font-semibold capitalize">{ref.kind.replace(/_/g, " ")} ({ref.status})</p>
                    <p className="truncate font-mono text-[10px] text-[var(--trc-ink-muted)]">{ref.idempotencyKey}</p>
                  </div>
                  <span className="shrink-0 font-mono font-bold tabular-nums">{ref.amount.toLocaleString()} TRC</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
