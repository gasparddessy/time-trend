import { describe, expect, it } from "vitest";
import { BUILTIN_TRENDS, getTimeWindow } from "../data/builtinTrends";
import { STORY_PRESETS, orderTrendsForStory } from "../data/stories";
import {
  computeCalmXAxisTicks,
  computeLayout,
  computeYScales,
  getStoryKeyYear,
  resolveSmartScaleProfile,
  xScaleSmart,
} from "./scales";

describe("Smart Auto-Scale — Automatic X/Y optimization across all 18 curated stories", () => {
  const byId = new Map(BUILTIN_TRENDS.map((t) => [t.id, t]));

  it("Child Survival: auto-picks Linear Y (0%..50%, never 1000%) + Linear X (1800..Today) with high vertical fill", () => {
    const story = STORY_PRESETS.find((s) => s.id === "child_survival")!;
    const active = story.trendIds.map((id) => byId.get(id)!);
    const maxYbp = getTimeWindow(story.timeWindow).maxYbp;
    const layout = computeLayout(375, 1, true);

    const profile = resolveSmartScaleProfile({
      activeTrends: active,
      maxYbp,
      yMode: story.yMode,
    });
    expect(profile.yAxisKind).toBe("linear");
    expect(profile.xAxisKind).toBe("linear");
    expect(profile.linearStartYear).toBe(1800);
    expect(profile.canToggleYScale).toBe(true);
    expect(profile.badgeText).toBe("Linear scale (%) · Linear years");

    const scales = computeYScales({
      activeTrends: active,
      yMode: story.yMode,
      pinnedTrendIds: story.pinnedTrendIds,
      yRatio: story.yRatio,
      layout,
      yAxisKind: profile.yAxisKind,
    });

    const tickLabels = scales.leftRails[0].ticks.map((t) => t.label);
    expect(tickLabels).not.toContain("1000 %");
    expect(tickLabels.some((l) => l.includes("10⁻¹"))).toBe(false);
    expect(tickLabels[0]).toBe("0%");
    expect(tickLabels[tickLabels.length - 1]).toBe("50%");

    // Vertical fill >= 70%
    const yFn = scales.yMapByTrend.get("child_mortality")!;
    const ys = active[0].points.map((pt) => yFn(pt.value));
    const plotH = layout.height - layout.padTop - layout.padBottom;
    const fill = (Math.max(...ys) - Math.min(...ys)) / plotH;
    expect(fill).toBeGreaterThanOrEqual(0.7);
  });

  it("Plastic: auto-picks tight Log Y (with minor log gridlines) + Linear X tightly starting at 1950", () => {
    const story = STORY_PRESETS.find((s) => s.id === "plastic")!;
    const active = story.trendIds.map((id) => byId.get(id)!);
    const maxYbp = getTimeWindow(story.timeWindow).maxYbp;
    const layout = computeLayout(375, 1, true);

    const profile = resolveSmartScaleProfile({
      activeTrends: active,
      maxYbp,
      yMode: story.yMode,
    });
    expect(profile.yAxisKind).toBe("log");
    expect(profile.xAxisKind).toBe("linear");
    expect(profile.linearStartYear).toBe(1950);
    expect(profile.badgeText).toBe("Log scale (×10) · Linear years");

    const scales = computeYScales({
      activeTrends: active,
      yMode: story.yMode,
      pinnedTrendIds: story.pinnedTrendIds,
      yRatio: story.yRatio,
      layout,
      yAxisKind: profile.yAxisKind,
    });
    expect(scales.minorGridYs.length).toBeGreaterThanOrEqual(4);

    // 1970 is ~26% across [1950..2026], NOT crammed at the left edge!
    const x1970 = xScaleSmart(
      active[0].points.find((p) => p.timeLabel === "1970")!.yearsBeforePresent,
      story.p,
      layout,
      maxYbp,
      profile
    );
    const plotW = layout.width - layout.padLeft - layout.padRight;
    const frac1970 = (x1970 - layout.padLeft) / plotW;
    expect(frac1970).toBeGreaterThan(0.2);
    expect(frac1970).toBeLessThan(0.35);
  });

  it("Compute: auto-picks Log Y + Linear X tightly starting at 1890 (classic Moore's Law semi-log)", () => {
    const story = STORY_PRESETS.find((s) => s.id === "compute")!;
    const active = story.trendIds.map((id) => byId.get(id)!);
    const maxYbp = getTimeWindow(story.timeWindow).maxYbp;
    const layout = computeLayout(375, 1, true);

    const profile = resolveSmartScaleProfile({
      activeTrends: active,
      maxYbp,
      yMode: story.yMode,
    });
    expect(profile.yAxisKind).toBe("log");
    expect(profile.xAxisKind).toBe("linear");
    expect(profile.linearStartYear).toBe(1890);
    expect(profile.badgeText).toBe("Log scale (×10) · Linear years");

    const ticks = computeCalmXAxisTicks({
      maxYbp,
      p: story.p,
      layout,
      keyMomentTick: getStoryKeyYear(active[0], maxYbp),
      isMobile: true,
      scaleProfile: profile,
    });
    expect(ticks.length).toBeGreaterThanOrEqual(4);
    expect(ticks[0].label).toBe("1890");
    expect(ticks[ticks.length - 1].label).toBe("Today");
  });

  it("keeps deep-history stories (Weapons, Reach, Information, Energy, Speed) on signature Log Y · Log time", () => {
    for (const id of ["weapons", "reach", "information", "energy", "speed"]) {
      const story = STORY_PRESETS.find((s) => s.id === id)!;
      const active = orderTrendsForStory(
        story.trendIds.map((tid) => byId.get(tid)!),
        story
      );
      const maxYbp = getTimeWindow(story.timeWindow).maxYbp;
      const profile = resolveSmartScaleProfile({
        activeTrends: active,
        maxYbp,
        yMode: story.yMode,
      });
      expect(profile.xAxisKind).toBe("log");
      expect(profile.yAxisKind).toBe("log");
      expect(profile.badgeText).toMatch(/^Log (scale|growth) \(×10\) · Log time$/);
    }
  });

  it("guarantees zero >100% ticks, clean >=55% vertical fill, and >=16px X-tick clearance across ALL 18 live stories", () => {
    for (const story of STORY_PRESETS) {
      const active = orderTrendsForStory(
        story.trendIds.map((tid) => byId.get(tid)!),
        story
      );
      const maxYbp = getTimeWindow(story.timeWindow).maxYbp;
      const profile = resolveSmartScaleProfile({
        activeTrends: active,
        maxYbp,
        yMode: story.yMode,
      });

      for (const width of [375, 1440]) {
        const isMobile = width < 560;
        const layout = computeLayout(width, Math.max(1, story.pinnedTrendIds.length), true);
        const scales = computeYScales({
          activeTrends: active,
          yMode: story.yMode,
          pinnedTrendIds: story.pinnedTrendIds,
          yRatio: story.yRatio,
          layout,
          yOffsets: story.yOffsets,
          yAxisKind: profile.yAxisKind,
        });

        // No impossible > 100% ticks on any percentage dataset
        if (active.length === 1 && active[0].shortUnit === "%") {
          for (const tk of scales.leftRails[0].ticks) {
            const num = parseFloat(tk.label.replace(/[^0-9.]/g, ""));
            expect(num, `${story.id} tick ${tk.label}`).toBeLessThanOrEqual(100);
            expect(tk.label, `${story.id} tick ${tk.label}`).not.toContain("10⁻¹");
          }
        }

        // Single-curve vertical fill >= 55%
        if (active.length === 1 && story.yMode === "multi") {
          const yFn = scales.yMapByTrend.get(active[0].id)!;
          const ys = active[0].points.map((pt) => yFn(pt.value));
          const plotH = layout.height - layout.padTop - layout.padBottom;
          const fill = (Math.max(...ys) - Math.min(...ys)) / plotH;
          expect(fill, `${story.id} @${width}px fill`).toBeGreaterThanOrEqual(0.55);
        }

        // Non-overlapping X-axis ticks with >= 16px clear horizontal gap
        const ticks = computeCalmXAxisTicks({
          maxYbp,
          p: story.p,
          layout,
          keyMomentTick: getStoryKeyYear(active[0], maxYbp),
          isMobile,
          scaleProfile: profile,
        });
        expect(ticks.length, `${story.id} @${width}px tick count`).toBeGreaterThanOrEqual(3);
        for (let i = 1; i < ticks.length; i++) {
          const gap = ticks[i].box.x - (ticks[i - 1].box.x + ticks[i - 1].box.w);
          expect(gap, `${story.id} @${width}px X-tick gap`).toBeGreaterThanOrEqual(15.5);
        }
      }
    }
  });

  it("respects manual Linear ↔ Log toggle override on single-curve cards", () => {
    const story = STORY_PRESETS.find((s) => s.id === "child_survival")!;
    const active = story.trendIds.map((id) => byId.get(id)!);
    const maxYbp = getTimeWindow(story.timeWindow).maxYbp;

    const logForced = resolveSmartScaleProfile({
      activeTrends: active,
      maxYbp,
      yMode: "multi",
      scaleOverride: "log",
    });
    expect(logForced.yAxisKind).toBe("log");
    expect(logForced.badgeText).toBe("Log scale (×10) · Linear years");

    // Even when manually toggled to Log, Child Survival still caps at 100% (never 1000%!)
    const layout = computeLayout(375, 1, true);
    const scales = computeYScales({
      activeTrends: active,
      yMode: "multi",
      pinnedTrendIds: ["child_mortality"],
      yRatio: 1,
      layout,
      yAxisKind: "log",
    });
    const labels = scales.leftRails[0].ticks.map((t) => t.label);
    expect(labels.some((l) => l.includes("1000"))).toBe(false);
    expect(labels.some((l) => l.includes("10⁻¹"))).toBe(false);
  });
});
