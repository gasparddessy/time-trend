import { describe, expect, it } from "vitest";
import { BUILTIN_TRENDS, getTimeWindow } from "../data/builtinTrends";
import { ALL_STORY_PRESETS, orderTrendsForStory } from "../data/stories";
import type { RenderedPoint } from "../types/trend";
import {
  computeCalmXAxisTicks,
  computeInlineEndpointLabels,
  computeLayout,
  computeYScales,
  placeKeyAnnotation,
  resolveSmartScaleProfile,
  resolveStoryKeyMoment,
  selectCanonicalKeyPoint,
  xScaleSmart,
} from "./scales";

function rectsOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number }
): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

describe("Phase 17 Part E: One canonical key moment (axis year === annotation year, <=24px leader, zero overlap at 375 & 1440px)", () => {
  it("gives every curated story an explicit hand-set keyMoment (fixing Information 1455 & Light 1900)", () => {
    for (const preset of ALL_STORY_PRESETS) {
      expect(preset.keyMoment, `${preset.id} missing keyMoment`).toBeDefined();
      expect(preset.keyMoment!.label.length).toBeGreaterThan(0);
      expect(preset.keyMoment!.milestone.length).toBeGreaterThan(0);
    }
    const info = ALL_STORY_PRESETS.find((s) => s.id === "information")!;
    const light = ALL_STORY_PRESETS.find((s) => s.id === "energy")!;
    expect(info.keyMoment!.label).toBe("1455");
    expect(light.keyMoment!.label).toBe("1900");
  });

  for (const viewportWidth of [375, 1440] as const) {
    it(`places canonical key moment cleanly on all ${ALL_STORY_PRESETS.length} stories at ${viewportWidth}px`, () => {
      const isMobile = viewportWidth < 768;
      // Approximate rendered SVG plot width on 375px phone vs 1440px desktop (~60% column)
      const svgWidth = isMobile ? 343 : 820;

      for (const preset of ALL_STORY_PRESETS) {
        const activeTrends = orderTrendsForStory(
          BUILTIN_TRENDS.filter((t) => preset.trendIds.includes(t.id)),
          preset
        );
        const maxYbp = getTimeWindow(preset.timeWindow).maxYbp;
        const scaleProfile = resolveSmartScaleProfile({
          activeTrends,
          maxYbp,
          yMode: preset.yMode,
        });
        const layout = computeLayout(svgWidth, 1);
        const scales = computeYScales({
          activeTrends,
          yMode: preset.yMode,
          pinnedTrendIds: preset.pinnedTrendIds,
          yRatio: preset.yRatio ?? 1,
          layout,
          yOffsets: preset.yOffsets ?? {},
          theme: "light",
          yAxisKind: scaleProfile.yAxisKind,
        });

        const seriesPaths = activeTrends.map((trend) => {
          const yFn = scales.yMapByTrend.get(trend.id);
          const pts: RenderedPoint[] = trend.points.map((pt, pointIndex) => ({
            trendId: trend.id,
            pointIndex,
            x: xScaleSmart(pt.yearsBeforePresent, preset.p, layout, maxYbp, scaleProfile),
            y: yFn ? yFn(pt.value) : layout.height - layout.padBottom,
            trend,
            pt,
          }));
          return { trend, pts };
        });

        const keyMoment = resolveStoryKeyMoment(preset, activeTrends, maxYbp);
        expect(keyMoment, `${preset.id}@${viewportWidth} keyMoment`).not.toBeNull();

        const xTicks = computeCalmXAxisTicks({
          maxYbp,
          p: preset.p,
          layout,
          keyMomentTick: { label: keyMoment!.label, ybp: keyMoment!.ybp },
          isMobile,
          scaleProfile,
        });

        // 1. Axis highlight year MUST equal annotation year
        const highlightedTick = xTicks.find((tk) => tk.accent);
        expect(
          highlightedTick?.label,
          `${preset.id}@${viewportWidth} axis highlight tick`
        ).toBe(keyMoment!.label);

        // 2. Every other X-axis tick must be >= 16px clear of the highlighted key tick
        for (const tk of xTicks) {
          if (tk === highlightedTick) continue;
          const boxGap = Math.max(
            tk.box.x - (highlightedTick!.box.x + highlightedTick!.box.w),
            highlightedTick!.box.x - (tk.box.x + tk.box.w)
          );
          expect(
            boxGap,
            `${preset.id}@${viewportWidth} tick "${tk.label}" too close to "${highlightedTick!.label}"`
          ).toBeGreaterThanOrEqual(15.5);
        }

        // 3. Annotation placement: <= 24px leader, zero curve overlap, zero endpoint overlap, <= 2 lines
        const inlineEndpoints = computeInlineEndpointLabels({
          seriesPaths,
          layout,
          isMobile,
        });
        const bestPt = selectCanonicalKeyPoint(
          seriesPaths[0].pts,
          maxYbp,
          activeTrends[0],
          activeTrends.slice(1),
          keyMoment
        );
        expect(bestPt, `${preset.id}@${viewportWidth} bestPt`).not.toBeNull();

        const placed = placeKeyAnnotation({
          px: bestPt!.x,
          py: bestPt!.y,
          timeLabel: keyMoment!.label,
          milestone: keyMoment!.milestone,
          seriesPaths,
          endpointBoxes: inlineEndpoints.map((e) => e.box),
          layout,
          isMobile,
        });

        expect(placed.timeLabel).toBe(highlightedTick!.label);
        expect(
          placed.leaderLength,
          `${preset.id}@${viewportWidth} leader > 24px (${placed.leaderLength.toFixed(1)}px)`
        ).toBeLessThanOrEqual(24.01);
        expect(
          placed.curveHits,
          `${preset.id}@${viewportWidth} annotation box overlapped curve`
        ).toBe(0);
        expect(
          placed.leaderCurveHits,
          `${preset.id}@${viewportWidth} leader crossed curve`
        ).toBe(0);
        for (const eb of inlineEndpoints) {
          expect(
            rectsOverlap(placed.box, eb.box),
            `${preset.id}@${viewportWidth} annotation overlapped endpoint ${eb.trendId}`
          ).toBe(false);
        }
        expect(placed.milestoneLines.length).toBeLessThanOrEqual(2);
        expect(placed.milestone).not.toContain("…");
      }
    });
  }
});
