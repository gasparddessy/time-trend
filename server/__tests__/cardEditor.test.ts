import { describe, expect, it } from "vitest";
import { BUILTIN_TRENDS } from "../../src/data/builtinTrends";
import { buildActiveStory, orderTrendsForStory } from "../../src/data/stories";
import {
  handleCardEditRequest,
  tryDeterministicCardEdit,
  type CardEditorState,
} from "../cardEditor";

const sampleStateWithLeakedBomb: CardEditorState = {
  activeTrends: [
    { id: "weapon_power", name: "Weapon Power", unit: "Kiloton TNT" },
    { id: "global_population", name: "Global Population", unit: "People" },
    { id: "custom_prosperity", name: "Global Human Prosperity", unit: "People" },
  ],
  heroTrendId: "weapon_power",
  hook: "The great escape from universal hardship",
  headline: "Global Human Prosperity grew 75,000×.",
  timeWindow: "full",
  yMode: "multi",
  theme: "light",
};

describe("Conversational AI Card Co-Editor (server/cardEditor)", () => {
  it("removes Weapon Power by exact name OR by colloquial alias ('bomb')", () => {
    const r1 = tryDeterministicCardEdit(
      "remove Weapon Power",
      sampleStateWithLeakedBomb,
      BUILTIN_TRENDS
    );
    expect(r1?.cardPatch?.removeTrendIds).toEqual(["weapon_power"]);
    expect(r1?.cardPatch?.heroTrendId).toBe("global_population");
    expect(r1?.cardPatch?.autoFit).toBe(true);

    const r2 = tryDeterministicCardEdit(
      "drop the bomb",
      sampleStateWithLeakedBomb,
      BUILTIN_TRENDS
    );
    expect(r2?.cardPatch?.removeTrendIds).toEqual(["weapon_power"]);
  });

  it("keeps only the requested curve and locks it as hero", () => {
    const res = tryDeterministicCardEdit(
      "only keep Global Human Prosperity",
      sampleStateWithLeakedBomb,
      BUILTIN_TRENDS
    );
    expect(res?.cardPatch?.removeTrendIds).toEqual([
      "weapon_power",
      "global_population",
    ]);
    expect(res?.cardPatch?.heroTrendId).toBe("custom_prosperity");
    expect(res?.cardPatch?.autoFit).toBe(true);
  });

  it("prevents removing the last remaining curve and guides replacement instead", () => {
    const singleState: CardEditorState = {
      activeTrends: [
        { id: "custom_prosperity", name: "Global Human Prosperity" },
      ],
      heroTrendId: "custom_prosperity",
    };
    const res = tryDeterministicCardEdit(
      "remove Global Human Prosperity",
      singleState,
      BUILTIN_TRENDS
    );
    expect(res?.cardPatch).toBeUndefined();
    expect(res?.replyText).toMatch(/at least one curve/i);
  });

  it("promotes any active curve to main orange hero", () => {
    const res = tryDeterministicCardEdit(
      "make Global Human Prosperity the main curve",
      sampleStateWithLeakedBomb,
      BUILTIN_TRENDS
    );
    expect(res?.cardPatch?.heroTrendId).toBe("custom_prosperity");
  });

  it("adds verified library curves instantaneously without web research", () => {
    const res = tryDeterministicCardEdit(
      "add Extreme Poverty",
      sampleStateWithLeakedBomb,
      BUILTIN_TRENDS
    );
    expect(res?.needsResearchFor).toBeUndefined();
    expect(res?.cardPatch?.addExistingTrendIds).toEqual(["extreme_poverty_share"]);
    expect(res?.cardPatch?.autoFit).toBe(true);

    const resMalaria = tryDeterministicCardEdit(
      "compare with malaria",
      sampleStateWithLeakedBomb,
      BUILTIN_TRENDS
    );
    expect(resMalaria?.cardPatch?.addExistingTrendIds).toEqual(["malaria_death_rate"]);
  });

  it("swaps an unwanted active curve directly for a verified library curve and preserves hero slot", () => {
    const res = tryDeterministicCardEdit(
      "replace Weapon Power with Malaria",
      sampleStateWithLeakedBomb,
      BUILTIN_TRENDS
    );
    expect(res?.cardPatch?.removeTrendIds).toEqual(["weapon_power"]);
    expect(res?.cardPatch?.addExistingTrendIds).toEqual(["malaria_death_rate"]);
    expect(res?.cardPatch?.heroTrendId).toBe("malaria_death_rate");
  });

  it("routes unknown new topics to grounded research with replacement metadata preserved", () => {
    const res = tryDeterministicCardEdit(
      "replace Weapon Power with Global Vaccination Rate",
      sampleStateWithLeakedBomb,
      BUILTIN_TRENDS
    );
    expect(res?.needsResearchFor).toEqual({
      query: "Global Vaccination Rate",
      removeIds: ["weapon_power"],
      replaceHero: true,
    });
  });

  it("handles time window, Y-axis mode, theme, and auto-fit instantaneously", async () => {
    const library = [...BUILTIN_TRENDS];
    const zoom = await handleCardEditRequest(
      { prompt: "zoom to the last 200 years", cardState: sampleStateWithLeakedBomb },
      { apiKey: "", model: "gemini-3-flash-preview", existingTrends: library }
    );
    expect(zoom.status).toBe(200);
    expect(zoom.body.cardPatch?.timeWindow).toBe("modern");

    const mode = await handleCardEditRequest(
      { prompt: "switch to relative growth", cardState: sampleStateWithLeakedBomb },
      { apiKey: "", model: "gemini-3-flash-preview", existingTrends: library }
    );
    expect(mode.body.cardPatch?.yMode).toBe("relative");

    const theme = await handleCardEditRequest(
      { prompt: "switch to dark mode", cardState: sampleStateWithLeakedBomb },
      { apiKey: "", model: "gemini-3-flash-preview", existingTrends: library }
    );
    expect(theme.body.cardPatch?.theme).toBe("dark");
  });

  it("orders explicit heroTrendId to index 0 even when weapon_power is also active", () => {
    const weapon = BUILTIN_TRENDS.find((t) => t.id === "weapon_power")!;
    const pop = BUILTIN_TRENDS.find((t) => t.id === "global_population")!;
    const malaria = BUILTIN_TRENDS.find((t) => t.id === "malaria_death_rate")!;

    const ordered = orderTrendsForStory(
      [weapon, pop, malaria],
      null,
      "malaria_death_rate"
    );
    expect(ordered[0].id).toBe("malaria_death_rate");

    const story = buildActiveStory({
      activeTrends: ordered,
      pinnedTrendIds: ["malaria_death_rate"],
      timeWindow: "modern",
      yMode: "multi",
      yRatio: 1,
      p: 0.55,
      matchedStory: null,
      heroTrendId: "malaria_death_rate",
    });
    expect(story.accentTrendId).toBe("malaria_death_rate");
    expect(story.trendIds[0]).toBe("malaria_death_rate");
  });
});
