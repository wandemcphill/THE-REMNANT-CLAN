import { describe, expect, it } from "vitest";
import {
  PRODUCT_ROUTES,
  giveawayEmptyStateDescription,
  giveawayEnterCta,
  giveawayRegistrationReason,
  giveawayTypeLabel,
  giveawaysHeaderDisclaimer,
  loyaltyTicketCounterLabel,
  loyaltyTicketCostPlaceholder,
  loyaltyTicketLabel,
  productSurfaceSeparation,
  raffleBoardDisclaimer,
} from "./product-separation";

describe("giveaway / raffle / wheel product separation", () => {
  it("keeps distinct routes for the three products", () => {
    const surfaces = productSurfaceSeparation();
    expect(surfaces.giveaways.route).toBe("/giveaways");
    expect(surfaces.raffle.route).toBe("/raffle");
    expect(surfaces.liveWheel.route).toBe("/live/stage");
    expect(new Set(Object.values(PRODUCT_ROUTES)).size).toBe(3);
  });

  it("never routes giveaway winners through the paid raffle settle path", () => {
    const surfaces = productSurfaceSeparation();
    expect(surfaces.giveaways.winnerAuthority).toMatch(/draw_giveaway_winners/);
    expect(surfaces.giveaways.winnerAuthority).not.toMatch(/trc_raffle/);
    expect(surfaces.raffle.winnerAuthority).toMatch(/trc_raffle_settle_draw/);
    expect(surfaces.liveWheel.winnerAuthority).toMatch(/Math\.random/);
    expect(surfaces.liveWheel.winnerAuthority).toMatch(/never/i);
  });

  it("labels loyalty tickets separately from paid TRC Coin raffle tickets", () => {
    expect(loyaltyTicketLabel(1)).toBe("loyalty ticket");
    expect(loyaltyTicketLabel(2)).toBe("loyalty tickets");
    expect(loyaltyTicketCounterLabel().toLowerCase()).not.toMatch(/\braffle\b/);
    expect(loyaltyTicketCostPlaceholder().toLowerCase()).not.toMatch(/^raffle ticket/);
  });

  it("maps legacy giveaway_type=raffle without pointing at /raffle", () => {
    expect(giveawayTypeLabel("raffle")).toBe("Loyalty-ticket draw");
    expect(giveawayTypeLabel("raffle").toLowerCase()).not.toMatch(/trc coin/);
    expect(giveawayTypeLabel("recharge_card")).toBe("Recharge card");
    expect(giveawayTypeLabel("lucky_draw")).toBe("Lucky draw");
  });

  it("uses giveaway CTAs instead of Enter Raffle for ticket-cost entries", () => {
    expect(giveawayEnterCta(0)).toBe("Enter giveaway free");
    expect(giveawayEnterCta(1)).toBe("Enter with 1 loyalty ticket");
    expect(giveawayEnterCta(3)).toBe("Enter with 3 loyalty tickets");
    expect(giveawayEnterCta(2).toLowerCase()).not.toMatch(/\braffle\b/);
  });

  it("keeps empty-state and header copy from advertising weekend raffles on /giveaways", () => {
    expect(giveawayEmptyStateDescription().toLowerCase()).not.toMatch(/weekend raffle/);
    expect(giveawayEmptyStateDescription()).toMatch(/\/raffle/);
    expect(giveawayRegistrationReason().toLowerCase()).not.toMatch(/\braffles\b/);
    expect(giveawaysHeaderDisclaimer().toLowerCase()).toMatch(/entertainment only/);
    expect(giveawaysHeaderDisclaimer().toLowerCase()).toMatch(/paid trc coin raffles/);
    expect(raffleBoardDisclaimer()).toMatch(/\/giveaways/);
  });
});
