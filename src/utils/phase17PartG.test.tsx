// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StoryCarouselBar } from "../components/StoryCarouselBar";
import { BUILTIN_TRENDS } from "../data/builtinTrends";
import { STORY_PRESETS } from "../data/stories";
import type { PublicRankedItem } from "./cardMetrics";
import {
  advanceFeedToIndex,
  applyLateRankingsToFeed,
  createInitialFeedBatch,
  FEED_BATCH_SIZE,
  filterApprovedCommunityCards,
  setApprovedCommunityCards,
} from "./feedBatches";

afterEach(() => {
  cleanup();
});

describe("Phase 17 Part G: Stable endless batches of 8, no counter, unseen returning-visitor start", () => {
  it("with a fixed seed, scrolling 20 cards never mutates the current card, never shows a count, and triggers exactly two batch loads after the first", () => {
    let state = createInitialFeedBatch({
      presets: STORY_PRESETS,
      seed: 12345,
      seenMap: {},
    });

    // Initial batch is strictly 8 cards; newcomers open Weapons (when no COTW pinned)
    expect(state.loaded.length).toBe(FEED_BATCH_SIZE);
    expect(state.loaded[0].id).toBe("weapons");
    expect(state.batchLoadsAfterInitial).toBe(0);

    // Late-arriving rankings MUST NOT mutate current card or any already-loaded card
    const lateRankings: PublicRankedItem[] = [
      { id: "solar_power_price", rank: 1, pinned: true, isNewcomerSlot: false },
      { id: "reach", rank: 2, pinned: false, isNewcomerSlot: false },
      { id: "speed", rank: 3, pinned: false, isNewcomerSlot: false },
    ];
    const beforeLoadedIds = state.loaded.map((s) => s.id);
    const currentCardBefore = state.loaded[state.currentIndex].id;
    state = applyLateRankingsToFeed(state, lateRankings);
    expect(state.loaded[state.currentIndex].id).toBe(currentCardBefore);
    expect(state.loaded.map((s) => s.id)).toEqual(beforeLoadedIds);

    // Scroll through 20 cards (cards 1..20 -> indices 0..19)
    for (let idx = 0; idx < 20; idx++) {
      const targetBeforeAdvance = state.loaded[idx];
      expect(targetBeforeAdvance).toBeDefined();
      const prefixBefore = state.loaded.slice(0, idx + 1).map((s) => s.id);

      state = advanceFeedToIndex(state, idx, STORY_PRESETS);

      // Current card and every earlier card NEVER change because of loading
      expect(state.loaded[state.currentIndex].id).toBe(targetBeforeAdvance.id);
      expect(state.loaded.slice(0, idx + 1).map((s) => s.id)).toEqual(prefixBefore);

      // Batch load #1 triggers exactly when reaching card 6 (index 5)
      if (idx === 4) expect(state.batchLoadsAfterInitial).toBe(0);
      if (idx === 5) {
        expect(state.batchLoadsAfterInitial).toBe(1);
        expect(state.loaded.length).toBe(16);
      }
      // Batch load #2 triggers exactly when reaching card 14 (index 13)
      if (idx === 12) expect(state.batchLoadsAfterInitial).toBe(1);
      if (idx === 13) {
        expect(state.batchLoadsAfterInitial).toBe(2);
        expect(state.loaded.length).toBe(24);
      }
    }

    // Exactly two batch loads after the first across 20 scrolled cards
    expect(state.batchLoadsAfterInitial).toBe(2);
    expect(state.loaded.length).toBe(24);

    // Progress bar renders NO counter (e.g. "1/24") and NO dots
    const { container } = render(
      <StoryCarouselBar
        slides={state.loaded.map((s) => ({ id: s.id, label: s.shortLabel }))}
        activeIndex={state.currentIndex}
        stoppedPermanently={false}
        externalPaused={false}
        externalProgress={0.4}
        onSelectIndex={() => {}}
      />
    );
    expect(container.textContent?.trim()).toBe("");
    expect(container.querySelectorAll("button").length).toBe(0);
  });

  it("opens Curve of the Week for newcomers, an unseen card for returning visitors, and only mixes admin-approved community/AI cards into later batches", () => {
    const rankingsWithCotw: PublicRankedItem[] = [
      { id: "reach", rank: 1, pinned: true, isNewcomerSlot: false },
      { id: "weapons", rank: 2, pinned: false, isNewcomerSlot: false },
    ];
    const newcomer = createInitialFeedBatch({
      presets: STORY_PRESETS,
      rankedCards: rankingsWithCotw,
      seenMap: {},
      seed: 7,
    });
    expect(newcomer.loaded[0].id).toBe("reach");

    const returning = createInitialFeedBatch({
      presets: STORY_PRESETS,
      rankedCards: rankingsWithCotw,
      seenMap: { reach: Date.now() - 10_000, weapons: Date.now() - 5_000 },
      lastStoryId: "weapons",
      seed: 7,
    });
    expect(returning.loaded[0].id).not.toBe("reach");
    expect(returning.loaded[0].id).not.toBe("weapons");

    // Community filtering: ONLY admin-approved/featured cards enter; rejected/auto excluded; AI keeps source="ai"
    const validTrendIds = new Set(BUILTIN_TRENDS.map((t) => t.id));
    const curatedIds = new Set(STORY_PRESETS.map((s) => s.id));
    const filtered = filterApprovedCommunityCards(
      [
        {
          id: "comm_approved_ai",
          status: "approved",
          source: "ai",
          trend_ids: ["solar_pv_price", "co2_emissions"],
          story_json: { headline: "Solar fell while carbon climbed." },
        },
        {
          id: "comm_auto_unreviewed",
          status: "auto",
          source: "ai",
          trend_ids: ["solar_pv_price"],
          story_json: { headline: "Auto unreviewed card." },
        },
        {
          id: "comm_rejected",
          status: "rejected",
          source: "human",
          trend_ids: ["weapon_power"],
          story_json: { headline: "Rejected card." },
        },
      ],
      validTrendIds,
      curatedIds
    );
    expect(filtered.map((c) => c.id)).toEqual(["comm_approved_ai"]);
    expect(filtered[0].source).toBe("ai");
    expect(filtered[0].showCredit).toBe(false);

    // Approved community card appears cleanly in batch 2 without mutating batch 1
    let fed = setApprovedCommunityCards(newcomer, filtered);
    expect(fed.loaded.length).toBe(8);
    fed = advanceFeedToIndex(fed, 5, STORY_PRESETS);
    expect(fed.loaded.length).toBe(16);
    expect(
      fed.loaded.slice(8).some((c) => String(c.id) === "comm_approved_ai")
    ).toBe(true);
  });
});
