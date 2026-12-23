/** Whitelisting parsers for request bodies/queries. Unknown keys never reach the services. */
import type { CreateRoomInput, RoomFilters } from "./room-service";
import type { CreateTournamentInput } from "./tournament-service";

const s = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
const n = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const b = (v: unknown): boolean | undefined => (typeof v === "boolean" ? v : undefined);

function formula(v: unknown): CreateRoomInput["prizeFormula"] {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const pct = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);
  return {
    presetId: "custom",
    firstPlacePercent: pct(o.firstPlacePercent),
    secondPlaceEnabled: o.secondPlaceEnabled !== false,
    secondPlacePercent: pct(o.secondPlacePercent),
    thirdPlaceEnabled: o.thirdPlaceEnabled === true,
    thirdPlacePercent: pct(o.thirdPlacePercent),
  } as CreateRoomInput["prizeFormula"];
}

export function parseRoomInput(body: Record<string, unknown>): CreateRoomInput {
  return {
    kind: body.kind === "competition" ? "competition" : "casual",
    title: s(body.title) ?? "",
    description: s(body.description),
    visibility: body.visibility === "private" ? "private" : "public",
    rulesetId: s(body.rulesetId),
    customRuleset: body.customRuleset,
    maxPlayers: n(body.maxPlayers),
    minPlayers: n(body.minPlayers),
    stake: n(body.stake),
    termsAccepted: b(body.termsAccepted),
    rentalDurationHours: n(body.rentalDurationHours) === 48 ? 48 : 24,
    rentalTermsAccepted: b(body.rentalTermsAccepted),
    prizePreset: s(body.prizePreset) as CreateRoomInput["prizePreset"],
    prizeFormula: formula(body.prizeFormula),
    spectatorsAllowed: b(body.spectatorsAllowed),
    waitlistAllowed: b(body.waitlistAllowed),
    cardTheme: s(body.cardTheme),
    tableTheme: s(body.tableTheme),
    passcode: s(body.passcode),
    startsAt: n(body.startsAt),
    regOpensAt: n(body.regOpensAt),
    regClosesAt: n(body.regClosesAt),
  };
}

export function parseTournamentInput(body: Record<string, unknown>): CreateTournamentInput {
  return {
    name: s(body.name) ?? "",
    description: s(body.description),
    rulesetId: s(body.rulesetId),
    size: n(body.size),
    minPlayers: n(body.minPlayers),
    stake: n(body.stake),
    prizePreset: s(body.prizePreset) as CreateTournamentInput["prizePreset"],
    prizeFormula: formula(body.prizeFormula),
    startsAt: n(body.startsAt) ?? 0,
    regClosesAt: n(body.regClosesAt),
    visibility: body.visibility === "private" ? "private" : "public",
    spectatorsAllowed: b(body.spectatorsAllowed),
    tableSize: n(body.tableSize),
    qualifiersPerTable: n(body.qualifiersPerTable),
    finalTableSize: n(body.finalTableSize),
    victoryMode: s(body.victoryMode) as CreateTournamentInput["victoryMode"],
  };
}

const SORTS = new Set(["soonest", "newest", "stake_desc", "stake_asc", "seats"]);

export function parseRoomFilters(q: URLSearchParams): RoomFilters {
  const num = (k: string) => {
    const v = q.get(k);
    if (v == null || v === "") return undefined;
    const x = Number(v);
    return Number.isFinite(x) ? x : undefined;
  };
  const paid = q.get("paid");
  const status = q.get("status");
  const kind = q.get("kind");
  const sort = q.get("sort");
  return {
    kind: kind === "casual" || kind === "competition" ? kind : undefined,
    status: status && ["open", "registration_closed", "live", "completed"].includes(status) ? (status as RoomFilters["status"]) : undefined,
    paid: paid === "1" || paid === "true" ? true : paid === "0" || paid === "false" ? false : undefined,
    minStake: num("minStake"),
    maxStake: num("maxStake"),
    rulesetId: q.get("rulesetId") ?? undefined,
    maxPlayers: num("maxPlayers"),
    seatsAvailable: q.get("seatsAvailable") === "1" ? true : undefined,
    startsWithinHours: num("startsWithinHours"),
    q: (q.get("q") ?? "").slice(0, 60) || undefined,
    sort: sort && SORTS.has(sort) ? (sort as RoomFilters["sort"]) : undefined,
    limit: Math.min(100, Math.max(1, num("limit") ?? 50)),
  };
}
