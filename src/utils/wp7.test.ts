import { describe, expect, it } from "vitest";
import { BUILTIN_TRENDS, TIME_WINDOWS } from "../data/builtinTrends";
import { orderTrendsForStory, STORY_PRESETS } from "../data/stories";
import {
  computeLayout,
  computeXAxisTicks,
  getStoryKeyYear,
} from "./scales";
import { findKeyMomentTick } from "./storyCardRenderer";

describe("WP7 — Unified Key Year Across App & Share Images", () => {
  it("produces the exact same key year in live app (getStoryKeyYear) and share card (findKeyMomentTick) for every preset", () => {
    for (const preset of STORY_PRESETS) {
      const ordered = orderTrendsForStory(
        BUILTIN_TRENDS.filter((t) => preset.trendIds.includes(t.id)),
        preset
      );
      const win = TIME_WINDOWS.find((w) => w.id === preset.timeWindow) ?? TIME_WINDOWS[0];
      const liveKey = getStoryKeyYear(ordered[0], win.maxYbp, ordered.slice(1));
      const cardKey = findKeyMomentTick(ordered, win.maxYbp);

      expect(cardKey?.label ?? null).toBe(liveKey?.label ?? null);
      expect(cardKey?.ybp ?? null).toBe(liveKey?.ybp ?? null);
    }
  });

  it("removes hardcoded 1945/1961 highlights when a story has a different key year", () => {
    const layout = computeLayout(900, 1);

    // Without highlightYear, NO tick should be hardcoded-highlighted
    const plainTicks = computeXAxisTicks(0.45, layout, false, 2_000_000, null);
    expect(plainTicks.filter((t) => t.isHighlight)).toHaveLength(0);

    // With highlightYear = "1945", only 1945 (or merged range containing 1945) is highlighted
    const wTicks = computeXAxisTicks(0.45, layout, false, 2_000_000, "1945");
    const highlighted = wTicks.filter((t) => t.isHighlight);
    expect(highlighted.length).toBe(1);
    expect(highlighted[0].label).toContain("1945");

    // Light story (artificial_light) should NOT highlight 1945 or 1961
    const lightPreset = STORY_PRESETS.find((s) => s.id === "energy")!;
    const lightOrdered = orderTrendsForStory(
      BUILTIN_TRENDS.filter((t) => lightPreset.trendIds.includes(t.id)),
      lightPreset
    );
    const lightKey = getStoryKeyYear(lightOrdered[0], 2_000_000, lightOrdered.slice(1));
    expect(lightKey).not.toBeNull();
    expect(lightKey!.label).not.toBe("1945");
    expect(lightKey!.label).not.toBe("1961");
  });
});
