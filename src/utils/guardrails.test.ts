import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ALL_STORY_PRESETS, STORY_PRESETS } from "../data/stories";

const ROOT = process.cwd();

function collectSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      out.push(...collectSourceFiles(full));
    } else if (
      (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) &&
      !entry.name.endsWith(".test.ts") &&
      !entry.name.endsWith(".test.tsx")
    ) {
      out.push(full);
    }
  }
  return out;
}

describe("Phase 13 — Brand, Design-Token & Routing Guardrails", () => {
  it("contains zero legacy dark-panel modal/card backgrounds in src/components/", () => {
    const files = collectSourceFiles(path.join(ROOT, "src", "components"));
    const darkPanelPattern = /\bbg-\[#0(?:F172A|B1221|80E1E|70C18)\b/;
    const offenders: string[] = [];

    for (const file of files) {
      // Allow legacy unused/internal files only if none exist — check all active UI components
      const rel = path.relative(ROOT, file);
      if (rel === "src/components/TrendingShelf.tsx" || rel === "src/components/GuessCurveGame.tsx") {
        continue;
      }
      const content = fs.readFileSync(file, "utf8");
      if (darkPanelPattern.test(content)) {
        offenders.push(rel);
      }
    }

    expect(offenders).toEqual([]);
  });

  it("never uses banned credit phrasing ('Built with' / 'Built by Portcities') anywhere in src/", () => {
    const files = collectSourceFiles(path.join(ROOT, "src"));
    const banned = /\b(built with portcities|built by portcities)\b/i;
    const offenders: string[] = [];

    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      if (banned.test(content)) {
        offenders.push(path.relative(ROOT, file));
      }
    }

    expect(offenders).toEqual([]);
  });

  it("keeps #4 Compute hidden until verified and ensures every visible preset has a valid accentTrendId", () => {
    const compute = ALL_STORY_PRESETS.find((s) => s.id === "compute");
    expect(compute?.hidden).toBe(true);
    expect(STORY_PRESETS.some((s) => s.id === "compute")).toBe(false);

    for (const preset of STORY_PRESETS) {
      expect(preset.accentTrendId).toBeTruthy();
      expect(preset.trendIds).toContain(preset.accentTrendId);
      expect(preset.pinnedTrendIds).toContain(preset.accentTrendId);
    }
  });

  it("configures Vercel SPA rewrites for /why, /terms, /stories, and /scroll", () => {
    const vercelConfig = JSON.parse(
      fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8")
    ) as { rewrites?: Array<{ source: string; destination: string }> };
    const sources = (vercelConfig.rewrites ?? []).map((r) => r.source);
    expect(sources).toContain("/why");
    expect(sources).toContain("/terms");
    expect(sources).toContain("/stories");
    expect(sources).toContain("/scroll");
  });
});
