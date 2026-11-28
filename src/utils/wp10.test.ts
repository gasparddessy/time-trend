import { describe, expect, it } from "vitest";
import { BUILTIN_TRENDS, TIME_WINDOWS } from "../data/builtinTrends";
import { orderTrendsForStory, STORY_PRESETS } from "../data/stories";
import {
  computeCalmXAxisTicks,
  computeInlineEndpointLabels,
  computeLayout,
  computeYScales,
  getStoryKeyYear,
  placeKeyAnnotation,
  xScale,
} from "./scales";

describe("WP10 — Zero-Collision Chart & Card Labels at 375px and 1440px", () => {
  const VIEWPORTS = [
    { name: "mobile 375px", chartWidth: 343, isMobile: true },
    { name: "desktop 1440px (60% col)", chartWidth: 710, isMobile: false },
  ] as const;

  for (const vp of VIEWPORTS) {
    it(`has zero overlapping X ticks, Y ticks, endpoint labels, or axis-bleeding annotations across all 7 presets at ${vp.name}`, () => {
      for (const preset of STORY_PRESETS) {
        const activeTrends = orderTrendsForStory(
          BUILTIN_TRENDS.filter((t) => preset.trendIds.includes(t.id)),
          preset
        );
        const win =
          TIME_WINDOWS.find((w) => w.id === preset.timeWindow) ?? TIME_WINDOWS[0];
        const layout = computeLayout(vp.chartWidth, 1, false);
        const scales = computeYScales({
          activeTrends,
          yMode: preset.yMode,
          pinnedTrendIds: [activeTrends[0].id],
          yRatio: preset.yRatio ?? 1.0,
          yOffsets: preset.yOffsets ?? {},
          layout,
          theme: "light",
        });

        // 1. Check Y-axis tick spacing (>= 16px clear gap above 11px label height => >= 27px center-to-center)
        const primaryRail = scales.leftRails[0];
        if (primaryRail) {
          const ys = [...primaryRail.ticks].map((t) => t.y).sort((a, b) => a - b);
          for (let i = 1; i < ys.length; i++) {
            expect(
              ys[i] - ys[i - 1],
              `${preset.id} Y-axis ticks crowded at ${vp.name}`
            ).toBeGreaterThanOrEqual(27);
          }
        }

        // 2. Check X-axis tick bounding boxes (>= 16px clear horizontal gap)
        const keyYear = getStoryKeyYear(
          activeTrends[0],
          win.maxYbp,
          activeTrends.slice(1)
        );
        const xTicks = computeCalmXAxisTicks({
          maxYbp: win.maxYbp,
          p: preset.p,
          layout,
          keyMomentTick: keyYear,
          isMobile: vp.isMobile,
        });
        for (let i = 1; i < xTicks.length; i++) {
          const gap = xTicks[i].box.x - (xTicks[i - 1].box.x + xTicks[i - 1].box.w);
          expect(
            gap,
            `${preset.id} X-axis ticks "${xTicks[i - 1].label}" & "${xTicks[i].label}" overlap at ${vp.name}`
          ).toBeGreaterThanOrEqual(15.5);
        }

        // 3. Build rendered points and verify endpoint label spacing (>= 16px)
        const seriesPaths = activeTrends.map((trend) => {
          const yFn = scales.yMapByTrend.get(trend.id)!;
          return {
            trend,
            pts: trend.points.map((pt, pointIndex) => ({
              trendId: trend.id,
              trend,
              pt,
              pointIndex,
              x: xScale(pt.yearsBeforePresent, preset.p, layout, win.maxYbp),
              y: yFn(pt.value),
            })),
          };
        });

        const endpoints = computeInlineEndpointLabels({
          seriesPaths,
          layout,
          isMobile: vp.isMobile,
        });
        for (let i = 1; i < endpoints.length; i++) {
          expect(
            endpoints[i].y - endpoints[i - 1].y,
            `${preset.id} endpoint labels overlap at ${vp.name}`
          ).toBeGreaterThanOrEqual(15.5);
        }

        // 4. Verify primary key annotation stays strictly inside plot area and agrees with keyYear
        const primaryPts = seriesPaths[0].pts;
        const targetPt =
          (keyYear &&
            primaryPts.find(
              (pt) =>
                Math.abs(pt.pt.yearsBeforePresent - keyYear.ybp) < 0.5 ||
                pt.pt.timeLabel.includes(keyYear.label)
            )) ||
          primaryPts[primaryPts.length - 1];

        if (keyYear) {
          expect(
            targetPt.pt.timeLabel.includes(keyYear.label) ||
              targetPt.pt.milestone.includes(keyYear.label) ||
              Math.abs(targetPt.pt.yearsBeforePresent - keyYear.ybp) < 0.5
          ).toBe(true);
        }

        const placed = placeKeyAnnotation({
          px: targetPt.x,
          py: targetPt.y,
          timeLabel: targetPt.pt.timeLabel,
          milestone: targetPt.pt.milestone.slice(0, 22),
          seriesPaths,
          endpointBoxes: endpoints.map((e) => e.box),
          layout,
          isMobile: vp.isMobile,
        });

        // Must never bleed left into Y-axis labels or below into X-axis labels
        expect(placed.box.x).toBeGreaterThanOrEqual(layout.padLeft);
        expect(placed.box.x + placed.box.w).toBeLessThanOrEqual(
          layout.width - layout.padRight
        );
        expect(placed.box.y).toBeGreaterThanOrEqual(layout.padTop);
        expect(placed.box.y + placed.box.h).toBeLessThanOrEqual(
          layout.height - layout.padBottom
        );

        // Must not overlap any endpoint label box
        for (const ep of endpoints) {
          const overlaps =
            placed.box.x < ep.box.x + ep.box.w &&
            placed.box.x + placed.box.w > ep.box.x &&
            placed.box.y < ep.box.y + ep.box.h &&
            placed.box.y + placed.box.h > ep.box.y;
          expect(
            overlaps,
            `${preset.id} annotation collides with endpoint at ${vp.name}`
          ).toBe(false);
        }
      }
    });
  }
});
