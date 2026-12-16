import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * STATIC contract between the SQL migration and the Supabase stores. This is NOT a database test (no
 * Postgres was available): it only catches column/enum drift between 20261316_trc_property_tycoon.sql
 * and the code that reads/writes it. Applying the migration to a real database is still unverified.
 */
const root = process.cwd();
const sql = readFileSync(path.join(root, "supabase/migrations/20261316_trc_property_tycoon.sql"), "utf8");
const roomStore = readFileSync(path.join(root, "src/lib/property-tycoon/supabase-room-store.ts"), "utf8");
const tourneyStore = readFileSync(path.join(root, "src/lib/property-tycoon/supabase-tournament-store.ts"), "utf8");
const engineTypes = readFileSync(path.join(root, "src/lib/games/property-tycoon/types.ts"), "utf8");
const roomTypes = readFileSync(path.join(root, "src/lib/property-tycoon/types.ts"), "utf8");

function columnsOf(table: string): Set<string> {
  const m = sql.match(new RegExp(`create table if not exists public\\.${table} \\(([\\s\\S]*?)\\n\\);`));
  expect(m, `table ${table} in migration`).toBeTruthy();
  const cols = new Set<string>();
  for (const line of (m as RegExpMatchArray)[1].split("\n")) {
    const c = line.match(/^ {2}([a-z_]+)\s+(uuid|text|integer|smallint|boolean|timestamptz|numeric|jsonb)/);
    if (c) cols.add(c[1]);
  }
  return cols;
}

function between(source: string, startMarker: string, endMarker: string): string {
  const s = source.indexOf(startMarker);
  expect(s, startMarker).toBeGreaterThanOrEqual(0);
  const e = source.indexOf(endMarker, s);
  return source.slice(s, e < 0 ? undefined : e);
}

function unionValues(typeName: string, src: string): string[] {
  const m = src.match(new RegExp(`export type ${typeName} =\\s*([^;]+);`));
  expect(m, typeName).toBeTruthy();
  return [...(m as RegExpMatchArray)[1].matchAll(/"([A-Za-z_]+)"/g)].map((x) => x[1]).sort();
}

function checkValues(column: string): string[] {
  const m = sql.match(new RegExp(`${column} text not null[^,]*?check \\(${column} in \\(([^)]*)\\)\\)`, "s"));
  expect(m, `${column} check constraint`).toBeTruthy();
  return [...(m as RegExpMatchArray)[1].matchAll(/'([A-Za-z_]+)'/g)].map((x) => x[1]).sort();
}

describe("migration <-> store column contract", () => {
  const rooms = columnsOf("trc_property_rooms");
  const seats = columnsOf("trc_property_room_seats");
  const tables = columnsOf("trc_property_tournament_tables");
  const meta = columnsOf("trc_property_tournament_meta");

  it("every room column the store reads or writes exists", () => {
    const roomCode = between(roomStore, "function roomFromRow", "function seatFromRow");
    const used = new Set<string>([
      ...[...roomCode.matchAll(/\br\.([a-z_]+)/g)].map((x) => x[1]),
      ...[...roomCode.matchAll(/\["[A-Za-z]+", "([a-z_]+)"\]/g)].map((x) => x[1]),
      ...[...roomCode.matchAll(/row\.([a-z_]+) =/g)].map((x) => x[1]),
    ]);
    expect(used.size).toBeGreaterThan(15);
    const missing = [...used].filter((c) => !rooms.has(c));
    expect(missing).toEqual([]);
  });

  it("every seat column the store reads or writes exists", () => {
    const seatCode = between(roomStore, "function seatFromRow", "function check(");
    const used = new Set<string>([
      ...[...seatCode.matchAll(/\br\.([a-z_]+)/g)].map((x) => x[1]),
      ...[...seatCode.matchAll(/\["[A-Za-z]+", "([a-z_]+)"\]/g)].map((x) => x[1]),
      ...[...seatCode.matchAll(/row\.([a-z_]+) =/g)].map((x) => x[1]),
    ]);
    expect(used.size).toBeGreaterThan(10);
    const missing = [...used].filter((c) => !seats.has(c));
    expect(missing).toEqual([]);
  });

  it("tournament table + meta columns used by the store exist", () => {
    const tableCode = between(tourneyStore, "function tableFromRow", "export const supabaseTournamentStore");
    const tableCols = [...tableCode.matchAll(/\br\.([a-z_]+)/g)].map((x) => x[1]);
    expect(tableCols.filter((c) => !tables.has(c))).toEqual([]);
    for (const c of ["max_entrants", "current_round", "final_ranking"]) {
      expect(meta.has(c), c).toBe(true);
      expect(tourneyStore).toContain(c);
    }
    const insert = between(tourneyStore, '.from("trc_property_tournament_tables")\n        .insert({', ".select");
    const written = [...insert.matchAll(/^\s+([a-z_]+):/gm)].map((x) => x[1]);
    expect(written.filter((c) => !tables.has(c))).toEqual([]);
  });
});

describe("migration <-> TypeScript enum contract", () => {
  it("objective / mode / prize structure / visibility / room status match", () => {
    expect(checkValues("objective")).toEqual(unionValues("CompletionObjective", engineTypes));
    expect(checkValues("mode")).toEqual(unionValues("EconomyMode", engineTypes));
    expect(checkValues("prize_structure")).toEqual(unionValues("PrizeStructure", engineTypes));
    expect(checkValues("visibility")).toEqual(unionValues("RoomVisibility", roomTypes));
    expect(checkValues("status").length).toBeGreaterThan(0);
  });

  it("the arena and tournament game_type checks include property_tycoon", () => {
    expect(sql.match(/'property_tycoon'/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });
});

describe("migration safety properties", () => {
  it("stores only a hash of the seat token and never the token", () => {
    expect(sql).toContain("session_token_hash");
    expect(sql).not.toMatch(/seat_token\s+text/i);
  });
  it("enables RLS on every new table", () => {
    for (const t of ["trc_property_rooms", "trc_property_room_seats", "trc_property_tournament_tables", "trc_property_tournament_meta", "trc_property_ledger_refs"]) {
      expect(sql).toContain(`alter table public.${t} enable row level security`);
    }
  });
  it("forces Friendly rooms to carry no stake at the database level", () => {
    expect(sql).toMatch(/mode = 'FRIENDLY' and entry_trc = 0/);
  });
});
