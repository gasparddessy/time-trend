import { describe, expect, it } from "vitest";
import { BUILTIN_TRENDS, getTimeWindow } from "../data/builtinTrends";
import { ALL_STORY_PRESETS, orderTrendsForStory } from "../data/stories";
import {
  computeInlineEndpointLabels,
  computeLayout,
  computeYScales,
  placeKeyAnnotation,
  selectCanonicalKeyPoint,
  wrapMilestoneLabel,
  xScale,
} from "./scales";

describe("WP16.4 — Chart labels: full wrapped names, unified key point, zero curve collisions", () => {
  it("wraps full milestone names cleanly onto at most 2 lines without ever cutting mid-word", () => {
    const cases = [
      "Magnetic Tape & Early Drives",
      "Gutenberg Printing Press",
      "Fat Man Atomic Bomb",
      "Voyager 1 Interstellar Probe",
      "Grand Slam Bomb (WWII)",
    ];
    for (const raw of cases) {
      const lines = wrapMilestoneLabel(raw, 20);
      expect(lines.length).toBeGreaterThanOrEqual(1);
      expect(lines.length).toBeLessThanOrEqual(2);
      const joined = lines.join(" ");
      const expectedClean = raw.replace(/\s*\([^)]*\)/g, "").trim();
      expect(joined).toBe(expectedClean);
      expect(joined).not.toBe("Bomb");
      expect(joined).not.toMatch(/Pre$/);
    }
  });

  it("picks the exact same canonical annotated key point for both app and share image (Weapons -> Aug 1945 Atomic Bomb)", () => {
    const weapons = ALL_STORY_PRESETS.find((s) => s.id === "weapons")!;
    const active = orderTrendsForStory(
      BUILTIN_TRENDS.filter((t) => weapons.trendIds.includes(t.id)),
      weapons
    );
    const maxYbp = getTimeWindow(weapons.timeWindow).maxYbp;
    const pts = active[0].points.map((pt) => ({ pt }));

    const appPick = selectCanonicalKeyPoint(pts, maxYbp, active[0], active.slice(1));
    const imagePick = selectCanonicalKeyPoint(pts, maxYbp, active[0], active.slice(1));

    expect(appPick).not.toBeNull();
    expect(appPick?.pt.timeLabel).toBe("Aug 1945");
    expect(appPick?.pt.milestone).toContain("Atomic Bomb");
    expect(imagePick?.pt.timeLabel).toBe(appPick?.pt.timeLabel);
    expect(imagePick?.pt.milestone).toBe(appPick?.pt.milestone);
  });

  it("places key annotations with ZERO cut words and ZERO curve collisions for EVERY preset at 375px and 1440px", () => {
    const widths = [375, 1440] as const;

    for (const width of widths) {
      const isMobile = width < 640;
      for (const preset of ALL_STORY_PRESETS) {
        const active = orderTrendsForStory(
          BUILTIN_TRENDS.filter((t) => preset.trendIds.includes(t.id)),
          preset
        );
        const maxYbp = getTimeWindow(preset.timeWindow).maxYbp;
        const layout = computeLayout(width, active.length, isMobile);
        const scales = computeYScales({
          activeTrends: active,
          yMode: preset.yMode,
          pinnedTrendIds: preset.pinnedTrendIds,
          yRatio: preset.yRatio,
          yOffsets: preset.yOffsets,
          layout,
        });

        const seriesPaths = active.map((trend) => {
          const yFn = scales.yMapByTrend.get(trend.id)!;
          return {
            trend,
            pts: trend.points
              .filter((pt) => pt.yearsBeforePresent <= maxYbp * 1.001)
              .map((pt, pointIndex) => ({
                trendId: trend.id,
                pointIndex,
                trend,
                pt,
                x: xScale(pt.yearsBeforePresent, preset.p, layout, maxYbp),
                y: yFn(pt.value),
              })),
          };
        });

        const primary = seriesPaths[0];
        const keyPt = selectCanonicalKeyPoint(
          primary.pts,
          maxYbp,
          active[0],
          active.slice(1),
          preset.keyMoment
        );
        expect(keyPt).not.toBeNull();
        if (!keyPt) continue;

        const endpointLabels = computeInlineEndpointLabels({
          seriesPaths,
          layout,
          isMobile,
        });

        const milestoneText = preset.keyMoment?.milestone ?? keyPt.pt.milestone;
        const placed = placeKeyAnnotation({
          px: keyPt.x,
          py: keyPt.y,
          timeLabel: preset.keyMoment?.label ?? keyPt.pt.timeLabel,
          milestone: milestoneText,
          seriesPaths,
          endpointBoxes: endpointLabels.map((e) => e.box),
          layout,
          isMobile,
        });

        // Full milestone preserved across 1-2 lines (never cut mid-word)
        expect(placed.milestoneLines.length).toBeLessThanOrEqual(2);
        const cleanExpected = milestoneText.replace(/\s*\([^)]*\)/g, "").trim();
        expect(placed.milestoneLines.join(" ")).toBe(cleanExpected);

        // Zero curve crossings (including Reach "Voyager 1"!)
        expect(
          placed.curveHits,
          `Curve collision on preset "${preset.id}" at ${width}px (${placed.timeLabel} ${placed.milestone})`
        ).toBe(0);

        // Inside plot bounds
        expect(placed.box.x).toBeGreaterThanOrEqual(layout.padLeft);
        expect(placed.box.x + placed.box.w).toBeLessThanOrEqual(
          layout.width - layout.padRight
        );
      }
    }
  });
});
