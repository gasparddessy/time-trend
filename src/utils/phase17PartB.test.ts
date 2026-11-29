import { describe, expect, it } from "vitest";
import { BUILTIN_TRENDS } from "../data/builtinTrends";
import {
  buildActiveStory,
  buildFactLine,
  buildPlainHook,
  STORY_PRESETS,
} from "../data/stories";
import { buildStoryShareUrl, decodeViewFromUrl } from "./urlState";

describe("Phase 17 Part B: Single merged headline per story & zoom-safe copy", () => {
  it("gives every curated story exactly one canonical headline (merged from hook) and a complete factLine for Sources", () => {
    for (const story of STORY_PRESETS) {
      expect(story.headline.trim().length).toBeGreaterThan(8);
      expect(story.hook).toBe(story.headline);
      expect(story.factLine && story.factLine.trim().length).toBeGreaterThan(10);
      // No headline or factLine ends mid-phrase (bare number, trailing preposition, or ellipsis)
      expect(story.headline).not.toMatch(/\bgrew\s+\d+(\.\d+)?\.$/i);
      expect(story.headline).not.toMatch(/\.\.\.$/);
      expect(story.headline).not.toMatch(/\b(by|from|to|in|of|the|a|an)\.?$/i);
      expect(story.factLine!).not.toMatch(/\bgrew\s+\d+(\.\d+)?\.$/i);
    }
  });

  it("never produces the cut-off 'Global Population grew 4.9.' fact line or generic 'outpaced ... orders of magnitude' headline", () => {
    const weapon = BUILTIN_TRENDS.find((t) => t.id === "weapon_power")!;
    const pop = BUILTIN_TRENDS.find((t) => t.id === "global_population")!;
    const weaponsPreset = STORY_PRESETS.find((s) => s.id === "weapons")!;

    // Zoom to last ~200 years ('modern') on Weapons
    const zoomed = buildActiveStory({
      activeTrends: [weapon, pop],
      pinnedTrendIds: [weapon.id],
      timeWindow: "modern",
      yMode: "multi",
      yRatio: 1,
      p: 0.55,
      matchedStory: weaponsPreset,
      theme: "light",
    });

    expect(zoomed.headline).toBe(zoomed.hook);
    expect(zoomed.headline).not.toMatch(/outpaced .* orders of magnitude/i);
    expect(zoomed.headline).not.toMatch(/grew\s+\d+(\.\d+)?\.$/i);
    expect(zoomed.factLine).toBeTruthy();
    expect(zoomed.factLine!).not.toMatch(/grew\s+\d+(\.\d+)?\.$/i);

    // Explicit 2-trend fact line completes the phrase with "orders of magnitude"
    const twoTrendFact = buildFactLine([weapon, pop], null, "modern");
    expect(twoTrendFact).toContain("orders of magnitude");
    expect(twoTrendFact).not.toMatch(/grew\s+\d+(\.\d+)?\.$/i);

    // Custom 2-trend headline never uses generic "outpaced ... orders of magnitude"
    const customHeadline = buildPlainHook([weapon, pop], null, "full");
    expect(customHeadline).not.toMatch(/outpaced .* orders of magnitude/i);
  });

  it("keeps legacy URLs (?h= and ?hl=) working seamlessly with the single headline field", () => {
    const fromOldHl = decodeViewFromUrl("/", "?t=weapon_power&hl=Custom%20legacy%20headline");
    expect(fromOldHl?.headline).toBe("Custom legacy headline");
    expect(fromOldHl?.hook).toBe("Custom legacy headline");

    const fromH = decodeViewFromUrl("/", "?t=weapon_power&h=Single%20headline");
    expect(fromH?.headline).toBe("Single headline");
    expect(fromH?.hook).toBe("Single headline");

    const weaponsPreset = STORY_PRESETS.find((s) => s.id === "weapons")!;
    const encoded = buildStoryShareUrl(
      {
        ...weaponsPreset,
        id: "custom_test_1",
        presetId: undefined,
        headline: "One clean headline.",
        hook: "One clean headline.",
      },
      { includeCustomText: true }
    );
    expect(encoded).toContain("h=One+clean+headline.");
    expect(encoded).not.toContain("hl=");
  });
});
