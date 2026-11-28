import { describe, expect, it } from "vitest";
import {
  computeEntityRankings,
  isValidCardMetricEvent,
  type DailyMetricRow,
  type EditorialControl,
} from "../../server/rankingEngine";
import {
  claimSessionMetricOnce,
  clampDwellSeconds,
  MAX_DWELL_SECONDS_PER_VIEW,
} from "./cardMetrics";

function makeRow(
  entityId: string,
  day: string,
  overrides: Partial<DailyMetricRow> = {}
): DailyMetricRow {
  return {
    entityId,
    day,
    impression: 0,
    view_5s: 0,
    dwell_seconds: 0,
    explore: 0,
    edit: 0,
    polish: 0,
    studio: 0,
    share_link: 0,
    share_image: 0,
    save_image: 0,
    video: 0,
    remix: 0,
    link_open: 0,
    game_played: 0,
    ...overrides,
  };
}

describe("Phase 10 Part A — Popularity & Editorial Ranking Engine", () => {
  const fixedNow = Date.parse("2026-11-28T12:00:00Z");
  const today = "2026-11-28";

  const baseEntities: EditorialControl[] = [
    { entityId: "weapons", editorialRank: 1, pinned: false, hidden: false },
    { entityId: "information", editorialRank: 2, pinned: false, hidden: false },
    { entityId: "reach", editorialRank: 3, pinned: false, hidden: false },
    { entityId: "energy", editorialRank: 4, pinned: false, hidden: false },
    { entityId: "great_acceleration", editorialRank: 5, pinned: false, hidden: false },
    { entityId: "livestock_people", editorialRank: 6, pinned: false, hidden: false },
    { entityId: "speed", editorialRank: 7, pinned: false, hidden: false },
  ];

  it("follows editorial order exactly when there is zero traffic", () => {
    const ranked = computeEntityRankings({
      entities: baseEntities,
      dailyRows: [],
      nowMs: fixedNow,
    });
    expect(ranked.map((r) => r.id)).toEqual([
      "weapons",
      "information",
      "reach",
      "energy",
      "great_acceleration",
      "livestock_people",
      "speed",
    ]);
    expect(ranked.every((r) => !r.isNewcomerSlot)).toBe(true);
  });

  it("seeded test: a card with 5x share rate over 500 impressions rises to #1 automatically", () => {
    const rows: DailyMetricRow[] = baseEntities.map((e) =>
      e.entityId === "speed"
        ? makeRow(e.entityId, today, {
            impression: 500,
            view_5s: 320,
            dwell_seconds: 12_000,
            share_link: 75, // 15% share rate (5x baseline)
            link_open: 90,
          })
        : makeRow(e.entityId, today, {
            impression: 500,
            view_5s: 150,
            dwell_seconds: 4_000,
            share_link: 15, // 3% baseline share rate
            link_open: 10,
          })
    );

    const ranked = computeEntityRankings({
      entities: baseEntities,
      dailyRows: rows,
      nowMs: fixedNow,
    });

    expect(ranked[0].id).toBe("speed");
    expect(ranked[0].rank).toBe(1);
    expect(ranked[0].shareRate).toBeCloseTo(0.15, 3);
    expect(ranked[0].linkOpensPerShare).toBeCloseTo(1.2, 2);
  });

  it("keeps pinned items first and excludes hidden items from public rankings", () => {
    const entities: EditorialControl[] = [
      { entityId: "weapons", editorialRank: 1, pinned: false, hidden: true },
      { entityId: "information", editorialRank: 2, pinned: false, hidden: false },
      { entityId: "speed", editorialRank: 7, pinned: true, hidden: false },
    ];
    const ranked = computeEntityRankings({
      entities,
      dailyRows: [],
      nowMs: fixedNow,
    });
    expect(ranked.map((r) => r.id)).toEqual(["speed", "information"]);
    expect(ranked[0].pinned).toBe(true);
  });

  it("reserves 1 slot in every 5 for an under-shown approved newcomer when traffic exists", () => {
    const rows: DailyMetricRow[] = [
      makeRow("weapons", today, { impression: 300, view_5s: 120, share_link: 20 }),
      makeRow("information", today, { impression: 300, view_5s: 110, share_link: 18 }),
      makeRow("reach", today, { impression: 300, view_5s: 100, share_link: 16 }),
      makeRow("energy", today, { impression: 300, view_5s: 95, share_link: 15 }),
      makeRow("great_acceleration", today, { impression: 300, view_5s: 90, share_link: 14 }),
      makeRow("livestock_people", today, { impression: 300, view_5s: 85, share_link: 13 }),
      // "speed" has 0 impressions -> eligible newcomer
    ];
    const ranked = computeEntityRankings({
      entities: baseEntities,
      dailyRows: rows,
      nowMs: fixedNow,
    });
    expect(ranked[4].id).toBe("speed");
    expect(ranked[4].isNewcomerSlot).toBe(true);
  });

  it("applies 7-day half-life decay so recent engagement beats stale engagement", () => {
    const rows: DailyMetricRow[] = [
      // Weapons spiked 13 days ago, cooled down today (total 400 imp, 42 shares)
      makeRow("weapons", "2026-11-15", { impression: 200, share_link: 40 }),
      makeRow("weapons", today, { impression: 200, share_link: 2 }),
      // Reach was quiet 13 days ago, spiked today (identical total 400 imp, 42 shares)
      makeRow("reach", "2026-11-15", { impression: 200, share_link: 2 }),
      makeRow("reach", today, { impression: 200, share_link: 40 }),
    ];
    const ranked = computeEntityRankings({
      entities: [
        { entityId: "weapons", editorialRank: 1, pinned: false, hidden: false },
        { entityId: "reach", editorialRank: 2, pinned: false, hidden: false },
      ],
      dailyRows: rows,
      nowMs: fixedNow,
    });
    expect(ranked[0].id).toBe("reach");
    expect(ranked[0].popularityScore).toBeGreaterThan(ranked[1].popularityScore);
  });

  it("validates metric event names, clamps dwell to 120s, and deduplicates per session", () => {
    expect(isValidCardMetricEvent("impression")).toBe(true);
    expect(isValidCardMetricEvent("share_link")).toBe(true);
    expect(isValidCardMetricEvent("dwell_seconds")).toBe(true);
    expect(isValidCardMetricEvent("bogus_event")).toBe(false);

    expect(clampDwellSeconds(-5)).toBe(0);
    expect(clampDwellSeconds(42.4)).toBe(42);
    expect(clampDwellSeconds(999)).toBe(MAX_DWELL_SECONDS_PER_VIEW);

    expect(claimSessionMetricOnce("weapons_test_card", "impression")).toBe(true);
    expect(claimSessionMetricOnce("weapons_test_card", "impression")).toBe(false);
    expect(claimSessionMetricOnce("weapons_test_card", "view_5s")).toBe(true);
  });
});
