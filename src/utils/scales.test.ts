import { describe, expect, it } from "vitest";
import {
  BUILTIN_TRENDS,
  resolveLuminousColor,
  yearsSinceYear,
} from "../data/builtinTrends";
import { verifyAdminToken } from "../../server/adminAuth";
import {
  hasResearchedMilestones,
  isAddTrendIntent,
} from "../../server/geminiResearcher";
import {
  formatResearchClientError,
  isTransientNetworkError,
} from "../hooks/useGeminiResearcher";
import { deleteSavedCard, saveCardDraft } from "./savedCards";
import { chooseBestTimeWindow } from "./autoFit";
import { EDITORIAL_TOKENS, getCalmSeriesColor } from "./designTokens";
import {
  computeHookMotionFrame,
  HOOK_MOTION_MAX_MS,
  parseHookMotionTokens,
} from "./hookMotion";
import {
  formatRateLimitMessage,
  SlidingWindowRateLimiter,
} from "../../server/rateLimiter";
import {
  APP_PUBLIC_URL,
  buildShareDraftText,
  buildStoryPollDraft,
  buildStoryPostDraft,
  buildTrendsCsv,
  buildTrendsJson,
} from "./exporters";
import { computeEraBands } from "./eraBands";
import { inferMilestoneGlyph } from "./milestoneGlyphs";
import { computeLiveGrowthRate, formatLiveGrowthLine } from "./liveGrowth";
import { buildHookStyleVariants } from "./hookStyles";
import {
  buildStoryEmbedCode,
  buildStoryShareUrl,
  decodeViewFromUrl,
  encodeStoryQuery,
} from "./urlState";
import {
  buildPlainHeadline,
  findMatchingStory,
  getStoryPresetById,
  OPENING_ROTATION_STORIES,
  STORY_PRESETS,
} from "../data/stories";
import {
  findKeyMomentTick,
  formatGrowthMultiplier,
} from "./storyCardRenderer";
import {
  buildNativeImageSharePayload,
  buildNativeLinkSharePayload,
  classifyShareError,
  detectInAppBrowser,
} from "./shareFlow";
import { resolveOpeningRotationStory } from "./storyRotation";
import {
  buildComboKey,
  checkComboIpDedupeAndRateLimit,
  computeComboScores,
  rankCombos,
} from "../../server/comboStats";
import { AUTO_STORY_SCORE_THRESHOLD } from "../../server/autoStoryTrigger";
import {
  computeLifetimeSummary,
  interpolateTrendValueAtYbp,
} from "./lifetimeStats";
import { computeGuessScore } from "./guessScoring";
import {
  computeChartCallouts,
  computeEndpointBadges,
  computeLayout,
  computeXAxisTicks,
  computeYScales,
  xScale,
  xScaleLinear,
  yScaleLinear,
} from "./scales";
import { formatTickPower, formatValueHuman } from "./formatters";
import { findSimilarTrend, sanitizeTrendInput } from "./trendSanitizer";
import { inferDatasetCategory } from "./categories";
import {
  autoFit,
  extractStoryFacts,
  suggestNextComparison,
} from "./autoFit";
import { validateGeneratedStoryCopy } from "../../server/storyGenerator";

describe("LogScale mathematical specifications", () => {
  const layout = computeLayout(960, 2, true);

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

  it("keeps 1:1 Locked True OoM identical pixel height per decade across 3+ pinned left rails and aligns baselines", () => {
    const active = [BUILTIN_TRENDS[0], BUILTIN_TRENDS[1], BUILTIN_TRENDS[2]];
    const layout3 = computeLayout(1000, 3, true);
    const scales = computeYScales({
      activeTrends: active,
      yMode: "multi",
      pinnedTrendIds: active.map((t) => t.id),
      yRatio: 1.0,
      layout: layout3,
    });

    expect(scales.leftRails).toHaveLength(3);
    // Rails step outward to the left
    expect(scales.leftRails[0].axisX).toBe(layout3.padLeft);
    expect(scales.leftRails[1].axisX).toBe(layout3.padLeft - layout3.railWidth);
    expect(scales.leftRails[2].axisX).toBe(layout3.padLeft - 2 * layout3.railWidth);

    const y0 = scales.yMapByTrend.get(active[0].id)!;
    const y1 = scales.yMapByTrend.get(active[1].id)!;
    const y2 = scales.yMapByTrend.get(active[2].id)!;

    // Earliest baselines sit at identical pixel height
    expect(y0(active[0].points[0].value)).toBeCloseTo(y1(active[1].points[0].value), 5);
    expect(y0(active[0].points[0].value)).toBeCloseTo(y2(active[2].points[0].value), 5);

    // 1 decade === identical pixel height across all 3 curves
    const d0 = y0(100) - y0(1000);
    const d1 = y1(100_000) - y1(1_000_000);
    const d2 = y2(10) - y2(100);
    expect(d0).toBeCloseTo(d1, 5);
    expect(d0).toBeCloseTo(d2, 5);

    // Clamped ticks: Population rail must NOT print absurd 10^20 ticks
    const popRail = scales.leftRails.find((r) => r.trendId === "global_population")!;
    const popLabels = popRail.ticks.map((t) => t.label);
    expect(popLabels.some((lbl) => lbl.includes("²⁰") || lbl.includes("10¹⁵"))).toBe(false);
    expect(popLabels.length).toBeGreaterThanOrEqual(2);
  });

  it("merges close 1945/1961 X-axis ticks into 1945–61 on 375px mobile and formats compact endpoint badges", () => {
    const mobileLayout = computeLayout(351, 2, true);
    const ticks = computeXAxisTicks(0.55, mobileLayout, true, 2_000_000);
    const labels = ticks.map((t) => t.label);
    expect(labels).toContain("1945–61");
    expect(labels).toContain("Present");
    expect(labels).not.toContain("100k ya");

    const active = BUILTIN_TRENDS.filter((t) => t.active);
    const scales = computeYScales({
      activeTrends: active,
      yMode: "multi",
      pinnedTrendIds: active.map((t) => t.id),
      yRatio: 1.0,
      layout: mobileLayout,
    });
    const badges = computeEndpointBadges(active, scales.yMapByTrend, mobileLayout, "multi");
    const popBadge = badges.find((b) => b.trend.id === "global_population")!;
    expect(popBadge.text).toBe("8.2B ppl");
  });

  it("computes anti-collision right-edge endpoint badges with >= 22px separation", () => {
    const active = BUILTIN_TRENDS.slice(0, 8);
    const scales = computeYScales({
      activeTrends: active,
      yMode: "normalized",
      pinnedTrendIds: [active[0].id],
      yRatio: 1.0,
      layout,
    });

    // In normalized mode all curves end at 100% (identical rawY) -> badges must separate cleanly!
    const badges = computeEndpointBadges(active, scales.yMapByTrend, layout, "normalized");
    expect(badges).toHaveLength(active.length);
    for (let i = 1; i < badges.length; i++) {
      expect(badges[i].labelY - badges[i - 1].labelY).toBeGreaterThanOrEqual(21.9);
    }
  });

  it("anchors all trends to the exact same 0 baseline in Relative (+OoM) mode", () => {
    const active = BUILTIN_TRENDS.slice(0, 8);
    const scales = computeYScales({
      activeTrends: active,
      yMode: "relative",
      pinnedTrendIds: [active[0].id],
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
      pinnedTrendIds: [weapon.id],
      yRatio: 1.0,
      layout,
    });
    const yFn = scales.yMapByTrend.get(weapon.id)!;
    expect(yFn(100)).toBeCloseTo(layout.height - layout.padBottom, 5);
    expect(yFn(2.1e17)).toBeCloseTo(layout.padTop, 5);
  });
});

describe("Formatters, sanitization, export & rate limiting", () => {
  it("formats human-readable values and tick powers cleanly", () => {
    expect(formatValueHuman(8_200_000_000, "people")).toBe("8.20B people");
    expect(formatValueHuman(2.1e17, "J")).toBe("210,000T J");
    expect(formatValueHuman(1.8e23, "bits")).toBe("1.8×10²³ bits");
    expect(formatTickPower(9, "people")).toBe("1B");
    expect(formatTickPower(12, "J")).toBe("1T J");
    expect(formatTickPower(17, "J")).toBe("100,000T J");
    expect(formatTickPower(19, "bits")).toBe("10¹⁹ bits");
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

  it("exports CSV & JSON cleanly", () => {
    const csv = buildTrendsCsv([BUILTIN_TRENDS[0]]);
    expect(csv.split("\n").length).toBe(BUILTIN_TRENDS[0].points.length + 1);
    expect(csv).toContain("Weapon Power");

    const json = buildTrendsJson([BUILTIN_TRENDS[0]]);
    expect(json).toContain("logscale_trends_v1");
    expect(json).toContain("Weapon Power");
  });

  it("builds concise share draft posts for X, LinkedIn, and Instagram including the app URL", () => {
    const active = [BUILTIN_TRENDS[0], BUILTIN_TRENDS[1]];
    const xPost = buildShareDraftText({
      platform: "x",
      activeTrends: active,
      windowLabel: "2M ya → Present",
    });
    expect(xPost.length).toBeLessThanOrEqual(280);
    expect(xPost).toContain(APP_PUBLIC_URL);
    expect(xPost).toContain("Weapon Power");

    const liPost = buildShareDraftText({
      platform: "linkedin",
      activeTrends: active,
      windowLabel: "2M ya → Present",
    });
    expect(liPost).toContain(APP_PUBLIC_URL);

    const igPost = buildShareDraftText({
      platform: "instagram",
      activeTrends: active,
      windowLabel: "2M ya → Present",
    });
    expect(igPost).toContain("hucurve.com");
    expect(igPost).toContain("#HumanityCurve");
  });

  it("detects duplicate datasets semantically without false-positives on distinct metrics", () => {
    const computePerDollar = sanitizeTrendInput(
      {
        name: "Compute per Dollar (FLOPS/$)",
        unit: "FLOPS per Dollar",
        shortUnit: "FLOPS/$",
        points: [
          { yearsBeforePresent: 100, value: 1e-10 },
          { yearsBeforePresent: 1, value: 8e10 },
        ],
      },
      [...BUILTIN_TRENDS]
    );
    const library = [...BUILTIN_TRENDS, computePerDollar];

    // Should match existing similar datasets
    expect(findSimilarTrend({ name: "World Human Population", unit: "People" }, library)?.id).toBe(
      "global_population"
    );
    expect(findSimilarTrend({ name: "Computing per $ (FLOPS/$)", unit: "FLOPS/$" }, library)?.id).toBe(
      "compute_per_dollar"
    );
    expect(findSimilarTrend({ name: "Weapon Power" }, library)?.id).toBe("weapon_power");

    // Should NOT false-positive on distinct datasets
    expect(findSimilarTrend({ name: "Weapon Lethal Range", unit: "Meters" }, [BUILTIN_TRENDS[0]])).toBeNull();
    expect(findSimilarTrend({ name: "Battery Energy Density", unit: "Wh/kg" }, library)).toBeNull();
    expect(findSimilarTrend({ name: "Tallest Human Structure", unit: "Meters" }, library)).toBeNull();
  });

  it("validates all curated built-in datasets have strictly positive values sorted oldest to newest", () => {
    expect(BUILTIN_TRENDS.length).toBeGreaterThanOrEqual(10);
    for (const trend of BUILTIN_TRENDS) {
      expect(trend.points.length).toBeGreaterThanOrEqual(7);
      for (let i = 0; i < trend.points.length; i++) {
        expect(trend.points[i].value).toBeGreaterThan(0);
        expect(trend.points[i].yearsBeforePresent).toBeGreaterThanOrEqual(1);
        if (i > 0) {
          expect(trend.points[i - 1].yearsBeforePresent).toBeGreaterThan(
            trend.points[i].yearsBeforePresent
          );
        }
      }
    }
  });

  it("categorizes built-in and AI datasets into Tech, Humanity, or Energy & Space", () => {
    expect(inferDatasetCategory(BUILTIN_TRENDS[0])).toBe("tech");
    expect(inferDatasetCategory(BUILTIN_TRENDS[1])).toBe("humanity");
    expect(inferDatasetCategory(BUILTIN_TRENDS[2])).toBe("energy_space");
    expect(
      inferDatasetCategory({
        id: "custom_1",
        name: "Compute per Dollar (FLOPS/$)",
        unit: "FLOPS per Dollar",
        description: "Computing speed per dollar",
      })
    ).toBe("tech");
    expect(
      inferDatasetCategory({
        id: "custom_2",
        name: "Battery Energy Density",
        unit: "Wh/kg",
        description: "Energy stored per kg",
      })
    ).toBe("energy_space");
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

  it("verifies ADMIN_TOKEN in constant time and fails closed when unset", () => {
    expect(verifyAdminToken("Bearer secret-token-123", "secret-token-123")).toBe(true);
    expect(verifyAdminToken("bearer secret-token-123", "secret-token-123")).toBe(true);
    expect(verifyAdminToken("Bearer wrong-token", "secret-token-123")).toBe(false);
    expect(verifyAdminToken("secret-token-123", "secret-token-123")).toBe(false);
    expect(verifyAdminToken(undefined, "secret-token-123")).toBe(false);
    expect(verifyAdminToken("Bearer anything", "")).toBe(false);
    expect(verifyAdminToken("Bearer anything", undefined)).toBe(false);
  });

  it("formats friendly rate-limit messages for global daily cap and per-IP caps", () => {
    expect(formatRateLimitMessage("global_day", 3600, 30)).toContain("resting until tomorrow");
    expect(formatRateLimitMessage("ip_day", 3600, 30)).toContain("30/day");
    expect(formatRateLimitMessage("ip_minute", 42, 30)).toContain("42s");
  });

  it("places 3-4 non-overlapping on-chart landmark callouts and upgrades legacy colors to luminous hues", () => {
    expect(resolveLuminousColor("#2563eb")).toBe("#38BDF8");
    expect(resolveLuminousColor("#16a34a")).toBe("#34D399");

    const active = BUILTIN_TRENDS.filter((t) => t.active);
    const deskLayout = computeLayout(920, 2, true);
    const scales = computeYScales({
      activeTrends: active,
      yMode: "multi",
      pinnedTrendIds: active.map((t) => t.id),
      yRatio: 1.0,
      layout: deskLayout,
    });
    const seriesPaths = active.map((trend) => {
      const yFn = scales.yMapByTrend.get(trend.id)!;
      return {
        trend,
        pts: trend.points.map((pt, pointIndex) => ({
          x: xScale(pt.yearsBeforePresent, 0.55, deskLayout, 2_000_000),
          y: yFn(pt.value),
          trend,
          pt,
          trendId: trend.id,
          pointIndex,
        })),
      };
    });

    const callouts = computeChartCallouts(seriesPaths, deskLayout, 2_000_000, false);
    expect(callouts.length).toBeGreaterThanOrEqual(2);
    expect(callouts.length).toBeLessThanOrEqual(4);
    for (let i = 0; i < callouts.length; i++) {
      for (let j = i + 1; j < callouts.length; j++) {
        const a = callouts[i];
        const b = callouts[j];
        const overlaps =
          a.boxX < b.boxX + b.boxW &&
          a.boxX + a.boxW > b.boxX &&
          a.boxY < b.boxY + b.boxH &&
          a.boxY + a.boxH > b.boxY;
        expect(overlaps).toBe(false);
      }
    }
  });

  it("validates first-set story presets, plain-language headlines, and linear-to-log before/after projections", () => {
    expect(STORY_PRESETS.slice(0, 8).map((s) => s.id)).toEqual([
      "weapons",
      "information",
      "reach",
      "energy",
      "great_acceleration",
      "livestock_people",
      "speed",
      "compute",
    ]);
    expect(getStoryPresetById("compute")?.hidden).toBeFalsy();
    const ids = new Set(BUILTIN_TRENDS.map((t) => t.id));
    for (const story of STORY_PRESETS) {
      for (const tid of story.trendIds) {
        expect(ids.has(tid)).toBe(true);
      }
      expect(story.headline.length).toBeGreaterThan(20);
    }

    const defaultActive = BUILTIN_TRENDS.filter((t) => t.active);
    const matched = findMatchingStory(defaultActive, "full", "multi");
    expect(matched?.id).toBe("weapons");
    expect(buildPlainHeadline(defaultActive, matched)).toContain("1945");

    // Custom pair headline
    const customPair = BUILTIN_TRENDS.filter(
      (t) => t.id === "stored_information" || t.id === "global_energy"
    );
    expect(buildPlainHeadline(customPair, null)).toContain("orders of magnitude");

    // On a normal linear chart over 2M years, 1945 collapses near the right edge (>99.9%)
    const l = computeLayout(900, 2, true);
    const plotLeft = l.padLeft;
    const plotRight = l.width - l.padRight;
    const x1945Linear = xScaleLinear(yearsSinceYear(1945), l, 2_000_000);
    expect((x1945Linear - plotLeft) / (plotRight - plotLeft)).toBeGreaterThan(0.999);

    // And conventional WWII bomb (2.76e10 J) sits flat at the bottom vs Tsar Bomba (2.1e17 J)
    const weapon = BUILTIN_TRENDS[0];
    const plotBottom = l.height - l.padBottom;
    const yGrandSlamLinear = yScaleLinear(2.76e10, weapon, l);
    expect(Math.abs(yGrandSlamLinear - plotBottom)).toBeLessThan(0.01);
  });

  it("round-trips Story URL state, generates hook-first social posts, and preserves 1:1 spacing with decade offsets", () => {
    const weapons = getStoryPresetById("weapons")!;
    const presetShare = buildStoryShareUrl(weapons, { platform: "x" });
    expect(presetShare).toBe("https://www.hucurve.com/s/weapons?utm_source=x&utm_medium=social");

    const parsedPreset = decodeViewFromUrl("/s/weapons", "");
    expect(parsedPreset?.presetId).toBe("weapons");

    const customStory = {
      ...weapons,
      id: "abc1234",
      presetId: undefined,
      trendIds: ["stored_information", "global_gdp"],
      pinnedTrendIds: ["stored_information", "global_gdp"],
      timeWindow: "modern" as const,
      yMode: "relative" as const,
      p: 0.35,
      yOffsets: { global_gdp: 2 },
      theme: "dark" as const,
      showCredit: false,
    };
    const qs = encodeStoryQuery(customStory);
    const decoded = decodeViewFromUrl("/", qs);
    expect(decoded?.trendIds).toEqual(["stored_information", "global_gdp"]);
    expect(decoded?.timeWindow).toBe("modern");
    expect(decoded?.yMode).toBe("relative");
    expect(decoded?.p).toBe(0.35);
    expect(decoded?.yOffsets).toEqual({ global_gdp: 2 });
    expect(decoded?.theme).toBe("dark");
    expect(decoded?.showCredit).toBe(false);

    // Hook-first post templates
    const xDraft = buildStoryPostDraft({ platform: "x", story: weapons });
    expect(xDraft.length).toBeLessThanOrEqual(280);
    expect(xDraft).toContain(weapons.hook);
    expect(xDraft).toContain("/s/weapons");

    const liDraft = buildStoryPostDraft({
      platform: "linkedin",
      story: weapons,
      linkInFirstComment: true,
    });
    expect(liDraft).toContain("first comment");
    expect(liDraft).toContain("A personal project by Gaspard Dessy, CEO of Portcities");

    // Decade offset shifts curve vertically while keeping exact 1:1 decade height
    const active = BUILTIN_TRENDS.filter((t) => t.active);
    const l = computeLayout(900, 2, true);
    const shifted = computeYScales({
      activeTrends: active,
      yMode: "multi",
      pinnedTrendIds: active.map((t) => t.id),
      yRatio: 1.0,
      layout: l,
      yOffsets: { global_population: 3 },
    });
    const yW = shifted.yMapByTrend.get("weapon_power")!;
    const yP = shifted.yMapByTrend.get("global_population")!;
    expect(Math.abs(yW(1e6) - yW(1e5))).toBeCloseTo(Math.abs(yP(1e6) - yP(1e5)), 5);
  });

  it("autoFit achieves readability >= 80 with zero callout collisions across 10 dataset pairs", () => {
    const pairs: Array<[number, number]> = [
      [0, 1],
      [0, 2],
      [0, 4],
      [1, 3],
      [1, 5],
      [2, 6],
      [3, 7],
      [4, 8],
      [5, 9],
      [6, 9],
    ];
    for (const [a, b] of pairs) {
      const pair = [BUILTIN_TRENDS[a], BUILTIN_TRENDS[b]];
      const fit = autoFit(pair, "portrait");
      expect(fit.readabilityScore).toBeGreaterThanOrEqual(80);
      expect(fit.p).toBeGreaterThanOrEqual(0.25);
      expect(fit.p).toBeLessThanOrEqual(1.0);
      expect(fit.pinnedTrendIds.length).toBeGreaterThanOrEqual(1);
    }

    // "Try comparing with..." picks a contrasting unplotted dataset
    const suggestion = suggestNextComparison(
      [BUILTIN_TRENDS[0], BUILTIN_TRENDS[1]],
      [...BUILTIN_TRENDS]
    );
    expect(suggestion).not.toBeNull();
    expect(suggestion!.trend.id).not.toBe(BUILTIN_TRENDS[0].id);
    expect(suggestion!.trend.id).not.toBe(BUILTIN_TRENDS[1].id);
  });

  it("validates Flash-Lite story copy against verified numbers and rejects hallucinations or fluff", () => {
    const facts = extractStoryFacts(
      [BUILTIN_TRENDS[0], BUILTIN_TRENDS[1]],
      "2M ya → Present"
    );

    const valid = validateGeneratedStoryCopy(
      {
        hook: "Weapon power jumped +15.3 orders of magnitude while population grew to 8.2B.",
        headline: "From 100 J stone axes to 1945 nuclear yield on one fair log scale.",
      },
      facts
    );
    expect(valid).toBe(true);

    // Reject hallucinated number not present in facts
    const hallucinated = validateGeneratedStoryCopy(
      {
        hook: "Weapons grew 742,000× faster than population since 1713.",
        headline: "An invented number that is not in the dataset.",
      },
      facts
    );
    expect(hallucinated).toBe(false);

    // Reject banned hype words
    const hype = validateGeneratedStoryCopy(
      {
        hook: "This mind-blowing chart proves history exploded!",
        headline: "Weapon power rose +15.3 orders of magnitude.",
      },
      facts
    );
    expect(hype).toBe(false);
  });

  it("builds valid responsive iframe embed code with embed=1 and canonical hucurve.com origin", () => {
    const weapons = getStoryPresetById("weapons")!;
    const embed = buildStoryEmbedCode(weapons);
    expect(embed).toContain('<iframe src="https://www.hucurve.com/?');
    expect(embed).toContain("s=weapons");
    expect(embed).toContain("embed=1");
    expect(embed).toContain('loading="lazy"');
  });

  it("handles Phase 7 mobile share payloads, error classification, and in-app browser detection", () => {
    const weapons = getStoryPresetById("weapons")!;
    const linkPayload = buildNativeLinkSharePayload(weapons);
    expect(linkPayload.url).toBe(
      "https://www.hucurve.com/s/weapons?utm_source=share_link&utm_medium=native"
    );
    expect("files" in linkPayload).toBe(false);

    const dummyFile = new File([new Uint8Array([1, 2, 3])], "card.png", {
      type: "image/png",
    });
    const imgPayload = buildNativeImageSharePayload(weapons, dummyFile);
    expect(imgPayload.files).toHaveLength(1);
    expect(imgPayload.text).toContain("utm_source=share_image&utm_medium=native");
    expect("url" in imgPayload).toBe(false);

    expect(classifyShareError({ name: "AbortError" })).toBe("abort");
    expect(classifyShareError({ name: "NotAllowedError" })).toBe("not_allowed");
    expect(classifyShareError({ name: "TypeError" })).toBe("unsupported");

    expect(detectInAppBrowser("Mozilla/5.0 Instagram 302.0")).toBe("instagram");
    expect(detectInAppBrowser("Mozilla/5.0 LinkedInApp")).toBe("linkedin");
    expect(detectInAppBrowser("Mozilla/5.0 TwitterAndroid")).toBe("x");
    expect(detectInAppBrowser("Mozilla/5.0 FBAN/FBIOS")).toBe("facebook");
    expect(detectInAppBrowser("Mozilla/5.0 Safari/604.1")).toBeNull();
  });

  it("formats card growth multipliers without OoM jargon and detects key moment years", () => {
    expect(formatGrowthMultiplier(5, 39_897)).toBe("×8,000");
    expect(formatGrowthMultiplier(1, 80_000_000)).toBe("×80M");
    expect(formatGrowthMultiplier(100, 2.1e17)).toBe("×10¹⁵");
    expect(formatGrowthMultiplier(1.1e12, 1.6e14)).toBe("×145");

    const weapons = BUILTIN_TRENDS.filter(
      (t) => t.id === "weapon_power" || t.id === "global_population"
    );
    expect(findKeyMomentTick(weapons, 2_000_000)?.label).toBe("1945");
  });

  it("computes combination keys, 7-day half-life trending scores, share-rate tie-breakers, and IP dedupe", () => {
    expect(buildComboKey(["weapon_power", "global_population"], "full", "multi")).toBe(
      "global_population+weapon_power|full|multi"
    );

    const now = Date.parse("2026-11-28T00:00:00Z");
    const sevenDaysAgo = Date.parse("2026-11-21T00:00:00Z");

    const fresh = computeComboScores(
      {
        view_count: 10,
        explore_count: 2,
        studio_count: 1,
        share_count: 2,
        link_open_count: 1,
        last_seen_at: new Date(now).toISOString(),
      },
      now
    );
    // 10*1 + 2*2 + 1*3 + 2*8 + 1*5 = 38
    expect(fresh.topScore).toBe(38);
    expect(fresh.trendingScore).toBeCloseTo(38, 1);

    const weekOld = computeComboScores(
      {
        view_count: 10,
        explore_count: 2,
        studio_count: 1,
        share_count: 2,
        link_open_count: 1,
        last_seen_at: new Date(sevenDaysAgo).toISOString(),
      },
      now
    );
    expect(weekOld.topScore).toBe(38);
    expect(weekOld.trendingScore).toBeCloseTo(19, 1); // 7-day half-life!

    // Tie-breaker: identical score, higher share rate wins
    const ranked = rankCombos(
      [
        {
          combo_key: "a|full|multi",
          trend_ids: ["a"],
          time_window: "full",
          y_mode: "multi",
          story_id: null,
          view_count: 16,
          explore_count: 0,
          studio_count: 0,
          share_count: 0,
          link_open_count: 0,
          first_seen_at: new Date(now).toISOString(),
          last_seen_at: new Date(now).toISOString(),
        },
        {
          combo_key: "b|full|multi",
          trend_ids: ["b"],
          time_window: "full",
          y_mode: "multi",
          story_id: null,
          view_count: 0,
          explore_count: 0,
          studio_count: 0,
          share_count: 2,
          link_open_count: 0,
          first_seen_at: new Date(now).toISOString(),
          last_seen_at: new Date(now).toISOString(),
        },
      ],
      "top",
      now
    );
    expect(ranked[0].combo_key).toBe("b|full|multi");

    // Per-IP per-hour deduplication
    const firstHit = checkComboIpDedupeAndRateLimit("9.9.9.9", "x|full|multi", "view", now);
    const secondHit = checkComboIpDedupeAndRateLimit("9.9.9.9", "x|full|multi", "view", now + 1000);
    expect(firstHit).toEqual({ allowed: true, deduplicated: false });
    expect(secondHit).toEqual({ allowed: true, deduplicated: true });
  });

  it("assigns and persists a first-story rotation pick from visible opening stories", () => {
    const store = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };

    const first = resolveOpeningRotationStory({ storage: fakeStorage, random: () => 0.0 });
    expect(first.isNewAssignment).toBe(true);
    expect(OPENING_ROTATION_STORIES.map((s) => s.id)).toContain(first.preset.id);

    const repeat = resolveOpeningRotationStory({ storage: fakeStorage, random: () => 0.99 });
    expect(repeat.isNewAssignment).toBe(false);
    expect(repeat.preset.id).toBe(first.preset.id);
  });

  it("computes dataset-grounded lifetime statistics, Guess the Curve scores, and remix URL round-trips", () => {
    const pop = BUILTIN_TRENDS.find((t) => t.id === "global_population")!;
    const valAtBirth = interpolateTrendValueAtYbp(pop, 36); // ~1990
    expect(valAtBirth).toBeGreaterThan(3_000_000_000);
    expect(valAtBirth).toBeLessThan(8_200_000_000);

    const life = computeLifetimeSummary([pop], 1990, 2026);
    expect(life.birthYear).toBe(1990);
    expect(life.primary?.linearGrowthSharePct).toBeGreaterThan(20);
    expect(life.primary?.linearGrowthSharePct).toBeLessThan(80);
    expect(life.hook).toContain("while I was alive");

    const weapon = BUILTIN_TRENDS.find((t) => t.id === "weapon_power")!;
    const guessUnder = computeGuessScore({
      trend: weapon,
      guessPoints: [{ yearsBeforePresent: 1, value: 1e6 }],
    });
    expect(guessUnder.direction).toBe("under");
    expect(guessUnder.errorOom).toBeGreaterThan(10);
    expect(guessUnder.hook).toContain("orders of magnitude");

    const guessSpotOn = computeGuessScore({
      trend: weapon,
      guessPoints: [{ yearsBeforePresent: 1, value: 2.0e17 }],
    });
    expect(guessSpotOn.direction).toBe("spot_on");

    // Remix URL parameter round-trip
    const remixed = {
      ...getStoryPresetById("weapons")!,
      remixedFrom: "weapons",
    };
    const qs = encodeStoryQuery(remixed);
    expect(qs).toContain("rf=weapons");
    expect(decodeViewFromUrl("/", qs)?.remixedFrom).toBe("weapons");
    expect(AUTO_STORY_SCORE_THRESHOLD).toBe(30);
  });

  it("computes Phase 9 era bands, milestone glyphs, live growth rate, 3 hook styles, and poll drafts", () => {
    const l = computeLayout(960, 2, true);
    const bands = computeEraBands(0.55, l, 2_000_000);
    expect(bands.map((b) => b.id)).toEqual([
      "stone_age",
      "farming",
      "industrial",
      "digital",
    ]);

    expect(inferMilestoneGlyph("Tsar Bomba (1961)")).toBe("atom");
    expect(inferMilestoneGlyph("V-2 Rocket")).toBe("rocket");
    expect(inferMilestoneGlyph("Agriculture")).toBe("wheat");
    expect(inferMilestoneGlyph("Electric Bulb")).toBe("bulb");

    const pop = BUILTIN_TRENDS.find((t) => t.id === "global_population")!;
    const rate = computeLiveGrowthRate([pop]);
    expect(rate).not.toBeNull();
    expect(rate!.perSecond).toBeGreaterThan(1);
    expect(formatLiveGrowthLine(rate!, 30)).toContain("Since you opened this page");

    const weapons = getStoryPresetById("weapons")!;
    const variants = buildHookStyleVariants(weapons, [BUILTIN_TRENDS[0], pop]);
    expect(variants.shocking.length).toBeGreaterThan(20);
    expect(variants.optimistic.length).toBeGreaterThan(20);
    expect(variants.contrarian.length).toBeGreaterThan(20);

    const poll = buildStoryPollDraft({
      platform: "linkedin",
      activeTrends: [BUILTIN_TRENDS[0], pop],
      allTrends: [...BUILTIN_TRENDS],
      shareUrl: "https://www.hucurve.com/s/weapons",
    });
    expect(poll.pollText).toContain("Which grew faster since 1900?".toLowerCase().slice(1));
    expect(poll.pollText).toContain("A personal project by Gaspard Dessy, CEO of Portcities");
    expect(poll.replyText).toContain("https://www.hucurve.com/s/weapons");
  });

  it("handles AI Card Builder intent, milestone detection, mobile Load failed errors, auto-fit window, and saved cards", () => {
    expect(
      isAddTrendIntent(
        "User request: I want to analyse the rising cost of higher education with any interesting trend"
      )
    ).toBe(true);
    expect(
      hasResearchedMilestones(
        "* 188 ya (1838): $9,500\n* 124 ya (1902): $5,800\n* 1 ya (2025): $41,000"
      )
    ).toBe(true);

    expect(isTransientNetworkError(new Error("Load failed"))).toBe(true);
    const prodMsg = formatResearchClientError(
      new Error("Load failed"),
      "www.hucurve.com"
    );
    expect(prodMsg).not.toContain("GEMINI_API_KEY");
    expect(prodMsg).not.toContain(".env");

    const tuitionTrend = {
      id: "us_tuition",
      name: "US Private College Tuition",
      unit: "2024 USD",
      shortUnit: "$",
      description: "Tuition",
      color: "#38BDF8",
      marker: "circle" as const,
      isCustom: true,
      active: true,
      points: [
        { yearsBeforePresent: 188, timeLabel: "1838", era: "Early", milestone: "Harvard", value: 9500, note: "" },
        { yearsBeforePresent: 54, timeLabel: "1972", era: "Modern", milestone: "1972", value: 15100, note: "" },
        { yearsBeforePresent: 1, timeLabel: "Present", era: "Now", milestone: "2025", value: 43000, note: "" },
      ],
    };
    expect(chooseBestTimeWindow([tuitionTrend])).toBe("modern");

    const weapons = getStoryPresetById("weapons")!;
    const saved = saveCardDraft(weapons, []);
    expect(saved.length).toBe(1);
    expect(deleteSavedCard(saved[0].id, saved).length).toBe(0);
  });

  it("enforces Phase 10 Part D editorial tokens and calm text-in-motion reveal", () => {
    expect(EDITORIAL_TOKENS.light.bg).toBe("#FFFFFF");
    expect(EDITORIAL_TOKENS.light.textPrimary).toBe("#14161A");
    expect(EDITORIAL_TOKENS.light.textSecondary).toBe("#5B616B");
    expect(EDITORIAL_TOKENS.light.accent).toBe("#C2410C");
    expect(EDITORIAL_TOKENS.light.secondaryCurve).toBe("#A3A8AF");
    expect(EDITORIAL_TOKENS.light.dataChecked).toBe("#1F7A4D");

    // Primary curve uses accent, every other curve uses neutral grey
    expect(getCalmSeriesColor(0, "light")).toBe("#C2410C");
    expect(getCalmSeriesColor(1, "light")).toBe("#A3A8AF");
    expect(getCalmSeriesColor(2, "light")).toBe("#A3A8AF");

    const hook =
      "Weapons got 25× stronger in 2 million years. Then 3,000× in one summer.";
    const tokens = parseHookMotionTokens(hook);
    expect(tokens.some((t) => t.countUpTarget?.value === 3000)).toBe(true);
    expect(
      tokens
        .filter((t) => t.isUnderlinePhrase)
        .map((t) => t.text)
        .join(" ")
    ).toBe("in one summer.");

    // Mid-animation shows count-up and partial underline; reduced motion shows final state immediately
    const mid = computeHookMotionFrame(hook, 600, false);
    expect(mid.done).toBe(false);
    const finalReduced = computeHookMotionFrame(hook, 0, true);
    expect(finalReduced.done).toBe(true);
    expect(finalReduced.underlineProgress).toBe(1);
    expect(finalReduced.words.every((w) => w.opacity === 1 && w.translateY === 0)).toBe(true);

    const completed = computeHookMotionFrame(hook, HOOK_MOTION_MAX_MS, false);
    expect(completed.done).toBe(true);
    expect(completed.underlineProgress).toBe(1);
  });
});
