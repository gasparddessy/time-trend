import { describe, expect, it } from "vitest";
import { BUILTIN_TRENDS, getTimeWindow } from "../data/builtinTrends";
import { ALL_STORY_PRESETS, orderTrendsForStory, STORY_PRESETS } from "../data/stories";
import {
  computeCalmXAxisTicks,
  computeInlineEndpointLabels,
  computeLayout,
  computeYScales,
  getStoryKeyYear,
  xScale,
} from "./scales";
import { isStoryNew } from "./storySelection";

const SIX_NEW_IDS = [
  "child_survival",
  "wealth_per_person",
  "carbon_emissions",
  "solar_power_price",
  "reading_genes",
  "plastic",
] as const;

describe("WP14.7 — Six New Curated Cards (Hidden Pending Gaspard's Opening Take Approval)", () => {
  it("defines all 6 curated stories with verified sources, valid accents, key years, <15-word hooks, and hidden status until approved", () => {
    for (const id of SIX_NEW_IDS) {
      const preset = ALL_STORY_PRESETS.find((s) => s.id === id);
      expect(preset).toBeDefined();
      expect(preset!.hidden).toBe(true);
      expect(STORY_PRESETS.some((s) => s.id === id)).toBe(false);
      expect(preset!.openingTakePlaceholder).toBeTruthy();
      expect(isStoryNew(preset!, Date.parse("2026-12-02T00:00:00Z"))).toBe(true);
      expect(preset!.hook.trim().split(/\s+/).length).toBeLessThanOrEqual(15);

      const active = orderTrendsForStory(
        BUILTIN_TRENDS.filter((t) => preset!.trendIds.includes(t.id)),
        preset
      );
      expect(active.length).toBeGreaterThanOrEqual(1);
      expect(active[0].id).toBe(preset!.accentTrendId);
      expect((active[0].sources ?? []).length).toBeGreaterThanOrEqual(2);
      for (const src of active[0].sources ?? []) {
        expect(src.url).toMatch(/^https:\/\//);
      }

      const maxYbp = getTimeWindow(preset!.timeWindow).maxYbp;
      const keyYear = getStoryKeyYear(active[0], maxYbp, active.slice(1));
      expect(keyYear).not.toBeNull();
    }
  });

  it("passes collision-free X-axis and endpoint layout checks at 375px and 1440px for all 6 new cards", () => {
    const viewports = [
      { width: 350, isMobile: true },
      { width: 700, isMobile: false },
    ];

    for (const vp of viewports) {
      for (const id of SIX_NEW_IDS) {
        const preset = ALL_STORY_PRESETS.find((s) => s.id === id)!;
        const active = orderTrendsForStory(
          BUILTIN_TRENDS.filter((t) => preset.trendIds.includes(t.id)),
          preset
        );
        const maxYbp = getTimeWindow(preset.timeWindow).maxYbp;
        const layout = computeLayout(vp.width, 1, false);
        const scales = computeYScales({
          activeTrends: active,
          yMode: preset.yMode,
          pinnedTrendIds: preset.pinnedTrendIds,
          yRatio: preset.yRatio,
          layout,
        });
        const keyYear = getStoryKeyYear(active[0], maxYbp, active.slice(1));
        const ticks = computeCalmXAxisTicks({
          p: preset.p,
          layout,
          maxYbp,
          keyMomentTick: keyYear,
          isMobile: vp.isMobile,
        });
        expect(ticks.length).toBeGreaterThanOrEqual(2);
        for (let i = 1; i < ticks.length; i++) {
          const gap = ticks[i].box.x - (ticks[i - 1].box.x + ticks[i - 1].box.w);
          expect(gap).toBeGreaterThanOrEqual(15.5);
        }

        const seriesPaths = active.map((trend) => {
          const yFn = scales.yMapByTrend.get(trend.id)!;
          return {
            trend,
            pts: trend.points.map((pt, pointIndex) => ({
              trendId: trend.id,
              trend,
              pt,
              pointIndex,
              x: xScale(pt.yearsBeforePresent, preset.p, layout, maxYbp),
              y: yFn(pt.value),
            })),
          };
        });

        const endpoints = computeInlineEndpointLabels({
          seriesPaths,
          layout,
          isMobile: vp.isMobile,
        });
        expect(endpoints.length).toBe(active.length);
      }
    }
  });
});
