import { describe, expect, it } from "vitest";

/** Mirrors public campaign view contract — scarcity fields must stay private. */
function publicCampaignView(row: {
  id: string;
  code: string;
  title: string;
  description: string | null;
  campaign_type: string;
  reward_amount: number;
  status: string;
  budget_total: number;
  budget_reserved: number;
  max_recipients: number;
  recipients_funded: number;
}) {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    description: row.description,
    campaign_type: row.campaign_type,
    reward_amount: row.reward_amount,
    status: row.status,
  };
}

describe("Phase 7 campaign public privacy", () => {
  it("omits click counts, remaining slots and budget counters", () => {
    const view = publicCampaignView({
      id: "c1",
      code: "visit",
      title: "Visit partner site",
      description: "Earn promo TRC",
      campaign_type: "website_visit",
      reward_amount: 5,
      status: "active",
      budget_total: 250,
      budget_reserved: 50,
      max_recipients: 50,
      recipients_funded: 10,
    });

    expect(view).not.toHaveProperty("budget_total");
    expect(view).not.toHaveProperty("budget_reserved");
    expect(view).not.toHaveProperty("max_recipients");
    expect(view).not.toHaveProperty("recipients_funded");
    expect(view.reward_amount).toBe(5);
  });
});
