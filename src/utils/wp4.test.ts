import { beforeEach, describe, expect, it } from "vitest";
import {
  buildActorKey,
  createCommunityTake,
  likeCommunityTake,
  listTakesForCard,
  moderateCommunityTake,
  recordCardReaction,
  reportCommunityTake,
  resetTakesEngineMemoryForTests,
  screenTakeBeforePublish,
} from "../../server/takesEngine";
import {
  computeEntityRankings,
  toPublicRankingSummary,
} from "../../server/rankingEngine";

const NO_DB = { url: "", apiKey: "" };

describe("WP4 — Take Safety, Rate Limits, Seal Accuracy & Private Metrics", () => {
  beforeEach(() => {
    resetTakesEngineMemoryForTests();
  });

  it("holds a take only on the 3rd distinct device/IP report (reports 1-2 keep it published)", async () => {
    const created = await createCommunityTake({
      supabase: NO_DB,
      ip: "10.0.0.1",
      cardKey: "weapons",
      text: "Weapon power jumped 3,000× in five months and changed diplomacy forever.",
      authorName: "Elena",
      computedRatios: [25, 3000],
      holdFirstTake: false,
    });
    expect(created.ok).toBe(true);
    const id = created.take!.id;

    // Report 1 from device A — still published
    const r1 = await reportCommunityTake(NO_DB, id, "spam", "10.0.0.2|devA");
    expect(r1.ok).toBe(true);
    expect(r1.held).toBe(false);
    expect(r1.reportCount).toBe(1);
    expect((await listTakesForCard(NO_DB, "weapons")).some((t) => t.id === id)).toBe(true);

    // Duplicate report from device A does NOT increment count
    const r1Dup = await reportCommunityTake(NO_DB, id, "spam", "10.0.0.2|devA");
    expect(r1Dup.alreadyReported).toBe(true);
    expect(r1Dup.reportCount).toBe(1);

    // Report 2 from device B — still published
    const r2 = await reportCommunityTake(NO_DB, id, "off-topic", "10.0.0.3|devB");
    expect(r2.held).toBe(false);
    expect(r2.reportCount).toBe(2);
    expect((await listTakesForCard(NO_DB, "weapons")).some((t) => t.id === id)).toBe(true);

    // Report 3 from device C — now held & removed from public list
    const r3 = await reportCommunityTake(NO_DB, id, "abuse", "10.0.0.4|devC");
    expect(r3.held).toBe(true);
    expect(r3.reportCount).toBe(3);
    expect((await listTakesForCard(NO_DB, "weapons")).some((t) => t.id === id)).toBe(false);
  });

  it("blocks URLs, emails, @mentions, and phone numbers in text and display names, while allowing real chart numbers", () => {
    const withUrl = screenTakeBeforePublish({
      text: "Check out https://spam-site.com for more wild graphs!",
      computedRatios: [3000],
    });
    expect(withUrl.status).toBe("held");

    const withDomainInName = screenTakeBeforePublish({
      text: "This curve climbed 3,000× in a single summer.",
      authorName: "promo-deals.io",
      computedRatios: [3000],
    });
    expect(withDomainInName.status).toBe("held");

    const withEmail = screenTakeBeforePublish({
      text: "Email me at spammer@example.org for consulting.",
      computedRatios: [3000],
    });
    expect(withEmail.status).toBe("held");

    const withMention = screenTakeBeforePublish({
      text: "Hey @someone look at this steep curve!",
      computedRatios: [3000],
    });
    expect(withMention.status).toBe("held");

    const withPhone = screenTakeBeforePublish({
      text: "Call +1 415-555-0199 right now for free advice.",
      computedRatios: [3000],
    });
    expect(withPhone.status).toBe("held");

    // Legitimate large chart numbers & year ranges must NOT false-positive as phone numbers
    const validNumbers = screenTakeBeforePublish({
      text: "Between 1945 and 2025, energy output jumped across 10,000,000 households.",
      authorName: "Marie",
      computedRatios: [3000],
    });
    expect(validNumbers.allowed).toBe(true);
    expect(validNumbers.status).toBe("published");
  });

  it("grants Data-checked seal ONLY when take contains >= 1 number and dataset is verified", () => {
    const noNumberTake = screenTakeBeforePublish({
      text: "Our institutions evolved for the flat part of history, not the vertical cliff.",
      computedRatios: [25, 3000],
      hasPendingDataset: false,
    });
    expect(noNumberTake.allowed).toBe(true);
    expect(noNumberTake.dataChecked).toBe(false);

    const verifiedNumberTake = screenTakeBeforePublish({
      text: "Jumping 3,000× in five months outpaced every treaty we had.",
      computedRatios: [25, 3000],
      hasPendingDataset: false,
    });
    expect(verifiedNumberTake.allowed).toBe(true);
    expect(verifiedNumberTake.dataChecked).toBe(true);

    const pendingNumberTake = screenTakeBeforePublish({
      text: "Jumping 3,000× in five months outpaced every treaty we had.",
      computedRatios: [25, 3000],
      hasPendingDataset: true,
    });
    expect(pendingNumberTake.allowed).toBe(true);
    expect(pendingNumberTake.dataChecked).toBe(false);
  });

  it("holds a device's first take when HOLD_FIRST_TAKE_FOR_REVIEW is enabled and trusts device after admin approval", async () => {
    const first = await createCommunityTake({
      supabase: NO_DB,
      ip: "10.0.0.9",
      deviceId: "dev_new_1",
      cardKey: "information",
      text: "Humanity grew stored information across 5,000 years of writing.",
      authorName: "Sam",
      computedRatios: [1e15],
      holdFirstTake: true,
    });
    expect(first.ok).toBe(true);
    expect(first.take?.status).toBe("held");

    // Admin approves first take -> device is now trusted
    await moderateCommunityTake(NO_DB, first.take!.id, "published");

    const second = await createCommunityTake({
      supabase: NO_DB,
      ip: "10.0.0.9",
      deviceId: "dev_new_1",
      cardKey: "information",
      text: "Now every smartphone holds more text than Alexandria's library.",
      authorName: "Sam",
      computedRatios: [1e15],
      holdFirstTake: true,
    });
    expect(second.ok).toBe(true);
    expect(second.take?.status).toBe("published");
  });

  it("deduplicates likes and reactions per device/IP (100 likes from 1 device count as 1)", async () => {
    const created = await createCommunityTake({
      supabase: NO_DB,
      ip: "10.0.0.10",
      cardKey: "energy",
      text: "Artificial light multiplied 82,000× in two centuries.",
      authorName: "Claire",
      computedRatios: [82000],
      holdFirstTake: false,
    });
    const takeId = created.take!.id;
    const actor = buildActorKey("10.0.0.22", "dev_spammer");

    let lastLikes = 0;
    for (let i = 0; i < 100; i++) {
      const r = await likeCommunityTake(NO_DB, takeId, actor);
      if (typeof r.likes === "number") lastLikes = r.likes;
    }
    expect(lastLikes).toBe(1);

    // Same for reactions: 100 votes from 1 device count as 1
    let totalVotes = 0;
    for (let i = 0; i < 100; i++) {
      const summary = await recordCardReaction(NO_DB, "energy", "hope", actor);
      totalVotes = summary.total;
    }
    expect(totalVotes).toBe(1);
  });

  it("strips private traffic/dwell/share/sparkline metrics from public rankings payload", () => {
    const today = new Date().toISOString().slice(0, 10);
    const ranked = computeEntityRankings({
      entities: [
        { entityId: "weapons", editorialRank: 1, pinned: true, hidden: false },
        { entityId: "information", editorialRank: 2, pinned: false, hidden: false },
      ],
      dailyRows: [
        {
          entityId: "weapons",
          day: today,
          impression: 120,
          view_5s: 80,
          dwell_seconds: 2400,
          explore: 10,
          edit: 2,
          polish: 1,
          studio: 3,
          share_link: 12,
          share_image: 6,
          save_image: 4,
          video: 1,
          remix: 2,
          link_open: 25,
          game_played: 5,
        },
      ],
    });

    const pub = ranked.map(toPublicRankingSummary);
    expect(Object.keys(pub[0]).sort()).toEqual([
      "id",
      "isNewcomerSlot",
      "pinned",
      "rank",
    ]);
    expect((pub[0] as unknown as Record<string, unknown>).impressions14d).toBeUndefined();
    expect((pub[0] as unknown as Record<string, unknown>).avgDwellSeconds).toBeUndefined();
    expect((pub[0] as unknown as Record<string, unknown>).shareRate).toBeUndefined();
    expect((pub[0] as unknown as Record<string, unknown>).sparkline).toBeUndefined();
  });
});
