import { describe, expect, it } from "vitest";
import { STORY_PRESETS, getStoryPresetById } from "../data/stories";
import {
  formatCanonicalMultiplier,
  parseMultiplierClaims,
  verifyTextMultipliers,
} from "./multiplierMath";
import {
  filterTrustedSources,
  isBlockedSourceDomain,
  isTrustedSourceDomain,
} from "../../server/sourceQuality";

describe("Phase 10 Part B — Focus & Trust", () => {
  it("uses the starting editorial order including unhidden Compute", () => {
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
    const compute = getStoryPresetById("compute");
    expect(compute?.hidden).toBeFalsy();
  });

  it("formats multipliers consistently with one rounding policy and catches mismatched claims", () => {
    expect(formatCanonicalMultiplier(25.2)).toBe("×25");
    expect(formatCanonicalMultiplier(3012)).toBe("×3,000");
    expect(formatCanonicalMultiplier(82_100)).toBe("×82,000");
    expect(formatCanonicalMultiplier(1.2e15)).toBe("×10¹⁵");

    expect(parseMultiplierClaims("Weapons got 25× stronger, then 3,000× in one summer.")).toEqual([
      25, 3000,
    ]);
    expect(parseMultiplierClaims("Light became 80 million× cheaper.")).toEqual([8e7]);

    // Consistent claim passes
    expect(
      verifyTextMultipliers("Weapons got 25× stronger, then 3,000× in one summer.", [
        24.6,
        3040,
        1e15,
      ]).ok
    ).toBe(true);

    // Contradictory claim fails (e.g. claiming 500× when data shows 25×)
    const bad = verifyTextMultipliers("Weapons got 500× stronger.", [25, 3000]);
    expect(bad.ok).toBe(false);
    expect(bad.mismatches).toHaveLength(1);
    expect(bad.mismatches[0].claimed).toBe(500);
  });

  it("blocks quiz/listicle domains and prioritizes trusted academic & statistical sources", () => {
    expect(isBlockedSourceDomain("https://quizlet.com/12345/history-cards")).toBe(true);
    expect(isBlockedSourceDomain("https://www.brainly.com/question/999")).toBe(true);
    expect(isBlockedSourceDomain("https://www.buzzfeed.com/top-10-bombs")).toBe(true);
    expect(isBlockedSourceDomain("https://www.quora.com/How-fast-is-Apollo")).toBe(true);

    expect(isTrustedSourceDomain("https://ourworldindata.org/world-population-growth")).toBe(true);
    expect(isTrustedSourceDomain("https://history.nasa.gov/ap10/speed.html")).toBe(true);
    expect(isTrustedSourceDomain("https://data.worldbank.org/indicator/NY.GDP.MKTP.CD")).toBe(true);

    const filtered = filterTrustedSources([
      { title: "Quizlet flashcards", url: "https://quizlet.com/123" },
      { title: "Some Blog", url: "https://example.org/post" },
      { title: "Our World in Data", url: "https://ourworldindata.org/energy" },
      { title: "Reddit Thread", url: "https://www.reddit.com/r/dataisbeautiful/1" },
      { title: "NASA Archive", url: "https://www.nasa.gov/apollo10" },
    ]);

    expect(filtered.map((s) => s.title)).toEqual([
      "Our World in Data",
      "NASA Archive",
      "Some Blog",
    ]);
  });
});
