import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import {
  FORBIDDEN_PRODUCT_TERM_PATTERNS,
  findForbiddenProductTerms,
  PRODUCT_TERMS,
} from "./product-terminology";

const REPO_ROOT = join(__dirname, "../..");

const UI_SCAN_ROOTS = [
  join(REPO_ROOT, "src/app"),
  join(REPO_ROOT, "src/components"),
  join(REPO_ROOT, "src/lib/seo.ts"),
  join(REPO_ROOT, "src/app/manifest.ts"),
];

const SCAN_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".json"]);

function walkFiles(entry: string, out: string[] = []): string[] {
  const st = statSync(entry);
  if (st.isFile()) {
    out.push(entry);
    return out;
  }
  if (!st.isDirectory()) return out;
  for (const name of readdirSync(entry)) {
    if (name === "node_modules" || name === ".next") continue;
    walkFiles(join(entry, name), out);
  }
  return out;
}

function collectUiSources(): string[] {
  const files: string[] = [];
  for (const root of UI_SCAN_ROOTS) {
    try {
      walkFiles(root, files);
    } catch {
      // optional path missing
    }
  }
  return files.filter((file) => {
    const lower = file.toLowerCase();
    if (lower.endsWith(".test.ts") || lower.endsWith(".test.tsx")) return false;
    const ext = lower.slice(lower.lastIndexOf("."));
    return SCAN_EXTENSIONS.has(ext);
  });
}

describe("product terminology", () => {
  it("documents preferred affiliates / box games labels", () => {
    expect(PRODUCT_TERMS.affiliates).toBe("affiliates");
    expect(PRODUCT_TERMS.boxGames).toBe("box games");
    expect(FORBIDDEN_PRODUCT_TERM_PATTERNS.map((r) => r.id)).toEqual([
      "athletes",
      "buzz-games",
    ]);
  });

  it("flags athlete and buzz-game leftovers without matching buzzer UX", () => {
    expect(findForbiddenProductTerms('Join our Athletes hub today.')).toEqual([
      expect.objectContaining({ id: "athletes", match: "Athletes", prefer: "affiliates" }),
    ]);
    expect(findForbiddenProductTerms("Tonight: Buzz Games live.")).toEqual([
      expect.objectContaining({ id: "buzz-games", match: "Buzz Games", prefer: "box games" }),
    ]);
    expect(findForbiddenProductTerms("buzz_game night")).toEqual([
      expect.objectContaining({ id: "buzz-games" }),
    ]);
    expect(findForbiddenProductTerms('phase: "buzz_open"; label: "Buzz To Steal"')).toEqual([]);
    expect(findForbiddenProductTerms("buzzer.pressed / Buzzed In")).toEqual([]);
  });

  it("keeps member/admin UI and SEO copy free of athletes and buzz games", () => {
    const offenders: string[] = [];

    for (const file of collectUiSources()) {
      const source = readFileSync(file, "utf8");
      const hits = findForbiddenProductTerms(source);
      for (const hit of hits) {
        offenders.push(
          `${relative(REPO_ROOT, file)}:${hit.line}:${hit.column} "${hit.match}" → prefer ${hit.prefer}`,
        );
      }
    }

    expect(offenders, offenders.join("\n")).toEqual([]);
  });
});
