import { beforeEach, describe, expect, it } from "vitest";
import { STORY_PRESETS } from "../data/stories";
import {
  resolveCardFooterCredit,
  shouldShowCardDataCheckedSeal,
} from "./storyCardRenderer";
import { findOpposingTakesPair } from "./voteDisplay";
import {
  createCommunityTake,
  createImprovementSuggestion,
  listImprovementSuggestions,
  listTakesForCard,
  moderateCommunityTake,
  moderateImprovementSuggestion,
  resetTakesEngineMemoryForTests,
} from "../../server/takesEngine";

const NO_DB = { url: "", apiKey: "" };

describe("WP11 — Split Card, Curated Data-Checked Seal & Admin Moderation Queue", () => {
  beforeEach(() => {
    resetTakesEngineMemoryForTests();
  });

  it("shows green ✓ Data-checked seal on every curated preset card, and NEVER on pending AI datasets", () => {
    for (const preset of STORY_PRESETS) {
      expect(
        shouldShowCardDataCheckedSeal({
          story: { ...preset, presetId: preset.id },
          hasPendingDataset: false,
        })
      ).toBe(true);

      expect(
        shouldShowCardDataCheckedSeal({
          story: { ...preset, presetId: preset.id },
          hasPendingDataset: true,
        })
      ).toBe(false);
    }

    // Custom AI card with pending dataset never gets Data-checked seal
    const customStory = { ...STORY_PRESETS[0], presetId: undefined };
    expect(
      shouldShowCardDataCheckedSeal({
        story: customStory,
        hasPendingDataset: true,
      })
    ).toBe(false);
  });

  it("renders Split Card attribution cleanly without Gaspard's name or handle", () => {
    const preset = { ...STORY_PRESETS[0], presetId: STORY_PRESETS[0].id };
    const { creditText, disclaimer } = resolveCardFooterCredit({
      story: preset,
      platform: "x",
      splitTakeOverlay: {
        left: { quote: "We prevented global nuclear war for 80 years.", authorName: "Nora" },
        right: { quote: "One mistake on a 3,000× jump is too many.", authorName: "David" },
        dataChecked: true,
        factLine: preset.headline,
      },
    });

    expect(creditText).toBe("hucurve.com · Two takes");
    expect(disclaimer).toBe("Takes are their authors' own.");
    expect(creditText).not.toMatch(/gaspard/i);
    expect(creditText).not.toMatch(/portcities/i);
  });

  it("selects the top Hope and Worry takes for the Two Takes split card only when both exist", () => {
    expect(
      findOpposingTakesPair([
        { id: "1", stance: "optimistic", likes: 5, text: "Hopeful", authorName: "A" },
      ])
    ).toBeNull();

    const pair = findOpposingTakesPair([
      { id: "1", stance: "optimistic", likes: 2, text: "Hope 1", authorName: "A" },
      { id: "2", stance: "optimistic", likes: 9, text: "Hope Top", authorName: "B" },
      { id: "3", stance: "worried", likes: 4, text: "Worry Top", authorName: "C" },
      { id: "4", stance: "worried", likes: 1, text: "Worry 2", authorName: "D" },
    ]);
    expect(pair?.hope.id).toBe("2");
    expect(pair?.worry.id).toBe("3");
  });

  it("supports admin take approval, Sunday highlight toggle, and improvement approval", async () => {
    const created = await createCommunityTake({
      supabase: NO_DB,
      ip: "10.1.1.1",
      deviceId: "dev_wp11",
      cardKey: "weapons",
      text: "A 3,000× jump in five months reshaped every alliance on Earth.",
      authorName: "Nora",
      stance: "optimistic",
      computedRatios: [3000],
      holdFirstTake: true,
    });
    expect(created.take?.status).toBe("held");

    // Admin approves & picks as Sunday highlight
    await moderateCommunityTake(NO_DB, created.take!.id, "published", true);
    const live = await listTakesForCard(NO_DB, "weapons");
    expect(live[0].id).toBe(created.take!.id);
    expect(live[0].featuredInCarousel).toBe(true);

    // Admin approves reader improvement
    const imp = await createImprovementSuggestion({
      supabase: NO_DB,
      cardKey: "weapons",
      kind: "data_correction",
      suggestion: "Clarify Fat Man yield estimate in kilotons.",
      sourceUrl: "https://nuclearweaponarchive.org/Usa/Weapons/Allbombs.html",
      contributorName: "Maya",
    });
    expect(imp.ok).toBe(true);
    await moderateImprovementSuggestion(NO_DB, imp.item!.id, "approved");
    const list = await listImprovementSuggestions(NO_DB);
    expect(list.find((i) => i.id === imp.item!.id)?.status).toBe("approved");
  });
});
