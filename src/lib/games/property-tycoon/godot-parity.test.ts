import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { TYCOON_INTENT_TYPES } from "./types";

const root = resolve(__dirname, "..", "..", "..", "..");
const godot = join(root, "clients", "lagos-property-tycoon");

const CATALOGUES: Record<string, string> = {
  "agbero_event_config.json": "events",
  "board_config.json": "board",
  "checkpoint_config.json": "traffic",
  "demo_seed.json": "demo",
  "district_catalogue.json": "board",
  "event_catalogue.json": "events",
  "prison_config.json": "prisons",
  "prison_transport_config.json": "prisons",
  "property_catalogue.json": "properties",
  "property_development.json": "properties",
  "room_rules.json": "tournaments",
  "sample_players.json": "demo",
  "seasonal_event_schedule.json": "events",
  "tournament_config.json": "tournaments",
  "traffic_event_config.json": "traffic",
  "utility_catalogue.json": "properties",
};

describe("Godot client <-> server contract parity", () => {
  it("keeps the Godot catalogues identical to the engine catalogues", () => {
    for (const [file, sub] of Object.entries(CATALOGUES)) {
      const server = JSON.parse(readFileSync(join(__dirname, "data", file), "utf8"));
      const client = JSON.parse(readFileSync(join(godot, "data", sub, file), "utf8"));
      expect(client, file).toEqual(server);
    }
  });

  it("mirrors every server intent type in the Godot bridge allow-list (and nothing else)", () => {
    const src = readFileSync(join(godot, "scripts", "core", "bridge_protocol.gd"), "utf8");
    const block = /const INTENT_TYPES[^=]*=\s*\[([\s\S]*?)\]/.exec(src)?.[1] ?? "";
    const godotTypes = [...block.matchAll(/"([A-Z_]+)"/g)].map((m) => m[1]).sort();
    expect(godotTypes).toEqual([...TYCOON_INTENT_TYPES].sort());
  });

  it("uses the same snapshot schema string on both sides", () => {
    const gd = readFileSync(join(godot, "scripts", "core", "snapshot_model.gd"), "utf8");
    expect(gd).toContain('"trc.property-tycoon.snapshot/1"');
  });

  it("never posts to a wildcard origin and never sends an actor id from the Godot bridge", () => {
    const bridge = readFileSync(join(godot, "scripts", "bridge", "trc_web_bridge.gd"), "utf8");
    const protocol = readFileSync(join(godot, "scripts", "core", "bridge_protocol.gd"), "utf8");
    expect(bridge).not.toMatch(/postMessage\([^)]*'\*'/);
    expect(bridge).not.toMatch(/postMessage\([^)]*"\*"/);
    expect(bridge).not.toMatch(/emit_game_action_request/);
    // identity keys exist only inside the strip list
    expect(protocol).toContain("FORBIDDEN_PAYLOAD_KEYS");
    const sendsActor = /"actorId"\s*:/.test(bridge) || /"actorId"\s*:/.test(protocol.replace(/const FORBIDDEN_PAYLOAD_KEYS[\s\S]*?\]/, ""));
    expect(sendsActor).toBe(false);
  });

  it("ships a Godot test runner and a script for every gameplay area", () => {
    expect(existsSync(join(godot, "tests", "run_tests.gd"))).toBe(true);
    const scripts = readdirSync(join(godot, "scripts"));
    for (const dir of ["city_board", "property_display", "prison_system", "transport_system", "checkpoint_system", "traffic_system", "event_presentation", "bridge", "presentation"]) {
      expect(scripts, dir).toContain(dir);
    }
  });
});
