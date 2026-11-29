// @vitest-environment jsdom
import { render, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LogChartSVG } from "../components/LogChartSVG";
import { BUILTIN_TRENDS, getTimeWindow } from "../data/builtinTrends";
import { buildActiveStory, getStoryPresetById, orderTrendsForStory } from "../data/stories";
import {
  CARD_ANIMATION_MS,
  CARD_EXPORT_TOTAL_MS,
  computeCardTimelineFrame,
  type CardVisibleElement,
} from "./cardTimeline";
import { resolveCanvasVisibleElements } from "./storyCardRenderer";
import { computeTimelineExportFrameOptions } from "./videoExporter";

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

const SAMPLE_TIMESTAMPS_MS = [0, 1000, 2000, 3000, 4000, 6000] as const;
const SAMPLE_STORY_IDS = ["weapons", "speed", "energy"] as const;

function buildStoryFixture(storyId: string) {
  const preset = getStoryPresetById(storyId)!;
  const activeTrends = orderTrendsForStory(
    BUILTIN_TRENDS.filter((t) => preset.trendIds.includes(t.id)),
    preset
  );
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
  return { preset, activeTrends, story };
}

describe("Phase 17 Part D: Unified card animation timeline (app SVG + exported MP4/GIF)", () => {
  it("snapshots 0, 1, 2, 3, 4 and 6s for 3 stories: no label, dot, or end value ever appears before the line reaches its x-position", () => {
    for (const storyId of SAMPLE_STORY_IDS) {
      const { activeTrends, story } = buildStoryFixture(storyId);

      for (const tMs of SAMPLE_TIMESTAMPS_MS) {
        const frame = computeCardTimelineFrame({
          story,
          activeTrends,
          elapsedMs: tMs,
          reducedMotion: false,
        });

        // Strict causality: key moment dot/label NEVER visible before main line reaches keyXFrac
        if (frame.keyXFrac !== null && frame.mainDrawProgress < frame.keyXFrac) {
          expect(frame.keyMomentReached).toBe(false);
          expect(frame.keyMomentDotScale).toBe(0);
          expect(frame.keyMomentLabelOpacity).toBe(0);
          expect(frame.visibleElements).not.toContain("key_moment_dot");
          expect(frame.visibleElements).not.toContain("key_moment_label");
        }

        // Strict causality: main end dot & value NEVER visible before main line finishes (3.2s / drawProgress===1)
        if (frame.mainDrawProgress < 1) {
          expect(frame.mainEndDotVisible).toBe(false);
          expect(frame.mainEndValueVisible).toBe(false);
          expect(frame.visibleElements).not.toContain("main_end_dot");
          expect(frame.visibleElements).not.toContain("main_end_value");
        }

        // Strict causality: secondary end value NEVER visible before secondary line reaches end (4.0s)
        if (frame.hasSecondary && frame.secondaryDrawProgress < 1) {
          expect(frame.secondaryEndValueVisible).toBe(false);
          expect(frame.visibleElements).not.toContain("secondary_end_value");
        }

        // Axes fade in 0.4–0.8s with NO axis labels before 0.8s
        if (tMs < 800) {
          expect(frame.axisLabelsOpacity).toBe(0);
          expect(frame.mainCurveVisible).toBe(false);
        }

        // Legend & source line never appear before 4.0s
        if (tMs < 4000) {
          expect(frame.legendOpacity).toBe(0);
          expect(frame.sourceLineOpacity).toBe(0);
        }
      }

      // Final 6s snapshot is complete with all elements visible
      const finalFrame = computeCardTimelineFrame({
        story,
        activeTrends,
        elapsedMs: CARD_ANIMATION_MS,
        reducedMotion: false,
      });
      expect(finalFrame.completed).toBe(true);
      expect(finalFrame.progressFraction).toBe(1);
      expect(finalFrame.mainDrawProgress).toBe(1);
      expect(finalFrame.mainEndDotVisible).toBe(true);
      expect(finalFrame.mainEndValueVisible).toBe(true);
      expect(finalFrame.legendOpacity).toBe(1);
      expect(finalFrame.sourceLineOpacity).toBe(1);
      expect(finalFrame.tipYearLabel).toBeNull();
    }
  });

  it("produces the exact same visible-element list in live SVG and exported Canvas at 0, 1, 2, 3, 4 and 6s", () => {
    for (const storyId of SAMPLE_STORY_IDS) {
      const { preset, activeTrends, story } = buildStoryFixture(storyId);
      const timeWin = getTimeWindow(preset.timeWindow);

      for (const tMs of SAMPLE_TIMESTAMPS_MS) {
        // 1. Live SVG rendered elements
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
            overrideTimelineMs={tMs}
          />
        );

        const svgEls = Array.from(
          new Set(
            Array.from(container.querySelectorAll("[data-timeline-el]"))
              .map((el) => el.getAttribute("data-timeline-el"))
              .filter((v): v is CardVisibleElement => Boolean(v))
          )
        ).sort();
        unmount();

        // 2. Canvas exporter frame options at exact same timestamp
        const exportOpts = computeTimelineExportFrameOptions({
          story,
          trends: [...BUILTIN_TRENDS],
          format: "portrait",
          platform: "x",
          elapsedMs: tMs,
        });
        const canvasEls = [...resolveCanvasVisibleElements(exportOpts)].sort();

        expect(svgEls).toEqual(canvasEls);
        expect(exportOpts.shareUrlLabel).toBe(`hucurve.com/s/${storyId}`);
      }
    }
  });

  it("respects reducedMotion (final frame immediately) and adds 2s hold on export total duration", () => {
    const { activeTrends, story } = buildStoryFixture("weapons");
    const reduced = computeCardTimelineFrame({
      story,
      activeTrends,
      elapsedMs: 0,
      reducedMotion: true,
    });
    expect(reduced.completed).toBe(true);
    expect(reduced.mainDrawProgress).toBe(1);
    expect(reduced.keyMomentReached).toBe(true);
    expect(reduced.legendOpacity).toBe(1);
    expect(CARD_EXPORT_TOTAL_MS).toBe(CARD_ANIMATION_MS + 2000);
  });
});
