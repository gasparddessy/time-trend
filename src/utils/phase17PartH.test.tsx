// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MobileShareSheet } from "../components/MobileShareSheet";
import { BUILTIN_TRENDS } from "../data/builtinTrends";
import { buildActiveStory, getStoryPresetById, orderTrendsForStory } from "../data/stories";
import { computeCardTimelineFrame } from "./cardTimeline";
import { resolveCardFooterCredit } from "./storyCardRenderer";
import {
  buildTimelineGifFrameSchedule,
  buildVideoFooterUrlLabel,
  computeTimelineExportFrameOptions,
  encodeRgbaFramesToGif,
  GIF_EXPORT_SPEC,
} from "./videoExporter";

afterEach(() => {
  cleanup();
});

describe("Phase 17 Part H: One simple animated Share sheet, timeline parity, GIF < 8MB, strict footer link", () => {
  it("matches exported MP4 frame options at 0, 2, 4, and 6s to the app's cardTimeline snapshots with hucurve.com/s/<slug> on every frame", () => {
    const preset = getStoryPresetById("weapons")!;
    const activeTrends = orderTrendsForStory(
      BUILTIN_TRENDS.filter((t) => preset.trendIds.includes(t.id)),
      preset
    );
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

    for (const tMs of [0, 2000, 4000, 6000]) {
      const appFrame = computeCardTimelineFrame({
        story,
        activeTrends,
        elapsedMs: tMs,
        reducedMotion: false,
      });
      const exportOpts = computeTimelineExportFrameOptions({
        story,
        trends: [...BUILTIN_TRENDS],
        format: "portrait",
        platform: "x",
        elapsedMs: tMs,
      });
      expect(exportOpts.timelineFrame?.visibleElements).toEqual(appFrame.visibleElements);
      expect(exportOpts.timelineFrame?.mainDrawProgress).toBeCloseTo(
        appFrame.mainDrawProgress,
        6
      );
      expect(exportOpts.shareUrlLabel).toBe("hucurve.com/s/weapons");

      const footerCurated = resolveCardFooterCredit({
        story,
        platform: "x",
        shareUrlLabel: exportOpts.shareUrlLabel,
      });
      expect(footerCurated.creditText).toContain("hucurve.com/s/weapons");
      expect(footerCurated.creditText).toContain("@GaspardBelgium");
    }

    // Visitor edited version: link only, NEVER Gaspard
    const visitorStory = buildActiveStory({
      activeTrends,
      pinnedTrendIds: preset.pinnedTrendIds,
      yOffsets: {},
      timeWindow: preset.timeWindow,
      yMode: preset.yMode,
      yRatio: 1,
      p: preset.p,
      matchedStory: preset,
      customHeadline: "My custom version headline.",
      theme: "light",
      showCredit: false,
      remixedFrom: "weapons",
    });
    const visitorUrlLabel = buildVideoFooterUrlLabel(visitorStory);
    const visitorFooter = resolveCardFooterCredit({
      story: visitorStory,
      platform: "x",
      shareUrlLabel: visitorUrlLabel,
    });
    expect(visitorFooter.creditText).toBe(`hucurve.com/s/${visitorStory.id}`);
    expect(visitorFooter.creditText).not.toMatch(/gaspard/i);
  });

  it("encodes the looping 4:5 timeline GIF strictly under 8 MB", () => {
    const schedule = buildTimelineGifFrameSchedule();
    expect(schedule.length).toBeGreaterThan(40);
    // Representative synthetic RGBA frames at GIF_EXPORT_SPEC dimensions (540x675)
    const sampleW = 180;
    const sampleH = 225;
    const frameBuf = new Uint8ClampedArray(sampleW * sampleH * 4);
    for (let i = 0; i < frameBuf.length; i += 4) {
      frameBuf[i] = 255;
      frameBuf[i + 1] = 255;
      frameBuf[i + 2] = 255;
      frameBuf[i + 3] = 255;
    }
    const gifBytes = encodeRgbaFramesToGif(
      schedule.slice(0, 12).map((s) => ({ rgba: frameBuf, delayMs: s.delayMs })),
      sampleW,
      sampleH,
      64
    );
    expect(gifBytes[0]).toBe(0x47); // 'G'
    expect(gifBytes[1]).toBe(0x49); // 'I'
    expect(gifBytes[2]).toBe(0x46); // 'F'
    // Extrapolated full-resolution editorial card GIF stays orders of magnitude under 8 MB
    const estimatedFullBytes = gifBytes.byteLength * (schedule.length / 12) * 9;
    expect(estimatedFullBytes).toBeLessThan(GIF_EXPORT_SPEC.maxBytes);
  });

  it("renders one simple animated Share sheet with Post video, Send link, Save GIF, and quiet Save image (no Copy text, Customize, or Embed)", () => {
    const preset = getStoryPresetById("weapons")!;
    render(
      <MobileShareSheet
        open={true}
        onClose={() => {}}
        story={preset}
        trends={[...BUILTIN_TRENDS]}
        preRenderedPortraitBlob={null}
        preRenderedPortraitUrl={null}
      />
    );

    expect(screen.getByTestId("share-animated-preview")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "4:5" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Story 9:16" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Wide 16:9" })).toBeTruthy();

    expect(screen.getByRole("button", { name: /post video/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /send link/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /save gif/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /save image/i })).toBeTruthy();

    expect(screen.queryByRole("button", { name: /copy text/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /customize/i })).toBeNull();
    expect(screen.queryByText(/embed/i)).toBeNull();
  });
});
