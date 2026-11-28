import { describe, expect, it } from "vitest";
import { buildTakeCoachResponse } from "../../server/takesEngine";
import {
  applyCoachMultiplierFix,
  formatReactionSummaryLine,
  formatVoteCount,
  getVoteToTakePrompt,
  shouldShowReactionPercentages,
} from "./voteDisplay";

describe("WP5 — Vote->Take Conversion Loop, Zero Flash & Coach 1-Tap Fix", () => {
  it("shows neutral loading placeholder before API resolves (zero 50%/50% flash)", () => {
    const line = formatReactionSummaryLine({
      loaded: false,
      userReaction: "hope",
      total: 0,
      hopePct: 50,
      worryPct: 50,
      takesCount: 0,
    });
    expect(line).toBe("Loading community views…");
    expect(line).not.toContain("50%");
    expect(line).not.toContain("0 votes");
  });

  it("hides percentages under 20 votes and uses singular '1 vote' grammar", () => {
    expect(shouldShowReactionPercentages(0)).toBe(false);
    expect(shouldShowReactionPercentages(19)).toBe(false);
    expect(shouldShowReactionPercentages(20)).toBe(true);

    expect(formatVoteCount(1)).toBe("1 vote");
    expect(formatVoteCount(2)).toBe("2 votes");

    const earlyLine = formatReactionSummaryLine({
      loaded: true,
      userReaction: "hope",
      total: 1,
      hopePct: 100,
      worryPct: 0,
      takesCount: 0,
    });
    expect(earlyLine).toContain("You're one of the first to answer");
    expect(earlyLine).toContain("1 vote");
    expect(earlyLine).not.toContain("100%");

    const fullLine = formatReactionSummaryLine({
      loaded: true,
      userReaction: "worry",
      total: 25,
      hopePct: 40,
      worryPct: 60,
      takesCount: 3,
    });
    expect(fullLine).toBe("40% hope · 60% worry (25 votes) · 3 takes on this curve");
  });

  it("maps Hope/Worry vote to matching 1-tap Take Composer prompt & preselected stance", () => {
    expect(getVoteToTakePrompt("hope")).toEqual({
      label: "Why hope? Add your take →",
      stance: "optimistic",
    });
    expect(getVoteToTakePrompt("worry")).toEqual({
      label: "Why worry? Add your take →",
      stance: "worried",
    });
  });

  it("returns a 1-tap suggestedFix pill when AI Coach detects a wrong multiplier and replaces it cleanly", () => {
    const draft = "Weapons jumped 500× in a single summer in 1945.";
    const coach = buildTakeCoachResponse({
      cardTitle: "Weapons",
      factLine: "Weapon power jumped 3,000× between March and August 1945.",
      computedRatios: [25, 3000],
      draftText: draft,
    });

    expect(coach.suggestedFix).toBeDefined();
    expect(coach.suggestedFix?.rightText).toBe("3,000×");
    expect(coach.suggestedFix?.label).toBe("The data says 3,000×. Use it?");

    const fixed = applyCoachMultiplierFix(draft, coach.suggestedFix!);
    expect(fixed).toBe("Weapons jumped 3,000× in a single summer in 1945.");
  });
});
