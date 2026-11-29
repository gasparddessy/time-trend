// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LogChartSVG } from "../components/LogChartSVG";
import { BUILTIN_TRENDS, getTimeWindow } from "../data/builtinTrends";
import { buildActiveStory, getStoryPresetById, orderTrendsForStory } from "../data/stories";
import { computeLayout } from "./scales";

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
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Phase 17 Part I: No pre-tap haptics, desktop chart >=60% height & clean layout", () => {
  it("never calls navigator.vibrate on load or animation", () => {
    const vibrateSpy = vi.fn();
    Object.defineProperty(navigator, "vibrate", {
      value: vibrateSpy,
      configurable: true,
    });

    const preset = getStoryPresetById("weapons")!;
    const activeTrends = orderTrendsForStory(
      BUILTIN_TRENDS.filter((t) => preset.trendIds.includes(t.id)),
      preset
    );
    const timeWin = getTimeWindow(preset.timeWindow);
    const story = buildActiveStory({
      activeTrends,
      pinnedTrendIds: preset.pinnedTrendIds,
      yOffsets: {},
      timeWindow: preset.timeWindow,
      yMode: preset.yMode,
      yRatio: 1,
      p: preset.p,
      matchedStory: preset,
      theme: "light",
      showCredit: true,
    });

    render(
      <LogChartSVG
        activeTrends={activeTrends}
        allTrends={[...BUILTIN_TRENDS]}
        yMode={preset.yMode}
        onChangeYMode={() => {}}
        pinnedTrendIds={preset.pinnedTrendIds}
        yRatio={1}
        onChangeYRatio={() => {}}
        p={preset.p}
        onChangeP={() => {}}
        timeWindow={preset.timeWindow}
        onChangeTimeWindow={() => {}}
        maxYbp={timeWin.maxYbp}
        windowLabel={timeWin.label}
        activeStory={preset}
        currentStory={story}
        yOffsets={{}}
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

    expect(vibrateSpy).not.toHaveBeenCalled();
  });

  it("sizes desktop chart to at least 60% of 1440x900 window height (>= 540px)", () => {
    const desktopLayout = computeLayout(780, 1, true, 900);
    expect(desktopLayout.height).toBeGreaterThanOrEqual(540);
    expect(desktopLayout.height).toBeLessThanOrEqual(680);

    const mobileLayout = computeLayout(343, 1, true, 812);
    expect(mobileLayout.height).toBe(330);
  });
});
