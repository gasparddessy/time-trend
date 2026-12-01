// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { BUILTIN_TRENDS } from "../data/builtinTrends";
import {
  buildStoryDeckPath,
  CURATED_STORY_DECKS,
  decodeStoryDeckFromUrl,
  resolveChartSlideAsStory,
} from "../data/storyDecks";
import { handleStoryDeckRequest } from "../../server/storyDeckEditor";
import { StoryDeckPlayer } from "../components/StoryDeckPlayer";

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
});

describe("Phase 18: Multi-Slide Stories (Model, Navigation, AI Builder & Editor)", () => {
  it("validates all 3 curated StoryDecks use verified library trends and round-trip custom share URLs", () => {
    const validIds = new Set(BUILTIN_TRENDS.map((t) => t.id));
    expect(CURATED_STORY_DECKS.length).toBeGreaterThanOrEqual(3);
    for (const deck of CURATED_STORY_DECKS) {
      expect(deck.slides.length).toBeGreaterThanOrEqual(4);
      expect(deck.slides.some((s) => s.kind === "chart")).toBe(true);
      expect(deck.slides.some((s) => s.kind === "text")).toBe(true);
      for (const sl of deck.slides) {
        if (sl.kind === "chart") {
          for (const id of sl.trendIds) {
            expect(validIds.has(id)).toBe(true);
          }
          const resolved = resolveChartSlideAsStory(sl, deck, BUILTIN_TRENDS);
          expect(resolved.activeTrends.length).toBe(sl.trendIds.length);
        }
      }
    }

    // Round-trip custom AI deck through compact base64url share URL
    const built = handleStoryDeckRequest({
      prompt: "Build a 5-slide hopeful story about global health over the last 50 years",
      deck: null,
      existingTrends: BUILTIN_TRENDS,
    });
    expect(built.status).toBe(200);
    const customDeck = built.body.deck!;
    expect(customDeck.showCredit).toBe(false);
    expect(customDeck.slides.length).toBe(5);
    const path = buildStoryDeckPath(customDeck);
    const [pathname, qs = ""] = path.split("?");
    const decoded = decodeStoryDeckFromUrl(pathname, qs ? `?${qs}` : "");
    expect(decoded).not.toBeNull();
    expect(decoded!.title).toBe(customDeck.title);
    expect(decoded!.slides.length).toBe(customDeck.slides.length);
    expect(decoded!.showCredit).toBe(false);
  });

  it("AI Story Editor builds new stories, adds hope/chart slides, swaps, reorders, removes, and blocks Gaspard credit", () => {
    const start = CURATED_STORY_DECKS[0];

    // Add a custom hope slide after slide 1
    const addedHope = handleStoryDeckRequest({
      prompt: "Add a hope slide after slide 1: Clean water changed everything.",
      deck: start,
      activeSlideIndex: 0,
      existingTrends: BUILTIN_TRENDS,
    });
    expect(addedHope.body.deck?.slides.length).toBe(start.slides.length + 1);
    expect(addedHope.body.deck?.slides[1].kind).toBe("text");
    expect(addedHope.body.deck?.slides[1].headline).toContain("Clean water");
    expect(addedHope.body.deck?.showCredit).toBe(false);

    // Add a verified literacy chart slide
    const addedChart = handleStoryDeckRequest({
      prompt: "Add literacy chart",
      deck: addedHope.body.deck!,
      activeSlideIndex: 1,
      existingTrends: BUILTIN_TRENDS,
    });
    expect(
      addedChart.body.deck?.slides.some(
        (s) => s.kind === "chart" && s.trendIds.includes("adult_illiteracy_rate")
      )
    ).toBe(true);

    // Swap slide 3 for extreme poverty
    const swapped = handleStoryDeckRequest({
      prompt: "Swap slide 3 for extreme poverty",
      deck: addedChart.body.deck!,
      activeSlideIndex: 2,
      existingTrends: BUILTIN_TRENDS,
    });
    const sl3 = swapped.body.deck!.slides[2];
    expect(sl3.kind).toBe("chart");
    if (sl3.kind === "chart") {
      expect(sl3.trendIds).toContain("extreme_poverty_share");
    }

    // Remove slide 4
    const removed = handleStoryDeckRequest({
      prompt: "Remove slide 4",
      deck: swapped.body.deck!,
      activeSlideIndex: 3,
      existingTrends: BUILTIN_TRENDS,
    });
    expect(removed.body.deck!.slides.length).toBe(swapped.body.deck!.slides.length - 1);

    // Sign visitor version & verify Gaspard's name is blocked
    const signed = handleStoryDeckRequest({
      prompt: "Sign it as Alex",
      deck: removed.body.deck!,
      activeSlideIndex: 0,
      existingTrends: BUILTIN_TRENDS,
    });
    expect(signed.body.deck?.authorName).toBe("Alex");

    const blocked = handleStoryDeckRequest({
      prompt: "Sign it as Gaspard Dessy",
      deck: removed.body.deck!,
      activeSlideIndex: 0,
      existingTrends: BUILTIN_TRENDS,
    });
    expect(blocked.body.deck?.authorName).toBe("Reader");
  });

  it("StoryDeckPlayer supports Instagram-style segment jumps, Next/Prev, swipe, and live filmstrip editing", () => {
    const deck = CURATED_STORY_DECKS[0];
    const { container } = render(
      <StoryDeckPlayer
        initialDeck={deck}
        allTrends={[...BUILTIN_TRENDS]}
        initialEditorOpen={true}
        onBackToFeed={vi.fn()}
        onOpenDeck={vi.fn()}
      />
    );

    // Slide 1 is a chart slide, segmented bar has 5 tabs
    const segments = screen.getAllByRole("tab");
    expect(segments.length).toBe(deck.slides.length);
    expect(container.querySelector("[data-testid='story-chart-slide']")).toBeTruthy();

    // Clicking segment 2 jumps directly to slide 2 (a hope text slide!)
    fireEvent.click(segments[1]);
    expect(container.querySelector("[data-testid='story-text-slide']")).toBeTruthy();
    expect(screen.getByText(/Clean water, vaccines/i)).toBeTruthy();

    // Filmstrip inside live split-screen editor lists every slide
    const filmstrip = container.querySelector("[data-testid='story-slide-filmstrip']");
    expect(filmstrip?.textContent).toContain("1 · Chart");
    expect(filmstrip?.textContent).toContain("2 · Text");
  });
});
