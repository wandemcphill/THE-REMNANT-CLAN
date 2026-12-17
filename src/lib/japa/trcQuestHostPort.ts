/**
 * TRC quest host port: asks the server to grant a quest reward from the quest catalogue.
 * The reward amount is never sent from the browser.
 */

import type { JapaQuestHostPort, QuestClaimRequest, QuestClaimResult } from '@/lib/japa/quests';

const NOTHING_APPLIED = { favor: 0, standing: 0, civic: 0 } as const;

export class TrcQuestHostPort implements JapaQuestHostPort {
  readonly authorityMode = 'trc_authoritative' as const;

  async claimQuestReward(req: QuestClaimRequest): Promise<QuestClaimResult> {
    try {
      const res = await fetch('/api/japa/quests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(req),
      });
      const json = (await res.json().catch(() => ({}))) as { result?: QuestClaimResult; error?: string };
      if (res.ok && json.result) return json.result;
      return {
        ok: false,
        alreadyClaimed: false,
        message: json.error ?? 'JAPA could not reach the server.',
        applied: { ...NOTHING_APPLIED },
      };
    } catch {
      return {
        ok: false,
        alreadyClaimed: false,
        message: 'JAPA could not reach the server.',
        applied: { ...NOTHING_APPLIED },
      };
    }
  }
}
