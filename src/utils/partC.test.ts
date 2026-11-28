import { describe, expect, it } from "vitest";
import { BUILTIN_TRENDS } from "../data/builtinTrends";
import {
  computeBiggestJumpCutoffYbp,
  computeCrowdAverageGuess,
  computeGuessScore,
} from "./guessScoring";
import { computeLiveGrowthRate, formatLiveGrowthLine } from "./liveGrowth";

describe("Phase 10 Part C — Fixes, Guess 2.0 & Live Growth Templates", () => {
  it("Guess 2.0: casual straight-line continuation on Weapons is off by >= 5 orders of magnitude", () => {
    const weapons = BUILTIN_TRENDS.find((t) => t.id === "weapon_power")!;
    const cutoff = computeBiggestJumpCutoffYbp(weapons);
    expect(cutoff).toBeGreaterThanOrEqual(80);

    // Casual user draws a flat/modest straight line (2x growth over the hidden window)
    const preJumpVal = weapons.points.find((p) => p.yearsBeforePresent <= cutoff)?.value ?? 1e7;
    const score = computeGuessScore({
      trend: weapons,
      cutoffYbp: cutoff,
      guessPoints: [
        { yearsBeforePresent: Math.round(cutoff / 2), value: preJumpVal * 1.5 },
        { yearsBeforePresent: 1, value: preJumpVal * 2 },
      ],
    });

    expect(score.errorOom).toBeGreaterThanOrEqual(5);
    expect(score.direction).toBe("under");
    expect(score.hook).toMatch(/Off by \d+(\.\d+)? orders of magnitude/i);

    const crowd = computeCrowdAverageGuess(weapons, cutoff);
    expect(crowd.length).toBeGreaterThanOrEqual(5);
    expect(crowd[crowd.length - 1].value).toBeLessThan(score.trueEndValue);
  });

  it("formats per-dataset natural English live growth sentences (Issue #7)", () => {
    const pop = BUILTIN_TRENDS.find((t) => t.id === "global_population")!;
    const rate = computeLiveGrowthRate([pop])!;
    expect(rate).not.toBeNull();
    const line = formatLiveGrowthLine(rate, 30);
    expect(line).toContain("Earth's population grew by");

    const gdp = BUILTIN_TRENDS.find((t) => t.id === "global_gdp")!;
    const gdpRate = computeLiveGrowthRate([gdp])!;
    expect(formatLiveGrowthLine(gdpRate, 30)).toContain("world economy produced");
  });
});
