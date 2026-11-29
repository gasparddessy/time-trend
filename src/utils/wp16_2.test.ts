import { beforeEach, describe, expect, it } from "vitest";
import {
  createCommunityTake,
  listFeaturedCommunityTakes,
  moderateCommunityTake,
  resetTakesEngineMemoryForTests,
} from "../../server/takesEngine";
import { STORY_PRESETS } from "../data/stories";
import { resolveFeaturedStory } from "./storySelection";

const NO_SUPABASE = { url: "", apiKey: "" };

describe("WP16.2 — Curve of the Week & admin-approved featured takes", () => {
  beforeEach(() => {
    resetTakesEngineMemoryForTests();
  });

  it("never promotes unapproved or held takes; only admin-featured published takes appear", async () => {
    const t1 = await createCommunityTake({
      supabase: NO_SUPABASE,
      cardKey: "weapons",
      text: "The 1945 cliff is the real boundary between ancient and modern politics.",
      authorName: "Claire Moreau",
      computedRatios: [3000],
      ip: "198.51.100.1",
    });
    const t2 = await createCommunityTake({
      supabase: NO_SUPABASE,
      cardKey: "compute",
      text: "Check out https://spam.example for compute charts!",
      authorName: "Spammer",
      computedRatios: [1e15],
      ip: "198.51.100.2",
    });

    expect(t1.take?.status).toBe("published");
    expect(t2.take?.status).toBe("held");

    // Before admin approval: ZERO featured takes
    expect(await listFeaturedCommunityTakes(NO_SUPABASE)).toEqual([]);

    // Admin approves t1 as featured in carousel
    await moderateCommunityTake(NO_SUPABASE, t1.take!.id, "published", true);
    // Even if someone toggled featured on a held take, status !== "published" blocks it
    await moderateCommunityTake(NO_SUPABASE, t2.take!.id, "held", true);

    const featured = await listFeaturedCommunityTakes(NO_SUPABASE);
    expect(featured).toHaveLength(1);
    expect(featured[0].id).toBe(t1.take!.id);
    expect(featured[0].authorName).toBe("Claire Moreau");
    expect(featured[0].featuredInCarousel).toBe(true);
  });

  it("resolves admin-picked Curve of the Week (pinned rank 1) without opening admin", () => {
    const picked = resolveFeaturedStory(STORY_PRESETS, [
      { id: "compute", rank: 1, pinned: true, isNewcomerSlot: false },
      { id: "weapons", rank: 2, pinned: false, isNewcomerSlot: false },
    ]);
    expect(picked.id).toBe("compute");

    const fallback = resolveFeaturedStory(STORY_PRESETS, []);
    expect(fallback.id).toBe("weapons");
  });
});
