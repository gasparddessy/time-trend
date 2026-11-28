import { describe, expect, it } from "vitest";
import {
  clearCarouselSessionInteracted,
  hasCarouselSessionInteracted,
  markCarouselSessionInteracted,
  shouldCarouselAutoAdvance,
  type StorageLike,
} from "./carouselSession";

function makeMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe("Phase 12 WP2 — Session-Persistent Carousel Lock", () => {
  it("stops carousel for the whole session after scroll, vote, or interaction, and only restarts on Play", () => {
    const store = makeMemoryStorage();
    expect(hasCarouselSessionInteracted(store)).toBe(false);
    expect(
      shouldCarouselAutoAdvance({
        stoppedPermanently: false,
        sessionInteracted: hasCarouselSessionInteracted(store),
        userPaused: false,
        externalPaused: false,
        tabHidden: false,
        prefersReduced: false,
        slideCount: 7,
      })
    ).toBe(true);

    // Simulate scroll or vote interaction
    markCarouselSessionInteracted(store);
    expect(hasCarouselSessionInteracted(store)).toBe(true);
    expect(
      shouldCarouselAutoAdvance({
        stoppedPermanently: false,
        sessionInteracted: hasCarouselSessionInteracted(store),
        userPaused: false,
        externalPaused: false,
        tabHidden: false,
        prefersReduced: false,
        slideCount: 7,
      })
    ).toBe(false);

    // Only explicit Play button clears the session lock
    clearCarouselSessionInteracted(store);
    expect(hasCarouselSessionInteracted(store)).toBe(false);
    expect(
      shouldCarouselAutoAdvance({
        stoppedPermanently: false,
        sessionInteracted: hasCarouselSessionInteracted(store),
        userPaused: false,
        externalPaused: false,
        tabHidden: false,
        prefersReduced: false,
        slideCount: 7,
      })
    ).toBe(true);
  });
});
