import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildSharedAssetDependencyMap,
  TRC_CHARACTER_ROLE_MANIFESTS,
  TRC_GAME_ASSET_REGISTER,
  TRC_GAME_INVENTORY,
} from "./gameAssetRegistry";

describe("Canonical TRC Game Asset & Character Registry", () => {
  it("contains unique game IDs and distinguishes procedural games from external 3D asset consumers", () => {
    const ids = TRC_GAME_INVENTORY.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);

    const proceduralIds = ["trc-ludo-3d", "drop-zone", "scrabble", "checkers"];
    for (const id of proceduralIds) {
      const entry = TRC_GAME_INVENTORY.find((g) => g.id === id);
      expect(entry, id).toBeDefined();
      expect(entry!.classification).toBe("intentionally_procedural");
      expect(entry!.requiresExternal3DModels).toBe(false);
    }

    const external3dIds = ["trc-danfo", "japa", "trc-penalty-clash", "lagos-property-tycoon", "trc-whot-arena"];
    for (const id of external3dIds) {
      const entry = TRC_GAME_INVENTORY.find((g) => g.id === id);
      expect(entry, id).toBeDefined();
      expect(entry!.requiresExternal3DModels).toBe(true);
    }

    const japa = TRC_GAME_INVENTORY.find((g) => g.id === "japa");
    expect(japa?.requiresAdult18Plus).toBe(true);
    expect(japa?.publicPreviewSupported).toBe(true);
  });

  it("assigns distinct vehicle GLB paths to Korope, Danfo, and Keke without cross-substitution", () => {
    const byId = new Map(TRC_GAME_ASSET_REGISTER.map((a) => [a.id, a]));
    expect(byId.get("veh_korope_bus")?.repoPath).toBe("public/assets/vehicles/korope-bus.glb");
    expect(byId.get("veh_korope_bus")?.runtimeUrl).toBe("/assets/vehicles/korope-bus.glb");
    expect(byId.get("veh_lagos_danfo_bus")?.repoPath).toBe("public/assets/vehicles/lagos-danfo-bus.glb");
    expect(byId.get("veh_lagos_danfo_bus")?.runtimeUrl).toBe("/assets/vehicles/lagos-danfo-bus.glb");
    expect(byId.get("veh_keke_napep")?.repoPath).toBe("public/assets/vehicles/keke-napep.glb");
    expect(byId.get("veh_keke_napep")?.runtimeUrl).toBe("/assets/vehicles/keke-napep.glb");
  });

  it("requires tracked runtime assets while declaring optional spectator poses and missing Property Tycoon packs as pending", () => {
    const seen = new Set<string>();
    const repoRoot = process.cwd();

    for (const asset of TRC_GAME_ASSET_REGISTER) {
      expect(seen.has(asset.id), `Duplicate asset ID: ${asset.id}`).toBe(false);
      seen.add(asset.id);

      const fullPath = path.join(repoRoot, asset.repoPath);
      if (asset.auditStatus === "PENDING_DOWNLOAD") {
        expect(fs.existsSync(fullPath), `Pending asset unexpectedly exists: ${asset.repoPath}`).toBe(false);
        if (asset.licenseStatus === "PENDING_DOWNLOAD") {
          expect(asset.games).toContain("lagos-property-tycoon");
        } else {
          expect(asset.licenseStatus).toBe("LICENSE_VERIFIED");
          expect(asset.games).toContain("trc-boxing");
          expect(asset.required).toBe(false);
        }
      } else {
        expect(fs.existsSync(fullPath), `Missing tracked asset file: ${asset.repoPath}`).toBe(true);
        expect(asset.licenseStatus).not.toBe("PENDING_DOWNLOAD");
      }
    }

    const pending = TRC_GAME_ASSET_REGISTER.filter((a) => a.auditStatus === "PENDING_DOWNLOAD");
    expect(pending.filter((a) => a.licenseStatus === "PENDING_DOWNLOAD")).toHaveLength(13);
    expect(pending.filter((a) => a.licenseStatus === "LICENSE_VERIFIED")).toHaveLength(6);
    expect(pending).toHaveLength(19);
  });

  it("records character role manifests and shared asset dependencies across TRC games", () => {
    expect(TRC_CHARACTER_ROLE_MANIFESTS.length).toBeGreaterThanOrEqual(5);
    const shared = buildSharedAssetDependencyMap();

    expect(shared.veh_korope_bus).toEqual(expect.arrayContaining(["trc-danfo", "japa"]));
    expect(shared.veh_lagos_danfo_bus).toEqual(expect.arrayContaining(["trc-danfo", "japa"]));
    expect(shared.mixamo_base_character).toEqual(expect.arrayContaining(["trc-danfo", "trc-penalty-clash"]));
    expect(shared.char_yoruba_male_adewale).toEqual(expect.arrayContaining(["trc-danfo", "japa", "trc-whot-arena"]));
  });
});
