import { describe, expect, it } from "vitest";
import { STORY_PRESETS } from "../data/stories";
import type { ShareFormat, Story, Trend } from "../types/trend";
import { buildStoryPostDraft } from "./exporters";
import {
  buildCardTimeSpanFootnote,
  fitTakeQuoteLayout,
  resolveCardFooterCredit,
} from "./storyCardRenderer";

describe("Phase 12 WP1 — Full-Quote Take Cards, Attribution Guardrail & Real Time Span", () => {
  const quote120 =
    "We now store more knowledge in a year than all of history before 1900. The hard part is no longer knowing, it is choosing.";
  const quote200 =
    "We now store more knowledge in a single year than humanity recorded across all centuries before 1900. Our institutions were built for scarcity of information, not an ocean of it arriving every second.";
  const quote280 =
    "We now store more knowledge in a single year than humanity recorded across all centuries before 1900. Our institutions, habits, and politics were all built for an age of slow scarcity rather than an ocean of instant abundance. Learning how to choose well is the real test now.";

  it("never truncates 120-, 200-, or 280-char takes in 4:5, 9:16, or 16:9", () => {
    const formats: Array<{ fmt: ShareFormat; contentW: number; floor: number }> = [
      { fmt: "portrait", contentW: 936, floor: 30 },
      { fmt: "story", contentW: 936, floor: 34 },
      { fmt: "landscape", contentW: 1088, floor: 26 },
    ];

    for (const q of [quote120, quote200, quote280]) {
      const wrappedInput = `“${q}”`;
      for (const { fmt, contentW, floor } of formats) {
        const fitted = fitTakeQuoteLayout({
          text: wrappedInput,
          format: fmt,
          contentW,
          // Approximate Newsreader serif glyph advance (~0.52em average)
          measureAtSize: (s, sz) => s.length * sz * 0.52,
        });
        expect(fitted.fontSize).toBeGreaterThanOrEqual(floor);
        expect(fitted.lines.join(" ")).toBe(wrappedInput);
      }
    }
  });

  it("never puts Gaspard or @GaspardBelgium on community take cards, visitor cards, or their share text", () => {
    const preset = STORY_PRESETS[0];
    const visitorStory: Story = {
      ...preset,
      id: "custom_abc",
      presetId: undefined,
      showCredit: true,
    };

    const takeFooter = resolveCardFooterCredit({
      story: preset,
      platform: "x",
      takeOverlay: {
        quote: quote120,
        authorName: "Alice Martin",
        dataChecked: true,
        factLine: preset.headline,
      },
    });
    expect(takeFooter.creditText).toBe("hucurve.com · Take by Alice Martin");
    expect(takeFooter.disclaimer).toBe("Takes are their authors' own.");
    expect(takeFooter.creditText).not.toMatch(/gaspard/i);

    const visitorFooter = resolveCardFooterCredit({
      story: visitorStory,
      platform: "x",
    });
    expect(visitorFooter.creditText).toBe("hucurve.com");
    expect(visitorFooter.creditText).not.toMatch(/gaspard/i);

    // Share text for visitor cards & takes never includes Gaspard / Portcities
    const linkedinVisitor = buildStoryPostDraft({
      platform: "linkedin",
      story: visitorStory,
    });
    expect(linkedinVisitor).not.toMatch(/Gaspard|Portcities/i);

    const xTake = buildStoryPostDraft({
      platform: "x",
      story: preset,
      includeViaCredit: true,
      isTake: true,
    });
    expect(xTake).not.toMatch(/Gaspard|Portcities/i);

    // Curated preset keeps Gaspard credit as specified
    const curatedFooter = resolveCardFooterCredit({
      story: preset,
      platform: "x",
    });
    expect(curatedFooter.creditText).toContain("@GaspardBelgium");
  });

  it("builds footnote from the card's actual plotted time span instead of hardcoding 2 million years", () => {
    const shortAiTrend: Trend = {
      id: "tallest_structure",
      name: "Tallest Structure",
      unit: "m",
      shortUnit: "m",
      description: "Tallest human-built structure",
      color: "#C2410C",
      marker: "circle",
      isCustom: true,
      active: true,
      points: [
        { yearsBeforePresent: 11_500, timeLabel: "9500 BCE", era: "Neolithic", milestone: "Göbekli Tepe", value: 6, note: "" },
        { yearsBeforePresent: 1, timeLabel: "Present", era: "Modern", milestone: "Burj Khalifa", value: 828, note: "" },
      ],
    };

    expect(buildCardTimeSpanFootnote([shortAiTrend], 2_000_000)).toBe(
      "11,500 years on one fair log scale"
    );

    const deepTrend: Trend = {
      ...shortAiTrend,
      points: [
        { yearsBeforePresent: 2_000_000, timeLabel: "2M ya", era: "Paleolithic", milestone: "Hand-axe", value: 1, note: "" },
        { yearsBeforePresent: 1, timeLabel: "Present", era: "Modern", milestone: "Today", value: 1000, note: "" },
      ],
    };
    expect(buildCardTimeSpanFootnote([deepTrend], 2_000_000)).toBe(
      "2 million years of human history on one fair log scale"
    );
  });
});
