import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("raffle settle in-app notify (N1)", () => {
  const sql = readFileSync(
    join(
      process.cwd(),
      "supabase/migrations/20261290_trc_raffle_inapp_win_notify.sql"
    ),
    "utf8"
  );

  it("always calls trc_notify before preference-gated channel enqueue", () => {
    expect(sql).toMatch(/perform public\.trc_notify\(/);
    expect(sql).toMatch(/raffle-inapp:/);
    expect(sql).toMatch(/kind.*raffle_result|'raffle_result'/);
  });

  it("keeps non-in_app channels behind competition_raffle opt-in", () => {
    expect(sql).toMatch(/pref\.category = 'competition_raffle'/);
    expect(sql).toMatch(/pref\.opted_in = true/);
    expect(sql).toMatch(/pref\.channel is distinct from 'in_app'/);
  });
});
