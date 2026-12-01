// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { BUILTIN_TRENDS } from "../data/builtinTrends";
import { getStoryPresetById, STORY_PRESETS } from "../data/stories";
import { handleCardEditRequest, tryDeterministicCardEdit } from "../../server/cardEditor";
import { AiSidebar } from "../components/AiSidebar";
import { LogChartSVG } from "../components/LogChartSVG";
import {
  isVisitorCardVersion,
  shouldAutoSlideCard,
} from "./carouselSession";
import { hasMeaningfulViewParams } from "./urlState";
import {
  computeLayout,
  computeYScales,
  formatPrimaryYAxisUnit,
  interpolateCurveYAtX,
} from "./scales";

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
});

describe("Phase 17.1 QA Polish Fixes (Auto-slide + Bugs #1–#8)", () => {
  it("Auto-slide: ignores tracking params, pauses temporarily, and never slides off visitor versions", () => {
    expect(hasMeaningfulViewParams("")).toBe(false);
    expect(hasMeaningfulViewParams("?fbclid=IwAR123456")).toBe(false);
    expect(hasMeaningfulViewParams("?utm_source=facebook&utm_medium=social&ref=nl")).toBe(false);
    expect(hasMeaningfulViewParams("?t=weapon_power&w=century")).toBe(true);
    expect(hasMeaningfulViewParams("?h=My+custom+headline&ph=1")).toBe(true);

    const base = {
      isEmbed: false,
      isClassroom: false,
      isVisitorVersion: false,
      hasMeaningfulQuery: false,
      tapPaused: false,
      sheetOpen: false,
      sheetCooldownActive: false,
      pointerTouching: false,
      scrolledDown: false,
      tabHidden: false,
      prefersReduced: false,
      slideCount: 8,
    };
    expect(shouldAutoSlideCard(base)).toBe(true);
    expect(shouldAutoSlideCard({ ...base, sheetOpen: true })).toBe(false);
    expect(shouldAutoSlideCard({ ...base, sheetCooldownActive: true })).toBe(false);
    expect(shouldAutoSlideCard({ ...base, pointerTouching: true })).toBe(false);
    expect(shouldAutoSlideCard({ ...base, scrolledDown: true })).toBe(false);
    expect(shouldAutoSlideCard({ ...base, tapPaused: true })).toBe(false);
    expect(shouldAutoSlideCard({ ...base, isVisitorVersion: true })).toBe(false);

    const weapons = getStoryPresetById("weapons")!;
    expect(isVisitorCardVersion(weapons)).toBe(false);
    expect(isVisitorCardVersion({ ...weapons, presetId: undefined, remixedFrom: "weapons", showCredit: false })).toBe(true);
  });

  it("#1 Make the title shorter: tightens existing personal headline instead of throwing it away", () => {
    const malaria = BUILTIN_TRENDS.find((t) => t.id === "malaria_death_rate")!;
    const original = "This gives me hope because malaria deaths have dropped dramatically around the world.";
    const det = tryDeterministicCardEdit(
      "Make the title shorter",
      {
        activeTrends: [
          {
            id: malaria.id,
            name: malaria.name,
            unit: malaria.unit,
            shortUnit: malaria.shortUnit,
            firstValue: malaria.points[0].value,
            lastValue: malaria.points[malaria.points.length - 1].value,
          },
        ],
        heroTrendId: malaria.id,
        headline: original,
        hook: original,
        personalHeadline: true,
        headlineAuthor: "Alex",
        timeWindow: "century",
      },
      BUILTIN_TRENDS
    );

    expect(det).not.toBeNull();
    const shortened = det!.cardPatch?.headline ?? "";
    expect(shortened.length).toBeGreaterThan(8);
    expect(shortened.length).toBeLessThan(original.length);
    expect(shortened.toLowerCase()).toContain("hope");
    expect(shortened.toLowerCase()).not.toContain("changed across history");
    expect(det!.cardPatch?.personalHeadline).toBe(true);
    expect(det!.cardPatch?.headlineAuthor).toBe("Alex");
  });

  it("#2 Mixed units: adding Child Mortality (%) to Malaria (/100k) switches to honest relative change (÷)", () => {
    const malaria = BUILTIN_TRENDS.find((t) => t.id === "malaria_death_rate")!;
    const childMort = BUILTIN_TRENDS.find((t) => t.id === "child_mortality")!;
    const det = tryDeterministicCardEdit(
      "Add child mortality",
      {
        activeTrends: [
          {
            id: malaria.id,
            name: malaria.name,
            unit: malaria.unit,
            shortUnit: malaria.shortUnit,
          },
        ],
        heroTrendId: malaria.id,
        timeWindow: "century",
        yMode: "multi",
      },
      BUILTIN_TRENDS
    );

    expect(det?.cardPatch?.addExistingTrendIds).toEqual(["child_mortality"]);
    expect(det?.cardPatch?.yMode).toBe("relative");

    const layout = computeLayout(720, 460, false);
    const scales = computeYScales({
      activeTrends: [malaria, childMort],
      yMode: "relative",
      pinnedTrendIds: [malaria.id, childMort.id],
      yRatio: 1,
      layout,
      theme: "light",
    });
    const labels = scales.sharedAxisTicks.map((t) => t.label);
    expect(labels).toContain("×1");
    expect(labels).toContain("÷10");
    expect(labels.some((l) => /10K/i.test(l))).toBe(false);
    expect(formatPrimaryYAxisUnit([malaria, childMort], "relative")).toBe("Change from start (÷)");
  });

  it("#3 Suggestions: never shows '+ Max Human' or 'Zoom 1900–today' on Malaria", async () => {
    const malaria = BUILTIN_TRENDS.find((t) => t.id === "malaria_death_rate")!;
    const res = await handleCardEditRequest(
      {
        prompt: "What happened in 2000?",
        cardState: {
          activeTrends: [
            {
              id: malaria.id,
              name: malaria.name,
              unit: malaria.unit,
              shortUnit: malaria.shortUnit,
              points: malaria.points.map((pt) => ({
                timeLabel: pt.timeLabel,
                value: pt.value,
                milestone: pt.milestone,
                note: pt.note,
                yearsBeforePresent: pt.yearsBeforePresent,
              })),
            },
          ],
          heroTrendId: malaria.id,
          timeWindow: "century",
          yMode: "multi",
        },
      },
      { apiKey: "", model: "gemini-3-flash-preview", existingTrends: [...BUILTIN_TRENDS] }
    );

    expect(res.status).toBe(200);
    const chipLabels = (res.body.suggestedActions ?? []).map((a) => a.label);
    expect(chipLabels.some((l) => /max human/i.test(l))).toBe(false);
    expect(chipLabels.some((l) => /1900/i.test(l))).toBe(false);

    // Also verify off-topic / fallback shortcut chips for Malaria
    const fallbackRes = await handleCardEditRequest(
      {
        prompt: "tell me a joke",
        cardState: {
          activeTrends: [{ id: malaria.id, name: malaria.name, unit: malaria.unit, shortUnit: malaria.shortUnit }],
          heroTrendId: malaria.id,
          timeWindow: "century",
        },
      },
      { apiKey: "", model: "gemini-3-flash-preview", existingTrends: [...BUILTIN_TRENDS] }
    );
    const fbLabels = (fallbackRes.body.suggestedActions ?? []).map((a) => a.label);
    expect(fbLabels.some((l) => /max human/i.test(l))).toBe(false);
    expect(fbLabels.some((l) => /1900/i.test(l))).toBe(false);
    expect(fbLabels.some((l) => /Child survival|Famine|Extreme poverty/i.test(l))).toBe(true);
  });

  it("#4 Personal headline attribution: quotes + author line and blocks Gaspard's name", () => {
    const malaria = BUILTIN_TRENDS.find((t) => t.id === "malaria_death_rate")!;
    const useRes = tryDeterministicCardEdit(
      "Use as headline: This gives me hope.",
      {
        activeTrends: [{ id: malaria.id, name: malaria.name }],
        heroTrendId: malaria.id,
      },
      BUILTIN_TRENDS
    );
    expect(useRes?.cardPatch?.personalHeadline).toBe(true);
    expect(useRes?.cardPatch?.headlineAuthor).toBe("Reader's take");

    const signRes = tryDeterministicCardEdit(
      "Sign it as Alex",
      {
        activeTrends: [{ id: malaria.id, name: malaria.name }],
        headline: "This gives me hope.",
      },
      BUILTIN_TRENDS
    );
    expect(signRes?.cardPatch?.headlineAuthor).toBe("Alex");

    const blockedSign = tryDeterministicCardEdit(
      "Sign it as Gaspard Dessy",
      {
        activeTrends: [{ id: malaria.id, name: malaria.name }],
        headline: "This gives me hope.",
      },
      BUILTIN_TRENDS
    );
    expect(blockedSign?.cardPatch?.headlineAuthor).toBe("Reader's take");
  });

  it("#5 Single bottom View Card / Share footer instead of repeating under every reply", () => {
    const malaria = BUILTIN_TRENDS.find((t) => t.id === "malaria_death_rate")!;
    render(
      <AiSidebar
        trends={[...BUILTIN_TRENDS]}
        activeTrends={[malaria]}
        messages={[
          { id: "u1", role: "user", text: "What happened in 2000?" },
          { id: "m1", role: "model", text: "Deaths peaked around 100/100k." },
          { id: "u2", role: "user", text: "Make the title shorter" },
          { id: "m2", role: "model", text: "Shortened the headline.", patchSummary: "Shortened headline" },
        ]}
        isLoading={false}
        geminiConfigured={true}
        dbSource="supabase"
        dbWarning={null}
        modelName="gemini-3-flash-preview"
        activeCount={1}
        yMode="multi"
        focusTrigger={0}
        onToggleTrend={vi.fn()}
        onRemoveCustomTrend={vi.fn()}
        onSendMessage={vi.fn()}
        onClearChat={vi.fn()}
        onSwitchToRelative={vi.fn()}
        onClose={vi.fn()}
        onOpenShare={vi.fn()}
      />
    );

    expect(screen.getAllByRole("button", { name: /view card/i })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /^share$/i })).toHaveLength(1);
    expect(screen.getByTestId("ai-chat-footer-actions")).toBeTruthy();
  });

  it("#4, #7, #8 Live SVG: personal quote attribution, tip-tracking year pill, and Y-axis unit visible at 0.6s", () => {
    const weaponsPreset = getStoryPresetById("weapons")!;
    const activeTrends = weaponsPreset.trendIds
      .map((id) => BUILTIN_TRENDS.find((t) => t.id === id))
      .filter((t): t is NonNullable<typeof t> => Boolean(t));

    // Verify pure curve interpolation
    expect(
      interpolateCurveYAtX(
        [
          { x: 0, y: 300 },
          { x: 100, y: 100 },
        ],
        50
      )
    ).toBeCloseTo(200, 3);

    // #8: At t = 600ms (0.6s, long before legend at 4.0s), Y-axis unit label is already rendered
    const { container: earlyContainer } = render(
      <LogChartSVG
        activeTrends={activeTrends}
        allTrends={[...BUILTIN_TRENDS]}
        carouselPresets={STORY_PRESETS}
        yMode={weaponsPreset.yMode}
        onChangeYMode={vi.fn()}
        pinnedTrendIds={weaponsPreset.pinnedTrendIds}
        yRatio={weaponsPreset.yRatio}
        onChangeYRatio={vi.fn()}
        p={weaponsPreset.p}
        onChangeP={vi.fn()}
        timeWindow={weaponsPreset.timeWindow}
        onChangeTimeWindow={vi.fn()}
        maxYbp={2_000_000}
        windowLabel="2M years → Today"
        activeStory={weaponsPreset}
        currentStory={{
          ...weaponsPreset,
          personalHeadline: true,
          headlineAuthor: "Alex",
          headline: "Weapons jumped faster than wisdom.",
          hook: "Weapons jumped faster than wisdom.",
        }}
        yOffsets={{}}
        isAutoFit={true}
        onSelectStory={vi.fn()}
        onApplyAutoFit={vi.fn()}
        onTogglePinScale={vi.fn()}
        onShiftTrendOffset={vi.fn()}
        onChangeHook={vi.fn()}
        onChangeHeadline={vi.fn()}
        onChangeTheme={vi.fn()}
        onChangeShowCredit={vi.fn()}
        onCompareWithTrend={vi.fn()}
        overrideTimelineMs={600}
      />
    );

    const unitEl = earlyContainer.querySelector("[data-testid='y-axis-unit-label']");
    expect(unitEl?.textContent).toBe("Joules");
    expect(earlyContainer.querySelector("[data-testid='personal-headline-author']")?.textContent).toContain("— Alex");
    expect(earlyContainer.querySelector("h2")?.textContent).toContain("“Weapons");

    // #7: Compare tip_year vertical position at t = 1200ms (flat ancient era, near bottom) vs t = 2900ms (post-1945 spike, near top)
    const renderAt = (ms: number) =>
      render(
        <LogChartSVG
          activeTrends={activeTrends}
          allTrends={[...BUILTIN_TRENDS]}
          carouselPresets={STORY_PRESETS}
          yMode={weaponsPreset.yMode}
          onChangeYMode={vi.fn()}
          pinnedTrendIds={weaponsPreset.pinnedTrendIds}
          yRatio={weaponsPreset.yRatio}
          onChangeYRatio={vi.fn()}
          p={weaponsPreset.p}
          onChangeP={vi.fn()}
          timeWindow={weaponsPreset.timeWindow}
          onChangeTimeWindow={vi.fn()}
          maxYbp={2_000_000}
          windowLabel="2M years → Today"
          activeStory={weaponsPreset}
          currentStory={weaponsPreset}
          yOffsets={{}}
          isAutoFit={true}
          onSelectStory={vi.fn()}
          onApplyAutoFit={vi.fn()}
          onTogglePinScale={vi.fn()}
          onShiftTrendOffset={vi.fn()}
          onChangeHook={vi.fn()}
          onChangeHeadline={vi.fn()}
          onChangeTheme={vi.fn()}
          onChangeShowCredit={vi.fn()}
          onCompareWithTrend={vi.fn()}
          overrideTimelineMs={ms}
        />
      );

    const earlyTipY = Number(
      renderAt(1200).container.querySelector("[data-timeline-el='tip_year']")?.getAttribute("data-tip-y")
    );
    const lateTipY = Number(
      renderAt(2900).container.querySelector("[data-timeline-el='tip_year']")?.getAttribute("data-tip-y")
    );
    expect(Number.isFinite(earlyTipY)).toBe(true);
    expect(Number.isFinite(lateTipY)).toBe(true);
    // Early flat era sits lower on screen (larger SVG Y) than the post-1945 spike (smaller SVG Y)
    expect(earlyTipY).toBeGreaterThan(lateTipY + 40);
  });

  it("Whole-card mobile swipe left/right navigates Next and Previous from anywhere on the card", () => {
    const onSelectStory = vi.fn();
    const secondPreset = STORY_PRESETS[1];
    const activeTrends = secondPreset.trendIds
      .map((id) => BUILTIN_TRENDS.find((t) => t.id === id))
      .filter((t): t is NonNullable<typeof t> => Boolean(t));

    const { container } = render(
      <LogChartSVG
        activeTrends={activeTrends}
        allTrends={[...BUILTIN_TRENDS]}
        carouselPresets={STORY_PRESETS}
        feedCurrentIndex={1}
        yMode={secondPreset.yMode}
        onChangeYMode={vi.fn()}
        pinnedTrendIds={secondPreset.pinnedTrendIds}
        yRatio={secondPreset.yRatio}
        onChangeYRatio={vi.fn()}
        p={secondPreset.p}
        onChangeP={vi.fn()}
        timeWindow={secondPreset.timeWindow}
        onChangeTimeWindow={vi.fn()}
        maxYbp={2_000_000}
        windowLabel="2M years → Today"
        activeStory={secondPreset}
        currentStory={secondPreset}
        yOffsets={{}}
        isAutoFit={true}
        onSelectStory={onSelectStory}
        onApplyAutoFit={vi.fn()}
        onTogglePinScale={vi.fn()}
        onShiftTrendOffset={vi.fn()}
        onChangeHook={vi.fn()}
        onChangeHeadline={vi.fn()}
        onChangeTheme={vi.fn()}
        onChangeShowCredit={vi.fn()}
        onCompareWithTrend={vi.fn()}
        overrideTimelineMs={6000}
      />
    );

    const cardArea = container.querySelector("[data-testid='card-area']")!;
    // Swipe left -> Next card (index 2)
    fireEvent.touchStart(cardArea, { touches: [{ clientX: 280, clientY: 160 }] });
    fireEvent.touchEnd(cardArea, { changedTouches: [{ clientX: 160, clientY: 175 }] });
    expect(onSelectStory).toHaveBeenCalledWith(STORY_PRESETS[2]);

    // Swipe right -> Previous card (index 0)
    fireEvent.touchStart(cardArea, { touches: [{ clientX: 120, clientY: 160 }] });
    fireEvent.touchEnd(cardArea, { changedTouches: [{ clientX: 240, clientY: 180 }] });
    expect(onSelectStory).toHaveBeenCalledWith(STORY_PRESETS[0]);

    // Quiet desktop-only ← button exists (hidden on mobile via Tailwind `hidden lg:inline-flex`)
    const prevBtn = container.querySelector("[data-desktop-only-nav='prev']");
    expect(prevBtn?.className).toContain("hidden lg:inline-flex");
  });
});
