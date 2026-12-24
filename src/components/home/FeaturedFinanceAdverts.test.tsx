/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  AjoAdvertPreview,
  RaffleWinsAdvertPreview,
} from "@/components/home/FeaturedFinanceAdverts";

describe("homepage Ajo and raffle adverts", () => {
  it("shows Ajo's preview-only state when live financial execution is disabled", () => {
    render(<AjoAdvertPreview liveFinancialsEnabled={false} />);
    expect(screen.getByTestId("ajo-advert-preview")).toBeInTheDocument();
    expect(screen.getByText("Preview mode")).toBeInTheDocument();
    expect(screen.getByText("Explore room details and safeguards before you join.")).toBeInTheDocument();
  });

  it("promotes raffle draws and winner moments without promising a prize", () => {
    render(<RaffleWinsAdvertPreview />);
    expect(screen.getByTestId("raffle-wins-advert-preview")).toBeInTheDocument();
    expect(screen.getByText("TRC Coin Raffle")).toBeInTheDocument();
    expect(screen.getByText("18+")).toBeInTheDocument();
    expect(screen.getByText("Promotional preview only · entry does not guarantee a prize.")).toBeInTheDocument();
  });
});
