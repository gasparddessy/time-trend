// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import {
  parseMultiplierClaims,
  parseMultiplierClaimsWithMatches,
  verifyTextMultipliers,
} from "./multiplierMath";
import { buildTakeCoachResponse } from "../../server/takesEngine";
import { TakeComposerModal } from "../components/TakeComposerModal";
import { STORY_PRESETS } from "../data/stories";
import { BUILTIN_TRENDS } from "../data/builtinTrends";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("WP15.2 — Coach always shows a result & catches word-number multipliers", () => {
  it("normalises written-word multipliers ('a thousand times', 'a million times', 'ten times', 'doubled', 'halved')", () => {
    expect(parseMultiplierClaims("Stored information grew a thousand times faster than people")).toContain(1000);
    expect(parseMultiplierClaims("Output rose a million times over two centuries")).toContain(1_000_000);
    expect(parseMultiplierClaims("Speed jumped ten times in one generation")).toContain(10);
    expect(parseMultiplierClaims("Life expectancy doubled in a century")).toContain(2);
    expect(parseMultiplierClaims("Child mortality halved in thirty years")).toContain(0.5);
    expect(parseMultiplierClaims("Capacity increased hundredfold")).toContain(100);

    const detailed = parseMultiplierClaimsWithMatches(
      "Stored information grew a thousand times faster than people."
    );
    expect(detailed[0]).toEqual({ claimed: 1000, matchedText: "a thousand times" });
  });

  it("flags 'grew a thousand times faster than people' against Information data with the data figure", () => {
    const infoRatios = [1.8e21, 8e4, 2.25e16]; // stored_information (~21 OoM) vs population (~5 OoM)
    const check = verifyTextMultipliers(
      "Stored information grew a thousand times faster than people.",
      infoRatios
    );
    expect(check.ok).toBe(false);
    expect(check.mismatches[0].claimed).toBe(1000);
    expect(check.mismatches[0].matchedText).toBe("a thousand times");

    const coach = buildTakeCoachResponse({
      cardTitle: "Information",
      factLine: "Global stored information grew 10²¹× while population grew 80,000×.",
      computedRatios: infoRatios,
      draftText: "Stored information grew a thousand times faster than people.",
    });
    expect(coach.warnings.length).toBeGreaterThan(0);
    expect(coach.warnings[0]).toContain("a thousand times");
    expect(coach.suggestedFix).toBeDefined();
    expect(coach.suggestedFix?.wrongText).toBe("a thousand times");
  });

  it("shows loading state, 'Looks right ✓' on clean check, and visible error on failed check", async () => {
    const infoStory = STORY_PRESETS.find((s) => s.id === "information")!;
    const activeTrends = BUILTIN_TRENDS.filter((t) => infoStory.trendIds.includes(t.id));

    let resolveCoach!: (v: Response) => void;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((_url, init) => {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      // Initial angle load (no draftText)
      if (!body.draftText) {
        return Promise.resolve(
          new Response(JSON.stringify({ angles: [] }), { status: 200 })
        );
      }
      if (String(body.draftText).includes("trigger-error")) {
        return Promise.resolve(new Response("Server error", { status: 500 }));
      }
      return new Promise<Response>((resolve) => {
        resolveCoach = resolve;
      });
    });

    render(
      <TakeComposerModal
        open={true}
        story={infoStory}
        trends={[...BUILTIN_TRENDS]}
        activeTrends={activeTrends}
        hasPendingDataset={false}
        onTakePublished={() => {}}
        onClose={() => {}}
        onOpenTerms={() => {}}
      />
    );

    const textarea = screen.getByPlaceholderText("What does this curve make you think?");
    fireEvent.change(textarea, {
      target: { value: "Recorded knowledge outpaced human population by orders of magnitude." },
    });

    const checkBtn = screen.getByRole("button", { name: /Check & sharpen/i });
    fireEvent.click(checkBtn);

    // Loading state
    expect(screen.getByRole("button", { name: /Checking…/i })).toBeTruthy();

    // Clean result -> "Looks right ✓"
    resolveCoach(
      new Response(JSON.stringify({ warnings: [], sharpened: null }), { status: 200 })
    );
    await waitFor(() => {
      expect(screen.getByText("Looks right ✓")).toBeTruthy();
    });

    // Failed request -> explicit visible error line (never silent)
    fireEvent.change(textarea, {
      target: { value: "This draft will trigger-error from the coach endpoint." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Check & sharpen/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toMatch(/Could not check right now/i);
    });
    expect(fetchMock).toHaveBeenCalled();
  });
});
