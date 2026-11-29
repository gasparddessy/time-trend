import { describe, expect, it } from "vitest";
import { BUILTIN_TRENDS } from "../data/builtinTrends";
import { STORY_PRESETS } from "../data/stories";
import {
  buildDeterministicStoryboard,
  sanitizeStoryboardCaption,
  VALID_ANIMATION_TEMPLATES,
  type AnimationTemplateId,
} from "../../server/takeStoryboard";
import { resolveCardFooterCredit } from "./storyCardRenderer";
import {
  computeTemplateFrameOptions,
  DRAW_SPIKE_TOTAL_MS,
  VIDEO_FORMAT_DIMENSIONS,
  type VideoFormat,
} from "./videoExporter";

const LIBRARY_SUMMARY = BUILTIN_TRENDS.map((t) => ({
  id: t.id,
  name: t.name,
  unit: t.unit,
  keyYear: 1945,
  multiplierLabel: "×3,000",
  unverified: Boolean(t.isCustom),
}));

describe("WP16.1 — Every take becomes an animated card (5 templates + AI storyboard)", () => {
  it("picks a valid template and existing library trendIds for 10 diverse sample takes", () => {
    const validIds = new Set(BUILTIN_TRENDS.map((t) => t.id));
    const samples: Array<{ text: string; expectedTemplate: AnimationTemplateId }> = [
      { text: "Nothing happened for 10,000 years, then everything did.", expectedTemplate: "draw_spike" },
      { text: "My grandparents lived in a completely different world.", expectedTemplate: "then_vs_now" },
      { text: "Everyone panics about this year — zoom out and look at the century.", expectedTemplate: "zoom_out" },
      { text: "Stored information outpaced population faster than anyone noticed.", expectedTemplate: "crossover" },
      { text: "Most of this happened in my lifetime since 1988.", expectedTemplate: "you_vs_history" },
      { text: "Weapon energy jumped vertically in 1945 and politics never caught up.", expectedTemplate: "draw_spike" },
      { text: "Compared to my parents' childhood, lighting is essentially free.", expectedTemplate: "then_vs_now" },
      { text: "Step back from today's news and look at the big picture.", expectedTemplate: "zoom_out" },
      { text: "Solar beat traditional power costs before forecasters expected.", expectedTemplate: "crossover" },
      { text: "I guessed way too low when I drew my curve.", expectedTemplate: "you_vs_history" },
    ];

    for (const s of samples) {
      const plan = buildDeterministicStoryboard({
        takeText: s.text,
        cardKey: "weapons",
        storyTitle: "Weapons",
        currentTrendIds: ["weapon_yield"],
        libraryTrends: LIBRARY_SUMMARY,
        defaultKeyYear: 1945,
        factLine: "Weapon yield jumped 3,000× in 1945.",
      });
      expect(VALID_ANIMATION_TEMPLATES).toContain(plan.template);
      expect(plan.template).toBe(s.expectedTemplate);
      expect(plan.trendIds.length).toBeGreaterThanOrEqual(1);
      expect(plan.trendIds.length).toBeLessThanOrEqual(2);
      for (const id of plan.trendIds) {
        expect(validIds.has(id)).toBe(true);
      }
    }
  });

  it("includes the share link and author credit on every frame of all 5 templates across all sizes", () => {
    const story = STORY_PRESETS[0];
    const takeId = "tk_anim_42";
    const takeOverlay = {
      quote: "Our tools crossed a threshold in one summer.",
      authorName: "Claire Moreau",
      dataChecked: true,
      factLine: story.headline,
    };

    const sampleTimes = [0, 1800, 3800, 4800, DRAW_SPIKE_TOTAL_MS];
    const formats: VideoFormat[] = ["portrait", "story", "landscape"];

    for (const template of VALID_ANIMATION_TEMPLATES) {
      for (const format of formats) {
        for (const elapsedMs of sampleTimes) {
          const opts = computeTemplateFrameOptions({
            template,
            elapsedMs,
            story,
            trends: [...BUILTIN_TRENDS],
            format,
            platform: "x",
            takeOverlay,
            takeId,
            highlightYear: 1945,
            lifetimeBirthYear: template === "you_vs_history" ? 1990 : null,
          });

          expect(opts.shareUrlLabel).toBe(`hucurve.com/s/weapons?take=${takeId}`);
          expect(opts.takeOverlay?.authorName).toBe("Claire Moreau");
          expect(opts.takeOverlay?.quote).toBe(takeOverlay.quote);
          expect(opts.overrideWidth).toBe(VIDEO_FORMAT_DIMENSIONS[format].width);
          expect(opts.overrideHeight).toBe(VIDEO_FORMAT_DIMENSIONS[format].height);

          const footer = resolveCardFooterCredit({
            story,
            platform: "x",
            takeOverlay: opts.takeOverlay,
            shareUrlLabel: opts.shareUrlLabel,
          });
          expect(footer.creditText).toContain(`hucurve.com/s/weapons?take=${takeId}`);
          expect(footer.creditText).toContain("Claire Moreau");
          expect(footer.creditText).not.toContain("Gaspard");
        }
      }
    }
  });

  it("rejects any storyboard caption containing numbers absent from verified card data", () => {
    const factLine = "Weapon yield jumped 3,000× in 1945.";
    expect(sanitizeStoryboardCaption("×3,000 in 1945", factLine, 1945)).toBe("×3,000 in 1945");
    expect(sanitizeStoryboardCaption("×99,999 in 1945", factLine, 1945)).toBeUndefined();
    expect(sanitizeStoryboardCaption("Over 742 tests by 1962", factLine, 1945)).toBeUndefined();
  });

  it("animates guessMorphT smoothly from 0 to 1 for Guess personal cards in you_vs_history", () => {
    const story = STORY_PRESETS[0];
    const guessOverlay = {
      trendId: "weapon_yield",
      cutoffYbp: 300,
      errorOom: 2.5,
      direction: "under" as const,
      trueEndValue: 2e17,
      guessEndValue: 1e10,
      guessPoints: [
        { yearsBeforePresent: 300, value: 1e6 },
        { yearsBeforePresent: 1, value: 1e10 },
      ],
    };
    const early = computeTemplateFrameOptions({
      template: "you_vs_history",
      elapsedMs: 500,
      story,
      trends: [...BUILTIN_TRENDS],
      format: "portrait",
      guessOverlay,
    });
    const mid = computeTemplateFrameOptions({
      template: "you_vs_history",
      elapsedMs: 3400,
      story,
      trends: [...BUILTIN_TRENDS],
      format: "portrait",
      guessOverlay,
    });
    const end = computeTemplateFrameOptions({
      template: "you_vs_history",
      elapsedMs: DRAW_SPIKE_TOTAL_MS,
      story,
      trends: [...BUILTIN_TRENDS],
      format: "portrait",
      guessOverlay,
    });

    expect(early.guessMorphT).toBe(0);
    expect(mid.guessMorphT).toBeGreaterThan(0);
    expect(mid.guessMorphT).toBeLessThan(1);
    expect(end.guessMorphT).toBe(1);
    expect(end.shareUrlLabel).toBe("hucurve.com/s/weapons");
  });
});
