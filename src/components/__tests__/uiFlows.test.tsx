// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BUILTIN_TRENDS } from "../../data/builtinTrends";
import { STORY_PRESETS } from "../../data/stories";
import { HelpModal } from "../HelpModal";
import { MobileShareSheet } from "../MobileShareSheet";
import { TermsPage, WhyPage } from "../StaticPages";
import { StoryCarouselBar } from "../StoryCarouselBar";
import { SourcesSheet } from "../SourcesSheet";
import { getTrendSources } from "../../data/curatedSources";
import { TakeComposerModal } from "../TakeComposerModal";
import { AiSidebar } from "../AiSidebar";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Phase 13 — React Component & Critical User Flow Tests", () => {
  const allTrends = [...BUILTIN_TRENDS];
  const weaponsStory = { ...STORY_PRESETS[0], presetId: STORY_PRESETS[0].id };
  const weaponsActive = allTrends.filter((t) =>
    weaponsStory.trendIds.includes(t.id)
  );

  it("renders TakeComposerModal with 280-char counter and applies AI Coach 1-tap number fix pill", async () => {
    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || "{}")) as { draftText?: string };
      if (body.draftText) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              warnings: ['Check "500×" — it doesn\'t match the plotted data.'],
              suggestedFix: {
                wrongText: "500x",
                rightText: "3,000×",
                label: "The data says 3,000×. Use it?",
              },
            }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            angles: [
              { stance: "optimistic", label: "Optimistic", suggestion: "Hope angle." },
              { stance: "worried", label: "Worried", suggestion: "Worry angle." },
              { stance: "contrarian", label: "Contrarian", suggestion: "Contrarian angle." },
            ],
          }),
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <TakeComposerModal
        open={true}
        initialStance="worried"
        onClose={() => {}}
        story={weaponsStory}
        trends={allTrends}
        activeTrends={weaponsActive}
        hasPendingDataset={false}
        onTakePublished={() => {}}
        onOpenTerms={() => {}}
      />
    );

    expect(screen.getByText("0/280")).toBeTruthy();

    const textarea = screen.getByPlaceholderText(
      /what does this curve make you think/i
    ) as HTMLTextAreaElement;
    fireEvent.change(textarea, {
      target: { value: "Weapons jumped 500x in a single summer in 1945." },
    });

    const checkBtn = screen.getByRole("button", { name: /check & sharpen/i });
    fireEvent.click(checkBtn);

    const fixPill = await screen.findByRole("button", {
      name: /the data says 3,000×\. use it\?/i,
    });
    fireEvent.click(fixPill);

    await waitFor(() => {
      expect(textarea.value).toBe(
        "Weapons jumped 3,000× in a single summer in 1945."
      );
    });
  });

  it("renders Split Card mode ('Two opposing takes') in TakeComposerModal with 4:5 & 16:9 format options", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ angles: [] }) })
    );

    render(
      <TakeComposerModal
        open={true}
        initialSplitPair={{
          hope: {
            id: "t1",
            cardKey: "weapons",
            text: "Treaties held for 80 years.",
            authorName: "Nora",
            stance: "optimistic",
            dataChecked: true,
            likes: 5,
            status: "published",
            createdAt: new Date().toISOString(),
          },
          worry: {
            id: "t2",
            cardKey: "weapons",
            text: "A 3,000× jump leaves zero margin for error.",
            authorName: "David",
            stance: "worried",
            dataChecked: true,
            likes: 4,
            status: "published",
            createdAt: new Date().toISOString(),
          },
        }}
        onClose={() => {}}
        story={weaponsStory}
        trends={allTrends}
        activeTrends={weaponsActive}
        hasPendingDataset={false}
        onTakePublished={() => {}}
        onOpenTerms={() => {}}
      />
    );

    expect(screen.getByText(/two opposing takes on one curve/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: "4:5" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "16:9" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /save split card/i })).toBeTruthy();
  });

  it("shows selectable readOnly fallback input in MobileShareSheet when clipboard copy fails", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: vi.fn().mockRejectedValue(new Error("Clipboard blocked")),
      },
    });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: undefined,
    });

    render(
      <MobileShareSheet
        open={true}
        onClose={() => {}}
        onOpenCustomize={() => {}}
        story={weaponsStory}
        trends={allTrends}
        preRenderedPortraitBlob={null}
        preRenderedPortraitUrl={null}
      />
    );

    const copyBtn = screen.getByRole("button", { name: /copy text/i });
    fireEvent.click(copyBtn);

    const fallbackInput = (await screen.findByLabelText(
      /share link to copy manually/i
    )) as HTMLInputElement;
    expect(fallbackInput.readOnly).toBe(true);
    expect(fallbackInput.value).toContain("hucurve.com");
  });

  it("renders WhyPage with AI Unverified disclosure, TermsPage, and light HelpModal cleanly", () => {
    const { rerender } = render(<WhyPage onBack={() => {}} />);
    expect(
      screen.getByText(/cards made with ai stay marked unverified until reviewed/i)
    ).toBeTruthy();

    rerender(<TermsPage onBack={() => {}} />);
    expect(screen.getByText(/terms & privacy/i)).toBeTruthy();

    rerender(<HelpModal open={true} onClose={() => {}} />);
    expect(screen.getByText(/about humanity curve/i)).toBeTruthy();
    expect(screen.getByText(/a personal project by gaspard dessy, ceo of portcities/i)).toBeTruthy();
  });

  it("renders Stories/Reels carousel controls with clear Play/Pause pill and Prev/Next arrows", () => {
    const onSelect = vi.fn();
    const onResume = vi.fn();
    const slides = [
      { id: "weapons", label: "Weapons" },
      { id: "information", label: "Information" },
      { id: "reach", label: "Reach" },
    ];

    const { rerender } = render(
      <StoryCarouselBar
        slides={slides}
        activeIndex={0}
        stoppedPermanently={true}
        externalPaused={false}
        onSelectIndex={onSelect}
        onResumeCarousel={onResume}
      />
    );

    // Clear "Play" pill visible when paused
    const playBtn = screen.getByRole("button", { name: /play stories/i });
    expect(playBtn.textContent).toContain("Play");
    fireEvent.click(playBtn);
    expect(onResume).toHaveBeenCalledTimes(1);

    // Next & Prev arrows step cleanly
    fireEvent.click(screen.getByRole("button", { name: /next story/i }));
    expect(onSelect).toHaveBeenCalledWith(1, "manual");

    fireEvent.click(screen.getByRole("button", { name: /previous story/i }));
    expect(onSelect).toHaveBeenCalledWith(2, "manual");

    // When active & unpaused, shows "Pause" pill
    rerender(
      <StoryCarouselBar
        slides={slides}
        activeIndex={1}
        stoppedPermanently={false}
        externalPaused={false}
        onSelectIndex={onSelect}
        onResumeCarousel={onResume}
      />
    );
    expect(screen.getByRole("button", { name: /pause stories/i }).textContent).toContain("Pause");
  });

  it("shows 'Sent for review' for a held take while still letting the author save their card", async () => {
    const onPublished = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        if (body.action === "create") {
          return {
            ok: true,
            json: async () => ({
              ok: true,
              take: {
                id: "take_held_1",
                cardKey: "weapons",
                text: "Check my essay at https://example.com about 1945.",
                authorName: "Claire",
                stance: "worried",
                dataChecked: false,
                likes: 0,
                status: "held",
                holdReason: "Links and URLs are not allowed.",
                createdAt: new Date().toISOString(),
              },
              moderation: {
                allowed: false,
                status: "held",
                reasons: ["Links and URLs are not allowed."],
                dataChecked: false,
              },
            }),
          };
        }
        return {
          ok: true,
          json: async () => ({ angles: [] }),
        };
      })
    );

    render(
      <TakeComposerModal
        open={true}
        onClose={() => {}}
        story={weaponsStory}
        trends={allTrends}
        activeTrends={weaponsActive}
        hasPendingDataset={false}
        onTakePublished={onPublished}
        onOpenTerms={() => {}}
      />
    );

    fireEvent.change(screen.getByPlaceholderText(/what does this curve make you think/i), {
      target: { value: "Check my essay at https://example.com about 1945." },
    });
    fireEvent.change(screen.getByPlaceholderText(/your name/i), {
      target: { value: "Claire" },
    });
    fireEvent.click(screen.getByRole("button", { name: /publish take/i }));

    expect(await screen.findByText(/sent for review/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /save card/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /copy \/ send link/i })).toBeNull();
    expect(onPublished).not.toHaveBeenCalled();
  });

  it("renders WP14.4 SourcesSheet with method line, clickable sources for every curated trend, and Improved by credits", () => {
    for (const tr of allTrends) {
      const srcs = getTrendSources(tr);
      expect(srcs.length).toBeGreaterThanOrEqual(2);
    }

    render(
      <SourcesSheet
        open={true}
        onClose={() => {}}
        activeTrends={weaponsActive}
        improvedByNames={["Ana", "Tom"]}
        hasPendingDataset={false}
      />
    );
    expect(screen.getByText(/plotted on a fair 1:1 log scale/i)).toBeTruthy();
    expect(screen.getByText(/nuclear weapon archive/i)).toBeTruthy();
    expect(screen.getByText(/ana, tom/i)).toBeTruthy();
  });

  it("renders unified Edit with AI co-editor with 1-tap remove, hero switch, Undo, and blank-slate + New card tab", () => {
    const onRemove = vi.fn();
    const onPromote = vi.fn();
    const onSend = vi.fn();
    const onUndo = vi.fn();

    render(
      <AiSidebar
        trends={allTrends}
        activeTrends={weaponsActive}
        initialMode="edit_card"
        messages={[]}
        isLoading={false}
        geminiConfigured={true}
        dbSource="supabase"
        dbWarning={null}
        modelName="gemini-3-flash-preview"
        activeCount={weaponsActive.length}
        yMode="multi"
        focusTrigger={0}
        canUndo={true}
        lastUndoLabel="Removed Weapon Power"
        onUndo={onUndo}
        onToggleTrend={() => {}}
        onRemoveTrend={onRemove}
        onPromoteHero={onPromote}
        onRemoveCustomTrend={() => {}}
        onSendMessage={onSend}
        onClearChat={() => {}}
        onSwitchToRelative={() => {}}
      />
    );

    // 1-tap remove directly on the Active Curves Strip
    const removeWeaponBtn = screen.getByRole("button", {
      name: /remove weapon power from card/i,
    });
    fireEvent.click(removeWeaponBtn);
    expect(onRemove).toHaveBeenCalledWith("weapon_power");

    // 1-tap Undo
    fireEvent.click(screen.getByRole("button", { name: /undo/i }));
    expect(onUndo).toHaveBeenCalledTimes(1);

    // Switching to + New card shows blank-slate reassurance and sends mode: "new_card"
    fireEvent.click(screen.getByRole("button", { name: /\+ new card/i }));
    expect(
      screen.getByText(/starts fresh from a blank slate/i)
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /cost of solar panels/i }));
    expect(onSend).toHaveBeenCalledWith("Cost of solar panels", {
      mode: "new_card",
    });
  });
});
