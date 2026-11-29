import { beforeEach, describe, expect, it } from "vitest";
import {
  createImprovementSuggestion,
  listApprovedContributorsForCard,
  moderateImprovementSuggestion,
  resetTakesEngineMemoryForTests,
  sanitizeContributorName,
} from "../../server/takesEngine";

const NO_SUPABASE = { url: "", apiKey: "" };

describe("WP15.4 — 'Improved by <Name>' contributor credit", () => {
  beforeEach(() => {
    resetTakesEngineMemoryForTests();
  });

  it("sanitizes contributor names (strips links, handles, emails) and never credits Gaspard", () => {
    expect(sanitizeContributorName("Ana Silva")).toBe("Ana Silva");
    expect(sanitizeContributorName("Tom @tomhandle https://spam.com")).toBe("Tom");
    expect(sanitizeContributorName("https://evil.com")).toBeNull();
    expect(sanitizeContributorName("@someone")).toBeNull();
    expect(sanitizeContributorName("user@example.com")).toBeNull();
    expect(sanitizeContributorName("Gaspard Dessy")).toBeNull();
    expect(sanitizeContributorName("Gaspard")).toBeNull();
    expect(sanitizeContributorName("Portcities")).toBeNull();
    expect(sanitizeContributorName("Reader")).toBeNull();
  });

  it("returns only approved, sanitized, deduplicated contributors for a card", async () => {
    const s1 = await createImprovementSuggestion({
      supabase: NO_SUPABASE,
      cardKey: "weapons",
      kind: "data_correction",
      suggestion: "Clarify Trinity yield date in 1945.",
      sourceUrl: "https://nuclearweaponarchive.org/Usa/Tests/Trinity.html",
      contributorName: "Ana",
    });
    const s2 = await createImprovementSuggestion({
      supabase: NO_SUPABASE,
      cardKey: "weapons",
      kind: "hook",
      suggestion: "Tighten subtitle phrasing.",
      contributorName: "Tom @tomx",
    });
    const s3 = await createImprovementSuggestion({
      supabase: NO_SUPABASE,
      cardKey: "weapons",
      kind: "data_correction",
      suggestion: "Unapproved suggestion",
      sourceUrl: "https://ourworldindata.org/nuclear-weapons",
      contributorName: "Pending Person",
    });
    const s4 = await createImprovementSuggestion({
      supabase: NO_SUPABASE,
      cardKey: "weapons",
      kind: "hook",
      suggestion: "Another note",
      contributorName: "Gaspard Dessy",
    });

    // Nothing approved yet
    expect(await listApprovedContributorsForCard(NO_SUPABASE, "weapons")).toEqual([]);

    // Approve Ana, Tom, and Gaspard (Gaspard must never appear as contributor)
    await moderateImprovementSuggestion(NO_SUPABASE, s1.item!.id, "approved");
    await moderateImprovementSuggestion(NO_SUPABASE, s2.item!.id, "approved");
    await moderateImprovementSuggestion(NO_SUPABASE, s4.item!.id, "approved");
    // Leave s3 pending

    const names = await listApprovedContributorsForCard(NO_SUPABASE, "weapons");
    expect(names).toEqual(["Ana", "Tom"]);
    expect(s3.item?.status).toBe("pending");
  });
});
