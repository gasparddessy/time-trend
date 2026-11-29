// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LogChartSVG } from "../components/LogChartSVG";
import { WhyPage } from "../components/StaticPages";
import { BUILTIN_TRENDS, getTimeWindow } from "../data/builtinTrends";
import { buildActiveStory, getStoryPresetById, orderTrendsForStory } from "../data/stories";
import {
  formatRelativeMultiplierTick,
  formatTickPower,
  formatValueHuman,
} from "./formatters";

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  (globalThis as unknown as { ResizeObserver: typeof MockResizeObserver }).ResizeObserver =
    MockResizeObserver;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      json: async () => ({}),
    }))
  );
  Object.defineProperty(window, "innerWidth", { writable: true, configurable: true, value: 375 });
  Object.defineProperty(window, "innerHeight", { writable: true, configurable: true, value: 812 });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const FORBIDDEN_JARGON = [
  /Log scale/i,
  /Orders of Magnitude/i,
  /Log time/i,
  /Linear years/i,
  /\bMAIN\b/,
];

describe("Phase 17 Part F: No jargon, plain Y-axis ticks, no unnecessary text", () => {
  it("formats plain Y-axis multipliers and word-units up to 10^18, keeping powers of ten only above 10^18", () => {
    expect(formatRelativeMultiplierTick(0)).toBe("×1");
    expect(formatRelativeMultiplierTick(1)).toBe("×10");
    expect(formatRelativeMultiplierTick(3)).toBe("×1,000");
    expect(formatRelativeMultiplierTick(6)).toBe("×1M");
    expect(formatRelativeMultiplierTick(9)).toBe("×1B");
    expect(formatRelativeMultiplierTick(12)).toBe("×1T");
    expect(formatRelativeMultiplierTick(15)).toBe("×1,000T");
    expect(formatRelativeMultiplierTick(19)).toBe("×10¹⁹");

    expect(formatTickPower(0, "km")).toBe("1 km");
    expect(formatTickPower(3, "km")).toBe("1,000 km");
    expect(formatTickPower(6, "km")).toBe("1M km");
    expect(formatTickPower(17, "J")).toBe("100,000T J");
    expect(formatTickPower(19, "bits")).toBe("10¹⁹ bits");
    expect(formatValueHuman(2.1e17, "J")).toBe("210,000T J");
  });

  it("renders zero forbidden jargon strings across card screens (multi-curve, relative, linear, and deep-time)", () => {
    const storyIds = [
      "weapons",
      "information",
      "energy",
      "reach",
      "extreme_poverty",
      "ai_math_proofs",
    ];
    for (const id of storyIds) {
      const preset = getStoryPresetById(id)!;
      const activeTrends = orderTrendsForStory(
        BUILTIN_TRENDS.filter((t) => preset.trendIds.includes(t.id)),
        preset
      );
      const timeWin = getTimeWindow(preset.timeWindow);
      const story = buildActiveStory({
        activeTrends,
        pinnedTrendIds: preset.pinnedTrendIds,
        yOffsets: preset.yOffsets ?? {},
        timeWindow: preset.timeWindow,
        yMode: preset.yMode,
        yRatio: preset.yRatio ?? 1,
        p: preset.p,
        matchedStory: preset,
        theme: "light",
        showCredit: true,
      });

      const { container, unmount } = render(
        <LogChartSVG
          activeTrends={activeTrends}
          allTrends={[...BUILTIN_TRENDS]}
          yMode={preset.yMode}
          onChangeYMode={() => {}}
          pinnedTrendIds={preset.pinnedTrendIds}
          yRatio={preset.yRatio ?? 1}
          onChangeYRatio={() => {}}
          p={preset.p}
          onChangeP={() => {}}
          timeWindow={preset.timeWindow}
          onChangeTimeWindow={() => {}}
          maxYbp={timeWin.maxYbp}
          windowLabel={timeWin.label}
          activeStory={preset}
          currentStory={story}
          yOffsets={preset.yOffsets ?? {}}
          isAutoFit={true}
          onSelectStory={() => {}}
          onApplyAutoFit={() => {}}
          onTogglePinScale={() => {}}
          onShiftTrendOffset={() => {}}
          onChangeHook={() => {}}
          onChangeHeadline={() => {}}
          onChangeTheme={() => {}}
          onChangeShowCredit={() => {}}
          onCompareWithTrend={() => {}}
          overrideTimelineMs={6000}
        />
      );

      const text = container.textContent ?? "";
      for (const re of FORBIDDEN_JARGON) {
        expect(text, `Found forbidden jargon ${re} on story "${id}"`).not.toMatch(re);
      }
      unmount();
    }
  });

  it("explains the log scale once in Why Humanity Curve", () => {
    const { container } = render(<WhyPage onBack={() => {}} />);
    expect(container.textContent).toMatch(/multiplies by 10/i);
    expect(container.textContent).toMatch(/make it a normal chart/i);
  });
});
