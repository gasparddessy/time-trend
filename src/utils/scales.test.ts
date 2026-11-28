import { describe, expect, it } from "vitest";
import { BUILTIN_TRENDS, yearsSinceYear } from "../data/builtinTrends";
import { SlidingWindowRateLimiter } from "../../server/rateLimiter";
import {
  buildTrendsCsv,
  buildTrendsJson,
  parseImportedTrendsJson,
} from "./exporters";
import {
  computeDualRightBounds,
  computeLayout,
  computeLogBounds,
  computeXAxisTicks,
  computeYScales,
  xScale,
} from "./scales";
import { formatTickPower, formatValueHuman } from "./formatters";
import { sanitizeTrendInput, sanitizeTrendUpdate } from "./trendSanitizer";

describe("LogScale mathematical specifications", () => {
  const layout = computeLayout(820, true);

  it("maps 2M ya to plotLeft and 1 ya (Present) to plotRight for any compression exponent", () => {
    for (const p of [0.25, 0.35, 0.55, 1.0]) {
      const left = xScale(2_000_000, p, layout);
      const right = xScale(1, p, layout);
      expect(left).toBeCloseTo(layout.padLeft, 5);
      expect(right).toBeCloseTo(layout.width - layout.padRight, 5);
    }
  });

  it("supports custom zoomed X-axis time windows (e.g., 10k ya and 1800 -> Present)", () => {
    const holoceneLeft = xScale(10_000, 0.55, layout, 10_000);
    const holoceneRight = xScale(1, 0.55, layout, 10_000);
    expect(holoceneLeft).toBeCloseTo(layout.padLeft, 5);
    expect(holoceneRight).toBeCloseTo(layout.width - layout.padRight, 5);

    // Ancient points older than window project smoothly left of plotLeft
    expect(xScale(2_000_000, 0.55, layout, 10_000)).toBeLessThan(layout.padLeft);

    const y1800 = yearsSinceYear(1800);
    const modernTicks = computeXAxisTicks(0.55, layout, false, y1800);
    expect(modernTicks.map((t) => t.label)).toContain("1800");
    expect(modernTicks.map((t) => t.label)).toContain("1945");
    expect(modernTicks.map((t) => t.label)).toContain("Present");
  });

  it("gives the Last 100 Years more horizontal space when p decreases", () => {
    const widthStandard = xScale(1, 1.0, layout) - xScale(100, 1.0, layout);
    const widthCompact = xScale(1, 0.35, layout) - xScale(100, 0.35, layout);
    expect(widthCompact).toBeGreaterThan(widthStandard * 1.5);
  });

  it("keeps 1:1 Locked True OoM identical pixel height per decade and aligns earliest baselines", () => {
    const weapon = BUILTIN_TRENDS[0];
    const pop = BUILTIN_TRENDS[1];
    const leftBounds = computeLogBounds(weapon);
    const rightBounds = computeLogBounds(pop);
    const dual = computeDualRightBounds(leftBounds, rightBounds, 1.0);

    expect(dual.rightSpan).toBeCloseTo(leftBounds.span, 6);

    const scales = computeYScales({
      activeTrends: [weapon, pop],
      yMode: "dual",
      leftTrendId: weapon.id,
      rightTrendId: pop.id,
      yRatio: 1.0,
      layout,
    });

    const leftY = scales.yMapByTrend.get(weapon.id)!;
    const rightY = scales.yMapByTrend.get(pop.id)!;

    expect(leftY(weapon.points[0].value)).toBeCloseTo(rightY(pop.points[0].value), 5);

    const leftDecadePx = leftY(100) - leftY(1000);
    const rightDecadePx = rightY(100_000) - rightY(1_000_000);
    expect(leftDecadePx).toBeCloseTo(rightDecadePx, 5);
  });

  it("anchors all trends to the exact same 0 baseline in Relative (+OoM) mode", () => {
    const active = [...BUILTIN_TRENDS];
    const scales = computeYScales({
      activeTrends: active,
      yMode: "relative",
      leftTrendId: active[0].id,
      rightTrendId: active[1].id,
      yRatio: 1.0,
      layout,
    });

    const baselineYs = active.map((t) => scales.yMapByTrend.get(t.id)!(t.points[0].value));
    for (const y of baselineYs) {
      expect(y).toBeCloseTo(baselineYs[0], 5);
    }
  });

  it("maps min to plotBottom and max to plotTop in Normalized (0-100%) mode", () => {
    const weapon = BUILTIN_TRENDS[0];
    const scales = computeYScales({
      activeTrends: [weapon],
      yMode: "normalized",
      leftTrendId: weapon.id,
      rightTrendId: null,
      yRatio: 1.0,
      layout,
    });
    const yFn = scales.yMapByTrend.get(weapon.id)!;
    expect(yFn(100)).toBeCloseTo(layout.height - layout.padBottom, 5);
    expect(yFn(2.1e17)).toBeCloseTo(layout.padTop, 5);
  });
});

describe("Formatters, sanitization, export/import & rate limiting", () => {
  it("formats human-readable values and tick powers cleanly", () => {
    expect(formatValueHuman(8_200_000_000, "people")).toBe("8.20B people");
    expect(formatValueHuman(2.1e17, "J")).toBe("2.1×10¹⁷ J");
    expect(formatTickPower(9, "people")).toBe("1B");
    expect(formatTickPower(12, "J")).toBe("10¹² J");
  });

  it("clamps ybp, filters non-positive values, preserves safe sources, and sorts oldest to newest", () => {
    const trend = sanitizeTrendInput(
      {
        name: "Computing Power",
        unit: "FLOPS",
        shortUnit: "FLOPS",
        points: [
          { yearsBeforePresent: 0.2, timeLabel: "Now", milestone: "Exascale", value: 1e18 },
          { yearsBeforePresent: 50, timeLabel: "1976", milestone: "Invalid zero", value: 0 },
          { yearsBeforePresent: 5_000_000, timeLabel: "Ancient", milestone: "Counting", value: 0.5 },
        ],
        sources: [
          { title: "TOP500", url: "https://top500.org/" },
          { title: "Bad", url: "javascript:alert(1)" },
        ],
      },
      [...BUILTIN_TRENDS]
    );

    expect(trend.points).toHaveLength(2);
    expect(trend.points[0].yearsBeforePresent).toBe(2_000_000);
    expect(trend.points[1].yearsBeforePresent).toBe(1);
    expect(trend.sources).toEqual([{ title: "TOP500", url: "https://top500.org/" }]);
  });

  it("updates an existing trend cleanly via sanitizeTrendUpdate", () => {
    const updated = sanitizeTrendUpdate(BUILTIN_TRENDS[0], {
      name: "Weapon Yield",
      unit: "Joules",
      shortUnit: "J",
      description: "Edited",
      points: [
        { yearsBeforePresent: 1, timeLabel: "Present", milestone: "Peak", value: 1e17 },
        { yearsBeforePresent: 1000, timeLabel: "1k ya", milestone: "Start", value: 500 },
      ],
    });
    expect(updated.id).toBe(BUILTIN_TRENDS[0].id);
    expect(updated.name).toBe("Weapon Yield");
    expect(updated.points[0].yearsBeforePresent).toBe(1000);
  });

  it("exports CSV & JSON and imports JSON cleanly", () => {
    const csv = buildTrendsCsv([BUILTIN_TRENDS[0]]);
    expect(csv.split("\n").length).toBe(BUILTIN_TRENDS[0].points.length + 1);
    expect(csv).toContain("Weapon Power");

    const json = buildTrendsJson([BUILTIN_TRENDS[0]]);
    const imported = parseImportedTrendsJson(json);
    expect(imported).toHaveLength(1);
    expect(imported[0].name).toBe("Weapon Power");
    expect(imported[0].points).toHaveLength(BUILTIN_TRENDS[0].points.length);
  });

  it("enforces sliding-window rate limits per key", () => {
    const limiter = new SlidingWindowRateLimiter(2, 10_000);
    expect(limiter.check("1.2.3.4", 1000).allowed).toBe(true);
    expect(limiter.check("1.2.3.4", 2000).allowed).toBe(true);
    const blocked = limiter.check("1.2.3.4", 3000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(8);
    expect(limiter.check("1.2.3.4", 12_000).allowed).toBe(true);
  });
});
