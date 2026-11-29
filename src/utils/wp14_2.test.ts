import { describe, expect, it } from "vitest";
import { STORY_PRESETS } from "../data/stories";
import {
  isStoryNew,
  selectSessionStories,
} from "./storySelection";

describe("WP14.2 — Fixed First Story for Newcomers & Unseen Selection for Returning Visitors", () => {
  it("lands two fresh visits to / on the same featured story (Curve of the Week or Weapons)", () => {
    const firstA = selectSessionStories({ seed: 101 });
    const firstB = selectSessionStories({ seed: 999 });
    expect(firstA.situation).toBe("first_visit");
    expect(firstB.situation).toBe("first_visit");
    expect(firstA.openingStory.id).toBe("weapons");
    expect(firstB.openingStory.id).toBe("weapons");
    expect(firstA.continueStory).toBeNull();

    // When admin picks a Curve of the Week (pinned + rank 1), fresh visits open on it
    const withCotw = selectSessionStories({
      rankedCards: [
        { id: "information", rank: 1, pinned: true, isNewcomerSlot: false },
        { id: "weapons", rank: 2, pinned: false, isNewcomerSlot: false },
      ],
      seed: 123,
    });
    expect(withCotw.openingStory.id).toBe("information");
  });

  it("always opens the requested story for direct /s/<slug> links with unseen stories next", () => {
    const plan = selectSessionStories({
      directSlug: "reach",
      seenMap: { weapons: Date.now() - 10_000 },
      lastStoryId: "weapons",
      seed: 7,
    });
    expect(plan.situation).toBe("direct_link");
    expect(plan.openingStory.id).toBe("reach");
    expect(plan.carouselOrder[0].id).toBe("reach");
    // Unseen stories appear before already-seen 'weapons'
    const weaponsIdx = plan.carouselOrder.findIndex((s) => s.id === "weapons");
    expect(weaponsIdx).toBe(plan.carouselOrder.length - 1);
  });

  it("opens three different unseen stories across three returning visits without jumping back to lastStoryId", () => {
    const now = Date.parse("2026-11-29T12:00:00Z");
    const seenMap: Record<string, number> = { weapons: now - 60_000 };
    const opened = new Set<string>();
    let lastStoryId = "weapons";

    for (let visit = 0; visit < 3; visit++) {
      const plan = selectSessionStories({
        seenMap: { ...seenMap },
        lastStoryId,
        nowMs: now,
        seed: 42 + visit * 17,
      });
      expect(plan.situation).toBe("returning_unseen");
      expect(plan.openingStory.id).not.toBe(lastStoryId);
      expect(seenMap[plan.openingStory.id]).toBeUndefined();
      expect(plan.continueStory?.id).toBe(lastStoryId);

      opened.add(plan.openingStory.id);
      seenMap[plan.openingStory.id] = now + visit * 5000;
      lastStoryId = plan.openingStory.id;
    }

    expect(opened.size).toBe(3);
  });

  it("marks stories added within 14 days as 'New' and treats them as unseen if seen before addedAt", () => {
    const now = Date.parse("2026-12-02T00:00:00Z");
    const compute = STORY_PRESETS.find((s) => s.id === "compute")!;
    expect(isStoryNew(compute, now)).toBe(true);
    expect(isStoryNew(compute, Date.parse("2026-12-20T00:00:00Z"))).toBe(false);

    // Even if every story had an older seen timestamp, a newly added story counts as unseen
    const oldSeen: Record<string, number> = {};
    for (const s of STORY_PRESETS) {
      oldSeen[s.id] = Date.parse("2026-11-01T00:00:00Z");
    }
    const plan = selectSessionStories({
      seenMap: oldSeen,
      lastStoryId: "weapons",
      nowMs: now,
      seed: 1,
    });
    expect(plan.situation).toBe("returning_unseen");
    expect(isStoryNew(plan.openingStory, now)).toBe(true);
  });
});
