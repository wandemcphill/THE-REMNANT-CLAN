"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import type { RulesetId } from "@/lib/games/ludo/types";
import type { PublicConfig } from "@/lib/ludo/client/api";
import type { QueueStatus } from "@/lib/ludo/matchmaking";
import { Card, ErrorNote, PLAYER_COUNTS, RulesetPicker, Segmented, api, rulesetLabel } from "./shared";

/** Free public matchmaking. Polling the queue status doubles as the ticket keep-alive. */
export function QuickPlayTab({ config }: { config: PublicConfig | null }) {
  const router = useRouter();
  const [ruleset, setRuleset] = useState<RulesetId>("naija");
  const [count, setCount] = useState<number>(2);
  const [status, setStatus] = useState<QueueStatus>({ state: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const routed = useRef(false);

  const apply = useCallback(
    (s: QueueStatus) => {
      setStatus(s);
      if (s.state === "matched" && !routed.current) {
        routed.current = true;
        router.push(`/ludo/${encodeURIComponent(s.matchId)}`);
      }
    },
    [router]
  );

  const poll = useCallback(async () => {
    const r = await api.queueStatus();
    if (r.ok) apply(r.status);
  }, [apply]);

  useEffect(() => {
    void poll();
  }, [poll]);

  useEffect(() => {
    if (status.state !== "queued") return;
    const id = window.setInterval(() => void poll(), 2500);
    return () => window.clearInterval(id);
  }, [status.state, poll]);

  const join = async () => {
    setBusy(true);
    setError(null);
    const r = await api.queueJoin(ruleset, count);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    apply(r.status);
  };
  const cancel = async () => {
    setBusy(true);
    const r = await api.queueCancel();
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setStatus({ state: "idle" });
  };

  return (
    <Card title="Quick Play">
      <p className="text-sm text-[var(--trc-ink-muted)]">Free public matches against other players. No TRC Coin is charged and nothing is wagered.</p>
      <ErrorNote message={error} />
      {status.state === "queued" ? (
        <div className="space-y-3" aria-live="polite">
          <div className="flex items-center gap-3 text-sm">
            <Loader2 className="h-5 w-5 animate-spin text-amber-300" aria-hidden />
            <span>
              Looking for a {rulesetLabel(status.ticket.rulesetId)} table for {status.ticket.playerCount} players... {status.waiting} waiting.
            </span>
          </div>
          <button type="button" className="trc-btn-quiet min-h-10 rounded-xl px-4 text-xs font-bold" onClick={cancel} disabled={busy}>
            Cancel search
          </button>
        </div>
      ) : status.state === "matched" ? (
        <p className="text-sm text-emerald-300">Match found. Opening your table...</p>
      ) : (
        <div className="space-y-4">
          <RulesetPicker value={ruleset} onChange={setRuleset} config={config} />
          <Segmented label="Players" value={count} options={PLAYER_COUNTS.map((n) => ({ id: n as number, label: `${n} players` }))} onChange={setCount} />
          <button type="button" className="trc-gold-btn min-h-11 rounded-xl px-5 text-sm font-bold" onClick={join} disabled={busy}>
            Find a match
          </button>
        </div>
      )}
    </Card>
  );
}
