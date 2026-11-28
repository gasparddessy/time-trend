import { describe, expect, it } from "vitest";
import {
  buildTakeCoachResponse,
  createImprovementSuggestion,
  screenTakeBeforePublish,
  validateImprovementSubmission,
} from "../../server/takesEngine";

describe("Phase 11 — Takes, AI Coach, Moderation & Improvement Guardrails", () => {
  it("publishes clean grounded takes with Data-checked seal on verified datasets, never on pending", () => {
    const verified = screenTakeBeforePublish({
      text: "For 2 million years our weapons barely changed. One summer changed everything.",
      computedRatios: [25, 3000, 1e15],
      hasPendingDataset: false,
    });
    expect(verified.allowed).toBe(true);
    expect(verified.status).toBe("published");
    expect(verified.dataChecked).toBe(true);

    const pending = screenTakeBeforePublish({
      text: "This steep curve shows how rapidly construction technology changed.",
      computedRatios: [100],
      hasPendingDataset: true,
    });
    expect(pending.allowed).toBe(true);
    expect(pending.dataChecked).toBe(false);
  });

  it("holds abusive takes before publishing and rejects takes over 140 chars", () => {
    const abusive = screenTakeBeforePublish({
      text: "You are an idiot and everyone on this site is pathetic.",
      computedRatios: [25, 3000],
    });
    expect(abusive.allowed).toBe(false);
    expect(abusive.status).toBe("held");

    const tooLong = screenTakeBeforePublish({
      text: "a".repeat(141),
      computedRatios: [25],
    });
    expect(tooLong.allowed).toBe(false);
    expect(tooLong.status).toBe("rejected");
  });

  it("AI coach suggests 3 angles and flags wrong multipliers or overclaims", () => {
    const coach = buildTakeCoachResponse({
      cardTitle: "Weapons vs. People",
      factLine: "Weapon power grew 3,000× from March to August 1945.",
      computedRatios: [25, 3000, 1e15],
      draftText: "Weapons literally grew 500× overnight and it is 100% certain we are doomed.",
    });
    expect(coach.angles.map((a) => a.stance)).toEqual([
      "optimistic",
      "worried",
      "contrarian",
    ]);
    expect(coach.warnings.length).toBeGreaterThanOrEqual(2);
    expect(coach.warnings.some((w) => w.includes("500×"))).toBe(true);
    expect(coach.warnings.some((w) => /overclaim/i.test(w))).toBe(true);
  });

  it("refuses data corrections without an authoritative source URL", async () => {
    const noSource = validateImprovementSubmission({
      kind: "data_correction",
      suggestion: "The 1945 value should be slightly higher based on newer estimates.",
    });
    expect(noSource.ok).toBe(false);

    const blockedSource = validateImprovementSubmission({
      kind: "data_correction",
      suggestion: "The 1945 value should be slightly higher based on this quiz.",
      sourceUrl: "https://quizlet.com/12345/flashcards",
    });
    expect(blockedSource.ok).toBe(false);

    const valid = await createImprovementSuggestion({
      cardKey: "weapons",
      kind: "data_correction",
      suggestion: "Update 1945 yield reference to match Nuclear Weapon Archive table.",
      sourceUrl: "https://nuclearweaponarchive.org/Usa/Weapons/Allbombs.html",
      contributorName: "Alex",
    });
    expect(valid.ok).toBe(true);
    expect(valid.item?.status).toBe("pending");
  });
});
