import { describe, expect, it } from "vitest";
import { BUILTIN_TRENDS, getTimeWindow } from "../data/builtinTrends";
import { STORY_PRESETS } from "../data/stories";
import { getTrendSources } from "../data/curatedSources";
import { PRESET_OG_SPECS } from "../../server/takeOgCard";
import { OPENING_TAKES } from "../../server/openingTakes";
import { getStoryKeyYear } from "./scales";

const OPTIMISTIC_SLUGS = [
  "child_survival",
  "malaria",
  "extreme_poverty",
  "famine",
  "literacy",
] as const;

describe("Optimistic human-progress stories & full 18-card content audit", () => {
  it("exposes all 5 optimistic progress stories publicly with verified sources, OG specs, opening takes, and downward trajectories", () => {
    for (const slug of OPTIMISTIC_SLUGS) {
      const story = STORY_PRESETS.find((s) => s.id === slug);
      expect(story, `Story "${slug}" should be public in STORY_PRESETS`).toBeDefined();
      expect(story?.hidden).toBeFalsy();
      expect(PRESET_OG_SPECS[slug], `OG spec missing for "${slug}"`).toBeDefined();
      expect(
        OPENING_TAKES.find((t) => t.cardKey === slug),
        `Opening take missing for "${slug}"`
      ).toBeDefined();

      const trend = BUILTIN_TRENDS.find((t) => t.id === story!.trendIds[0]);
      expect(trend, `Trend missing for "${slug}"`).toBeDefined();
      expect(trend!.points.length).toBeGreaterThanOrEqual(8);

      // Must show a genuine major decline (at least 6x reduction in mortality, poverty, or illiteracy)
      const first = trend!.points[0].value;
      const last = trend!.points[trend!.points.length - 1].value;
      expect(first / last).toBeGreaterThanOrEqual(6);

      const sources = getTrendSources(trend!);
      expect(sources.length).toBeGreaterThanOrEqual(2);
      for (const s of sources) {
        expect(s.url).toMatch(/^https:\/\//);
      }

      const maxYbp = getTimeWindow(story!.timeWindow).maxYbp;
      const keyYear = getStoryKeyYear(trend, maxYbp, []);
      expect(keyYear).not.toBeNull();
    }
  });

  it("ensures all 18 curated stories have >= 8 rich milestone points, 100% notes, >= 2 verified sources, an OG spec, and an opening take", () => {
    expect(STORY_PRESETS.length).toBe(18);
    for (const story of STORY_PRESETS) {
      expect(PRESET_OG_SPECS[story.id], `OG spec missing for ${story.id}`).toBeDefined();
      expect(
        OPENING_TAKES.find((t) => t.cardKey === story.id),
        `Opening take missing for ${story.id}`
      ).toBeDefined();
      for (const tid of story.trendIds) {
        const trend = BUILTIN_TRENDS.find((t) => t.id === tid);
        expect(trend, `Trend ${tid} missing`).toBeDefined();
        expect(trend!.points.length).toBeGreaterThanOrEqual(8);
        for (const pt of trend!.points) {
          expect(pt.note && pt.note.trim().length > 10, `Thin note on ${tid} ${pt.timeLabel}`).toBe(true);
        }
        const sources = getTrendSources(trend!);
        expect(sources.length, `Sources missing on ${tid}`).toBeGreaterThanOrEqual(2);
      }
    }
  });
});
