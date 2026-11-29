import { describe, expect, it } from "vitest";
import {
  computeAdminHeadlineMetrics,
  computeEntityRankings,
  MAX_TAKE_LIKES_PER_CARD,
  type DailyMetricRow,
  type EditorialControl,
  type TakeLikeSignal,
} from "../../server/rankingEngine";

function makeDailyRow(entityId: string, day: string, impression = 300): DailyMetricRow {
  return {
    entityId,
    day,
    impression,
    view_5s: 120,
    dwell_seconds: 2400,
    explore: 10,
    edit: 2,
    polish: 1,
    studio: 4,
    share_link: 6,
    share_image: 4,
    save_image: 3,
    video: 1,
    remix: 2,
    link_open: 5,
    game_played: 3,
  };
}

describe("WP16.3 — Takes count in ranking & Admin 14d per-100 headline metrics", () => {
  const nowMs = Date.parse("2026-11-29T12:00:00Z");
  const today = "2026-11-29";

  it("ranks a card with more liked takes higher than an otherwise identical card", () => {
    const entities: EditorialControl[] = [
      { entityId: "weapons", editorialRank: 1, pinned: false, hidden: false },
      { entityId: "compute", editorialRank: 2, pinned: false, hidden: false },
    ];
    const dailyRows: DailyMetricRow[] = [
      makeDailyRow("weapons", today, 400),
      makeDailyRow("compute", today, 400),
    ];
    const takeLikeSignals: TakeLikeSignal[] = Array.from({ length: 25 }, (_, i) => ({
      cardKey: "compute",
      takeId: "tk_c1",
      actorKey: `actor_${i}`,
      createdAt: "2026-11-29T08:00:00Z",
    }));

    const ranked = computeEntityRankings({
      entities,
      dailyRows,
      takeLikeSignals,
      nowMs,
    });

    expect(ranked[0].id).toBe("compute");
    expect(ranked[0].takeLikes14d).toBe(25);
    expect(ranked[1].id).toBe("weapons");
    expect(ranked[1].takeLikes14d).toBe(0);
  });

  it("deduplicates take likes per actor, decays them over 14 days, and caps per card", () => {
    const entities: EditorialControl[] = [
      { entityId: "card_a", editorialRank: 1, pinned: false, hidden: false },
      { entityId: "card_b", editorialRank: 1, pinned: false, hidden: false },
      { entityId: "card_c", editorialRank: 1, pinned: false, hidden: false },
    ];
    const dailyRows = [
      makeDailyRow("card_a", today, 300),
      makeDailyRow("card_b", today, 300),
      makeDailyRow("card_c", today, 300),
    ];

    const takeLikeSignals: TakeLikeSignal[] = [
      // card_a: 50 spam duplicate likes from ONE actor -> dedupes to 1!
      ...Array.from({ length: 50 }, () => ({
        cardKey: "card_a",
        takeId: "tk_a",
        actorKey: "same_actor",
        createdAt: "2026-11-29T09:00:00Z",
      })),
      // card_b: 5 genuine likes from 5 distinct actors, plus 1 expired like (>14d old)
      ...Array.from({ length: 5 }, (_, i) => ({
        cardKey: "card_b",
        takeId: "tk_b",
        actorKey: `actor_b_${i}`,
        createdAt: "2026-11-29T09:00:00Z",
      })),
      {
        cardKey: "card_b",
        takeId: "tk_b",
        actorKey: "old_actor",
        createdAt: "2026-11-01T09:00:00Z",
      },
      // card_c: 200 distinct actors (should be capped at MAX_TAKE_LIKES_PER_CARD)
      ...Array.from({ length: 200 }, (_, i) => ({
        cardKey: "card_c",
        takeId: "tk_c",
        actorKey: `actor_c_${i}`,
        createdAt: "2026-11-29T09:00:00Z",
      })),
    ];

    const ranked = computeEntityRankings({
      entities,
      dailyRows,
      takeLikeSignals,
      nowMs,
    });

    const a = ranked.find((r) => r.id === "card_a")!;
    const b = ranked.find((r) => r.id === "card_b")!;
    const c = ranked.find((r) => r.id === "card_c")!;

    expect(a.takeLikes14d).toBe(1);
    expect(b.takeLikes14d).toBe(5);
    expect(b.popularityScore).toBeGreaterThan(a.popularityScore);
    expect(c.takeLikes14d).toBe(200);

    // Compare capped card_c (200 likes) against exact MAX_TAKE_LIKES_PER_CARD likes -> identical popularity score
    const exactCap = computeEntityRankings({
      entities: [{ entityId: "card_c", editorialRank: 1, pinned: false, hidden: false }],
      dailyRows: [makeDailyRow("card_c", today, 300)],
      takeLikeSignals: Array.from({ length: MAX_TAKE_LIKES_PER_CARD }, (_, i) => ({
        cardKey: "card_c",
        takeId: "tk_c",
        actorKey: `cap_${i}`,
        createdAt: "2026-11-29T12:00:00Z",
      })),
      nowMs,
    })[0];
    const overCap = computeEntityRankings({
      entities: [{ entityId: "card_c", editorialRank: 1, pinned: false, hidden: false }],
      dailyRows: [makeDailyRow("card_c", today, 300)],
      takeLikeSignals: Array.from({ length: MAX_TAKE_LIKES_PER_CARD * 5 }, (_, i) => ({
        cardKey: "card_c",
        takeId: "tk_c",
        actorKey: `cap_${i}`,
        createdAt: "2026-11-29T12:00:00Z",
      })),
      nowMs,
    })[0];
    expect(overCap.popularityScore).toBe(exactCap.popularityScore);
  });

  it("computes Takes, Votes, and Shares per 100 visitors accurately for Admin", () => {
    const m = computeAdminHeadlineMetrics({
      visitors14d: 500,
      takes14d: 18,
      votes14d: 112,
      shares14d: 45,
    });
    expect(m.takesPer100Visitors).toBe(3.6);
    expect(m.votesPer100Visitors).toBe(22.4);
    expect(m.sharesPer100Visitors).toBe(9.0);

    const zero = computeAdminHeadlineMetrics({
      visitors14d: 0,
      takes14d: 5,
      votes14d: 10,
      shares14d: 2,
    });
    expect(zero.takesPer100Visitors).toBe(0);
    expect(zero.votesPer100Visitors).toBe(0);
    expect(zero.sharesPer100Visitors).toBe(0);
  });
});
