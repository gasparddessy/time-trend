// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { FEATURES } from "../config/features";

describe("Phase 17 Part A: Feature flags & minimal card screen (<= 4 controls at 375x812)", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 375,
    });
    Object.defineProperty(window, "innerHeight", {
      writable: true,
      configurable: true,
      value: 812,
    });
    window.history.replaceState(null, "", "/");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({}),
      }))
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("keeps all removed Phase 17 features behind off-by-default flags", () => {
    expect(FEATURES.communityTakes).toBe(false);
    expect(FEATURES.oneTapAiChips).toBe(false);
    expect(FEATURES.continueChip).toBe(false);
    expect(FEATURES.scaleToggleAndBadge).toBe(false);
    expect(FEATURES.legendControls).toBe(false);
    expect(FEATURES.carouselDotsAndCounter).toBe(false);
    expect(FEATURES.moreSheet).toBe(false);
    expect(FEATURES.classroomAndEmbedUi).toBe(false);
    expect(FEATURES.curveOfTheWeekBadge).toBe(false);
    expect(FEATURES.darkTheme).toBe(false);
  });

  it("renders at most 4 tappable controls in the card area at 375x812: Edit with AI, Share, Next, Sources", () => {
    render(<App />);
    const cardArea = screen.getByTestId("card-area");
    const controls = Array.from(
      cardArea.querySelectorAll('button, a, [role="button"]')
    );
    const labels = controls.map((el) => (el.textContent || "").trim());

    expect(controls.length).toBeLessThanOrEqual(4);
    expect(labels.some((t) => /Sources/i.test(t))).toBe(true);
    expect(labels.some((t) => /Edit with AI/i.test(t))).toBe(true);
    expect(labels.some((t) => /^Share$/i.test(t))).toBe(true);
    expect(labels.some((t) => /Next/i.test(t))).toBe(true);

    // Ensure hidden clutter is absent from the card area
    expect(cardArea.textContent).not.toMatch(/Improve in one tap/i);
    expect(cardArea.textContent).not.toMatch(/Curve of the Week/i);
    expect(cardArea.textContent).not.toMatch(/Log scale/i);
    expect(cardArea.textContent).not.toMatch(/Make main/i);
  });
});
