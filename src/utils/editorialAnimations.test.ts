import { describe, expect, it } from "vitest";
import { BUILTIN_TRENDS, yearsBeforePresentPrecise } from "../data/builtinTrends";
import { getTrendSources } from "../data/curatedSources";
import { STORY_PRESETS } from "../data/stories";
import { OPENING_TAKES } from "../../server/openingTakes";
import {
  computeCalmXAxisTicks,
  computeLayout,
  computeMilestoneStems,
  computeYScales,
  resolveSmartScaleProfile,
  xScaleSmart,
} from "./scales";
import {
  computeScaleShockFrame,
  computeTemplateFrameOptions,
  DRAW_SPIKE_PAUSE_END_MS,
  DRAW_SPIKE_SPIKE_END_MS,
  DRAW_SPIKE_TOTAL_MS,
} from "./videoExporter";

describe("Phase A/B/C: Editorial Dark Design, Sub-Year Precision, Scale Shock & AI-Era Datasets", () => {
  it("keeps sub-year yearsBeforePresentPrecise strictly ordered and >= 1.0", () => {
    const feb25 = yearsBeforePresentPrecise(2025, 2);
    const dec25 = yearsBeforePresentPrecise(2025, 12);
    const aug26 = yearsBeforePresentPrecise(2026, 8);
    const nov26 = yearsBeforePresentPrecise(2026, 11);

    expect(feb25).toBeGreaterThan(dec25);
    expect(dec25).toBeGreaterThan(aug26);
    expect(aug26).toBeGreaterThanOrEqual(nov26);
    expect(nov26).toBeGreaterThanOrEqual(1);
  });

  it("resolves Linear months axis and monthly ticks for sub-year Erdős Lean Proofs curve", () => {
    const erdos = BUILTIN_TRENDS.find((t) => t.id === "erdos_lean_proofs");
    expect(erdos).toBeDefined();
    expect(getTrendSources(erdos!).length).toBeGreaterThanOrEqual(2);

    const profile = resolveSmartScaleProfile({
      activeTrends: [erdos!],
      maxYbp: 126,
      yMode: "multi",
    });
    expect(profile.xAxisKind).toBe("linear");
    expect(profile.xAxisLabel).toBe("Linear months");
    expect(profile.linearStartYbp).toBeLessThanOrEqual(5);

    const layout = computeLayout(800, 1);
    const ticks = computeCalmXAxisTicks({
      maxYbp: 126,
      p: 0.55,
      layout,
      keyMomentTick: null,
      isMobile: false,
      scaleProfile: profile,
    });
    expect(ticks.length).toBeGreaterThanOrEqual(3);
    expect(ticks[0].label).toMatch(/[A-Z][a-z]{2} '\d{2}/);
  });

  it("places multiple collision-free milestone stems on AI Math & Cyber CVE curves", () => {
    const cve = BUILTIN_TRENDS.find((t) => t.id === "cve_vulnerabilities");
    const cveStory = STORY_PRESETS.find((s) => s.id === "cyber_vulnerabilities");
    expect(cve).toBeDefined();
    expect(cveStory?.theme).toBe("dark");
    expect(cveStory?.showMilestoneStems).toBe(true);
    expect(cveStory?.inflection?.shiftRegimeColor).toBe(true);
    expect(getTrendSources(cve!).length).toBeGreaterThanOrEqual(2);

    const layout = computeLayout(800, 1);
    const profile = resolveSmartScaleProfile({
      activeTrends: [cve!],
      maxYbp: 126,
      yMode: "multi",
    });
    const scales = computeYScales({
      activeTrends: [cve!],
      yMode: "multi",
      pinnedTrendIds: [cve!.id],
      yRatio: 1,
      layout,
      theme: "dark",
      yAxisKind: profile.yAxisKind,
    });
    const yFn = scales.yMapByTrend.get(cve!.id)!;
    const pts = cve!.points.map((pt, pointIndex) => ({
      trendId: cve!.id,
      pointIndex,
      x: xScaleSmart(pt.yearsBeforePresent, 0.55, layout, 126, profile),
      y: yFn(pt.value),
      trend: cve!,
      pt,
    }));

    const stems = computeMilestoneStems({
      primaryPts: pts,
      layout,
      isMobile: false,
      inflectionYbp: cveStory?.inflection?.ybp ?? null,
    });
    expect(stems.length).toBeGreaterThanOrEqual(3);
    // Ensure no two stem boxes overlap
    for (let i = 0; i < stems.length; i++) {
      for (let j = i + 1; j < stems.length; j++) {
        const a = stems[i].box;
        const b = stems[j].box;
        const overlaps =
          a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
        expect(overlaps).toBe(false);
      }
    }
  });

  it("computes Scale Shock dynamic Y-axis zoom-out cleanly from early ceiling to final hold", () => {
    const story = STORY_PRESETS.find((s) => s.id === "ai_math_proofs")!;
    const trend = BUILTIN_TRENDS.find((t) => t.id === "erdos_lean_proofs")!;

    const earlyFrame = computeScaleShockFrame({
      elapsedMs: 1200,
      story,
      primaryTrend: trend,
      maxYbp: 126,
    });
    const midZoomFrame = computeScaleShockFrame({
      elapsedMs: Math.round((DRAW_SPIKE_PAUSE_END_MS + DRAW_SPIKE_SPIKE_END_MS) / 2),
      story,
      primaryTrend: trend,
      maxYbp: 126,
    });
    const holdFrame = computeScaleShockFrame({
      elapsedMs: DRAW_SPIKE_TOTAL_MS,
      story,
      primaryTrend: trend,
      maxYbp: 126,
    });

    expect(earlyFrame.overrideYMax).not.toBeNull();
    expect(midZoomFrame.overrideYMax).not.toBeNull();
    expect(midZoomFrame.overrideYMax!).toBeGreaterThan(earlyFrame.overrideYMax!);
    expect(holdFrame.overrideYMax).toBeNull();
    expect(holdFrame.drawProgress).toBe(1);

    const templateOpts = computeTemplateFrameOptions({
      template: "scale_shock",
      elapsedMs: 1500,
      story,
      trends: [...BUILTIN_TRENDS],
      format: "portrait",
    });
    expect(templateOpts.overrideYMax).not.toBeNull();
    expect(templateOpts.shareUrlLabel).toBe("hucurve.com/s/ai_math_proofs");
  });

  it("keeps OPENING_TAKES in 1:1 sync with STORY_PRESETS including new AI-era stories", () => {
    expect(OPENING_TAKES.length).toBe(STORY_PRESETS.length);
    expect(OPENING_TAKES.some((t) => t.cardKey === "ai_math_proofs")).toBe(true);
    expect(OPENING_TAKES.some((t) => t.cardKey === "cyber_vulnerabilities")).toBe(true);
  });
});
