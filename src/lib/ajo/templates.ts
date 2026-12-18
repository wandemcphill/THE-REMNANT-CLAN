import { ContributionFrequency, type RoomTemplate } from "./types";

export const AJO_ROOM_TEMPLATES: readonly RoomTemplate[] = [
  {
    id: "tpl_weekly_savers",
    name: "Weekly Savers Circle",
    frequency: ContributionFrequency.WEEKLY,
    defaultParticipants: 5,
    defaultContributionCoins: 5000,
    description: "Fast-turn weekly Ajo cycle ideal for market traders and regular earners.",
  },
  {
    id: "tpl_biweekly_builders",
    name: "Bi-Weekly Capital Builders",
    frequency: ContributionFrequency.BIWEEKLY,
    defaultParticipants: 6,
    defaultContributionCoins: 10000,
    description: "Balanced 14-day cadence with steady pool growth and structured swaps.",
  },
  {
    id: "tpl_monthly_salary",
    name: "Monthly Salary Syndicate",
    frequency: ContributionFrequency.MONTHLY,
    defaultParticipants: 8,
    defaultContributionCoins: 25000,
    description: "Monthly payday-aligned syndicate with verified TRC members.",
  },
  {
    id: "tpl_starter_newbies",
    name: "Starter Newbies Room",
    frequency: ContributionFrequency.WEEKLY,
    defaultParticipants: 4,
    defaultContributionCoins: 2500,
    description: "Open-entry room requiring 0 prior cycles to earn your first Green Ajo Star.",
  },
];

export const SAFE_VALUATION_NOTICE =
  "Balances and pools operate strictly in TRC Coin (TRC's internal Ordinary wallet ledger units). To acquire TRC Coin, use TRC's verified P2P Trader Marketplace.";
