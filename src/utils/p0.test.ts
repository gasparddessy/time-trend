import { beforeEach, describe, expect, it } from "vitest";
import { BUILTIN_TRENDS } from "../data/builtinTrends";
import { STORY_PRESETS } from "../data/stories";
import { OPENING_TAKES, toCommunityTake } from "../../server/openingTakes";
import {
  buildActorKey,
  createCommunityTake,
  isHoldFirstTakeEnabled,
  likeCommunityTake,
  recordCardReaction,
  reportCommunityTake,
  resetTakesEngineMemoryForTests,
  screenTakeBeforePublish,
} from "../../server/takesEngine";
import {
  buildShareOgMetadata,
  PRESET_OG_SPECS,
  renderTakeOgPngBuffer,
} from "../../server/takeOgCard";
import { buildTakeShareUrl } from "./urlState";
import { resolveCardFooterCredit } from "./storyCardRenderer";
import {
  buildVideoFooterUrlLabel,
  computeDrawSpikeFrame,
  DRAW_SPIKE_DRAW_END_MS,
  DRAW_SPIKE_HOLD_MS,
  DRAW_SPIKE_PAUSE_END_MS,
  DRAW_SPIKE_SPIKE_END_MS,
  DRAW_SPIKE_TOTAL_MS,
} from "./videoExporter";

const NO_DB = { url: "", apiKey: "" };

describe("P0 — Opening Takes, Anti-Gaming, Rich Take Previews & Draw-and-Spike Video", () => {
  beforeEach(() => {
    resetTakesEngineMemoryForTests();
  });

  it("publishes all 8 opening takes (including Weapons wording) and unhides Compute with valid builtin data", () => {
    expect(STORY_PRESETS.map((s) => s.id)).toContain("compute");
    const computeTrend = BUILTIN_TRENDS.find((t) => t.id === "compute_per_dollar");
    expect(computeTrend).toBeDefined();
    expect(computeTrend!.points.length).toBeGreaterThanOrEqual(8);

    const weaponsOpening = OPENING_TAKES.find((t) => t.cardKey === "weapons");
    expect(weaponsOpening?.text).toBe(
      "For 2 million years our weapons barely changed. One summer changed everything."
    );
    expect(OPENING_TAKES.length).toBe(STORY_PRESETS.length);

    for (const seed of OPENING_TAKES) {
      expect(STORY_PRESETS.some((s) => s.id === seed.cardKey)).toBe(true);
      const screened = screenTakeBeforePublish({
        text: seed.text,
        authorName: seed.authorName,
        computedRatios: [7, 10, 15, 25, 26, 200, 230, 480, 3000, 4000, 8000, 200_000, 80_000_000, 1e15, 1e22, 8e22],
        hasPendingDataset: false,
      });
      expect(screened.allowed).toBe(true);
      expect(screened.status).toBe("published");
    }
  });

  it("publishes clean first takes immediately by default and only holds links/flagged takes", async () => {
    expect(isHoldFirstTakeEnabled()).toBe(false);

    const clean = await createCommunityTake({
      supabase: NO_DB,
      ip: "203.0.113.10",
      deviceId: "fresh_device",
      cardKey: "weapons",
      text: "The sharpest turn in this entire curve happened in a single summer.",
      authorName: "Clara",
      computedRatios: [25, 3000],
    });
    expect(clean.ok).toBe(true);
    expect(clean.take?.status).toBe("published");

    const withLink = await createCommunityTake({
      supabase: NO_DB,
      ip: "203.0.113.11",
      deviceId: "fresh_device_2",
      cardKey: "weapons",
      text: "Read my full breakdown at https://example.com/post right now.",
      authorName: "Spammer",
      computedRatios: [25, 3000],
    });
    expect(withLink.ok).toBe(true);
    expect(withLink.take?.status).toBe("held");
  });

  it("counts reports strictly by distinct IP and blocks rotating device IDs on likes and votes", async () => {
    const created = await createCommunityTake({
      supabase: NO_DB,
      ip: "198.51.100.1",
      cardKey: "weapons",
      text: "Weapons jumped 3,000× in five months and reshaped every alliance after 1945.",
      authorName: "Noah",
      computedRatios: [25, 3000],
    });
    const takeId = created.take!.id;

    // 3 different spoofed device IDs from the SAME IP must count as 1 report only
    const r1 = await reportCommunityTake(NO_DB, takeId, "spam", buildActorKey("198.51.100.50", "dev1"));
    const r2 = await reportCommunityTake(NO_DB, takeId, "spam", buildActorKey("198.51.100.50", "dev2"));
    const r3 = await reportCommunityTake(NO_DB, takeId, "spam", buildActorKey("198.51.100.50", "dev3"));
    expect(r1.reportCount).toBe(1);
    expect(r1.held).toBe(false);
    expect(r2.alreadyReported).toBe(true);
    expect(r2.reportCount).toBe(1);
    expect(r3.alreadyReported).toBe(true);
    expect(r3.reportCount).toBe(1);
    expect(r3.held).toBe(false);

    // 2 more DISTINCT IPs bring the count to 3 and hold the take
    const r4 = await reportCommunityTake(NO_DB, takeId, "spam", buildActorKey("198.51.100.51", "dev4"));
    expect(r4.reportCount).toBe(2);
    expect(r4.held).toBe(false);

    const r5 = await reportCommunityTake(NO_DB, takeId, "spam", buildActorKey("198.51.100.52", "dev5"));
    expect(r5.reportCount).toBe(3);
    expect(r5.held).toBe(true);

    // Rotating device IDs on the same IP cannot double-like or double-vote
    const created2 = await createCommunityTake({
      supabase: NO_DB,
      ip: "198.51.100.2",
      cardKey: "compute",
      text: "Compute per dollar rose 10²²× since 1890.",
      authorName: "Maya",
      computedRatios: [1e22, 8e22],
    });
    const like1 = await likeCommunityTake(NO_DB, created2.take!.id, buildActorKey("198.51.100.99", "devA"));
    const like2 = await likeCommunityTake(NO_DB, created2.take!.id, buildActorKey("198.51.100.99", "devB"));
    expect(like1.likes).toBe(1);
    expect(like2.deduplicated).toBe(true);
    expect(like2.likes).toBe(1);

    const vote1 = await recordCardReaction(NO_DB, "compute", "hope", buildActorKey("198.51.100.99", "devA"));
    const vote2 = await recordCardReaction(NO_DB, "compute", "worry", buildActorKey("198.51.100.99", "devB"));
    expect(vote1.total).toBe(1);
    expect(vote2.deduplicated).toBe(true);
    expect(vote2.total).toBe(1);
  });

  it("builds /s/<slug>?take=<id> URLs, rich take OG metadata without leaking owner handle, and valid 1200x630 PNGs", async () => {
    const weapons = STORY_PRESETS[0];
    const url = buildTakeShareUrl(weapons, "take_abc123");
    expect(url).toBe("https://www.hucurve.com/s/weapons?take=take_abc123");
    expect(url).not.toContain("/?s=");

    const communityTake = {
      ...toCommunityTake(OPENING_TAKES[0]),
      id: "take_abc123",
      authorName: "Claire Moreau",
      authorHandle: "clairem",
      text: "The vertical wall in 1945 is the starkest jump in all of human history.",
    };

    const meta = buildShareOgMetadata({
      slug: "weapons",
      preset: PRESET_OG_SPECS.weapons,
      take: communityTake,
    });
    expect(meta.canonicalUrl).toBe("https://www.hucurve.com/s/weapons?take=take_abc123");
    expect(meta.ogTitle).toContain("The vertical wall in 1945");
    expect(meta.ogTitle).toContain("Claire Moreau");
    expect(meta.ogTitle).not.toContain("Gaspard");
    expect(meta.ogImage).toBe("https://www.hucurve.com/api/take-og?slug=weapons&take=take_abc123");
    expect(meta.includeOwnerTwitterCreator).toBe(false);

    // Dynamic OG PNG renders real PNG bytes (0x89 0x50 0x4E 0x47)
    const bytes = renderTakeOgPngBuffer({ slug: "weapons", take: communityTake });
    expect(bytes.length).toBeGreaterThan(2000);
    expect(bytes[0]).toBe(0x89);
    expect(bytes[1]).toBe(0x50);
    expect(bytes[2]).toBe(0x4e);
    expect(bytes[3]).toBe(0x47);
  });

  it("choreographs Draw & Spike (year counter -> key-year pause -> spike -> 2s hold) and draws hucurve.com/s/<slug> with strict attribution", () => {
    expect(DRAW_SPIKE_TOTAL_MS - DRAW_SPIKE_SPIKE_END_MS).toBe(2000);
    expect(DRAW_SPIKE_HOLD_MS).toBe(2000);

    const drawing = computeDrawSpikeFrame({
      elapsedMs: 1200,
      maxYbp: 2_000_000,
      p: 0.55,
      keyYearYbp: 81,
      keyYearLabel: "1945",
    });
    expect(drawing.phase).toBe("drawing");
    expect(drawing.drawProgress).toBeGreaterThan(0.01);
    expect(drawing.drawProgress).toBeLessThan(0.88);
    expect(drawing.yearCounterLabel).toBeTruthy();
    expect(drawing.yearCounterHighlight).toBe(false);

    const pause = computeDrawSpikeFrame({
      elapsedMs: DRAW_SPIKE_DRAW_END_MS + 200,
      maxYbp: 2_000_000,
      p: 0.55,
      keyYearYbp: 81,
      keyYearLabel: "1945",
    });
    expect(pause.phase).toBe("key_year_pause");
    expect(pause.yearCounterLabel).toBe("1945");
    expect(pause.yearCounterHighlight).toBe(true);

    const spike = computeDrawSpikeFrame({
      elapsedMs: DRAW_SPIKE_PAUSE_END_MS + 450,
      maxYbp: 2_000_000,
      p: 0.55,
      keyYearYbp: 81,
      keyYearLabel: "1945",
    });
    expect(spike.phase).toBe("spike");
    expect(spike.drawProgress).toBeGreaterThan(pause.drawProgress);

    const hold = computeDrawSpikeFrame({
      elapsedMs: DRAW_SPIKE_SPIKE_END_MS + 1000,
      maxYbp: 2_000_000,
      p: 0.55,
      keyYearYbp: 81,
      keyYearLabel: "1945",
    });
    expect(hold.phase).toBe("hold");
    expect(hold.drawProgress).toBe(1);
    expect(hold.yearCounterLabel).toBeNull();

    // Permanent URL + strict attribution rules on video frames
    const weapons = STORY_PRESETS[0];
    const urlLabel = buildVideoFooterUrlLabel(weapons);
    expect(urlLabel).toBe("hucurve.com/s/weapons");

    const presetCredit = resolveCardFooterCredit({
      story: weapons,
      platform: "linkedin",
      shareUrlLabel: urlLabel,
    });
    expect(presetCredit.creditText).toBe("hucurve.com/s/weapons · by Gaspard Dessy");
    expect(presetCredit.creditText).not.toMatch(/portcities/i);

    const takeCredit = resolveCardFooterCredit({
      story: weapons,
      platform: "linkedin",
      shareUrlLabel: urlLabel,
      takeOverlay: {
        quote: "A community take",
        authorName: "Claire",
        dataChecked: false,
        factLine: weapons.headline,
      },
    });
    expect(takeCredit.creditText).toBe("hucurve.com/s/weapons · Take by Claire");
    expect(takeCredit.disclaimer).toBe("Takes are their authors' own.");
    expect(takeCredit.creditText).not.toMatch(/gaspard|portcities/i);

    const visitorCredit = resolveCardFooterCredit({
      story: { ...weapons, presetId: undefined, id: "custom_abc" },
      platform: "linkedin",
      shareUrlLabel: "hucurve.com/s/custom_abc",
    });
    expect(visitorCredit.creditText).toBe("hucurve.com/s/custom_abc");
    expect(visitorCredit.creditText).not.toMatch(/gaspard|portcities/i);
  });
});
