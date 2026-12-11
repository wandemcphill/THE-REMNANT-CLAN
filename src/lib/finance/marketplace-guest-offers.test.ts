import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Regression guard for FUND-02: guest browse must not evaluate private.is_platform_owner
 * (or is_staff) inside an anon-targeted policy USING clause.
 */
describe("guest marketplace offer RLS", () => {
  it("splits anon active-only policy from authenticated owner-aware policy", () => {
    const sql = readFileSync(
      join(
        process.cwd(),
        "supabase/migrations/20261289_trc_guest_offers_anon_policy_split.sql"
      ),
      "utf8"
    );
    expect(sql).toMatch(/create policy trc_offers_select_anon[\s\S]*to anon/i);
    expect(sql).toMatch(
      /create policy trc_offers_select_authenticated[\s\S]*to authenticated/i
    );
    const anonBlock = sql.match(
      /create policy trc_offers_select_anon[\s\S]*?(?=create policy|$)/i
    )?.[0];
    expect(anonBlock).toBeTruthy();
    expect(anonBlock).toMatch(/status\s*=\s*'active'/i);
    expect(anonBlock).not.toMatch(/is_platform_owner|is_staff|is_admin/i);
  });
});
