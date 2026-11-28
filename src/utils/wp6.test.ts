import { describe, expect, it } from "vitest";
import { filterTrustedSources } from "../../server/sourceQuality";
import {
  enforceCanonicalAiCardCopy,
  normalizeEditorialHook,
} from "../../server/geminiResearcher";

describe("WP6 — Trustworthy AI Cards: Source Allowlist, Canonical Growth & Sentence-Case Hooks", () => {
  it("blocks quiz/listicle sites like quiztimate.com and badges non-allowlist sources as unverified", () => {
    const filtered = filterTrustedSources([
      { title: "Quiztimate Trivia", url: "https://quiztimate.com/tallest-buildings" },
      { title: "Everything Everywhere", url: "https://everything-everywhere.com/tallest" },
      { title: "Random Architecture Blog", url: "https://some-random-blog.example/skyscrapers" },
      { title: "CTBUH Skyscraper Center", url: "https://www.ctbuh.org/tallest-buildings" },
      { title: "Our World in Data", url: "https://ourworldindata.org/grapher/population" },
    ]);

    expect(filtered.some((s) => s.url.includes("quiztimate"))).toBe(false);
    expect(filtered.some((s) => s.url.includes("everything-everywhere"))).toBe(false);

    // Trusted sources come first and have no unverified flag
    expect(filtered[0].url).toContain("ctbuh.org");
    expect(filtered[0].unverified).toBeUndefined();
    expect(filtered[1].url).toContain("ourworldindata.org");
    expect(filtered[1].unverified).toBeUndefined();

    // Outside non-blocked domain is explicitly flagged unverified
    const outside = filtered.find((s) => s.url.includes("some-random-blog.example"));
    expect(outside?.unverified).toBe(true);
  });

  it("enforces ONE canonical growth multiplier across hook, headline, and insight (no 5.6x vs ×138 vs 13,000% contradiction)", () => {
    const res = enforceCanonicalAiCardCopy({
      rawTrend: {
        name: "Tallest Human Structure",
        unit: "Meters",
        shortUnit: "m",
        description: "Height of the tallest human-built structure",
        points: [
          { yearsBeforePresent: 11500, timeLabel: "9500 BCE", era: "Neolithic", milestone: "Göbekli Tepe", value: 6, note: "" },
          { yearsBeforePresent: 4580, timeLabel: "2560 BCE", era: "Ancient", milestone: "Great Pyramid", value: 146, note: "" },
          { yearsBeforePresent: 1, timeLabel: "Present", era: "Modern", milestone: "Burj Khalifa", value: 828, note: "" },
        ],
      },
      suggestedHook: "Skyscrapers Grew 5.6x From Ancient Times To Today!",
      suggestedHeadline: "Tallest structures surged 13,000% from the pyramids to Burj Khalifa.",
      insight: "Human architecture rose 5.6x over eleven millennia.",
    });

    expect(res.canonicalMultiplier).toBe("×138");
    expect(res.suggestedHeadline).toContain("×138");
    expect(res.suggestedHeadline).not.toContain("13,000%");
    expect(res.insight).toContain("×138");
    expect(res.insight).not.toContain("5.6x");
    expect(res.suggestedHook.split(/\s+/).length).toBeLessThan(10);
    expect(res.suggestedHook).not.toContain("!");
  });

  it("normalizes hooks to concise sentence-case under 10 words while keeping acronyms", () => {
    const hook = normalizeEditorialHook(
      "Global GDP And AI Compute Skyrocketed Across The Entire Modern Industrial Era Beyond Belief!",
      "Global GDP"
    );
    const words = hook.split(/\s+/);
    expect(words.length).toBeLessThan(10);
    expect(hook).toContain("GDP");
    expect(hook).toContain("AI");
    expect(hook).not.toContain("Skyrocketed");
    expect(hook).not.toContain("!");
  });
});
