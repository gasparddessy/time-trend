import { useEffect, useState } from "react";
import { STORY_PRESETS, type StoryPreset } from "../data/stories";
import { CURATED_STORY_DECKS } from "../data/storyDecks";
import type { StoryDeck } from "../types/storyDeck";
import type { AxisMode, Story, TimeWindowId, Trend } from "../types/trend";
import { trackEvent } from "../utils/analytics";
import { StoryCardPreview } from "./StoryCardPreview";
import type { UiCommunityTake } from "./TakeComposerModal";
import type { RankedComboItem, StoredStorySummary } from "./TrendingShelf";

type GalleryTab = "featured" | "trending" | "top" | "new";

interface StoryGalleryProps {
  trends: Trend[];
  cardRankOrder?: Record<string, number>;
  curveOfTheWeekId?: string;
  onOpenStory: (story: StoryPreset | Story) => void;
  onOpenStoryDeck?: (deck: StoryDeck, openEditor?: boolean) => void;
  onBackToExplorer: () => void;
  onSurpriseMe: () => void;
}

const VALID_WINDOWS = new Set<TimeWindowId>([
  "full",
  "holocene",
  "modern",
  "century",
]);

const GALLERY_TABS: ReadonlyArray<{ id: GalleryTab; label: string }> = [
  { id: "featured", label: "Featured" },
  { id: "trending", label: "Trending" },
  { id: "top", label: "Top" },
  { id: "new", label: "New" },
];

export function StoryGallery({
  trends,
  cardRankOrder,
  curveOfTheWeekId,
  onOpenStory,
  onOpenStoryDeck,
  onBackToExplorer,
  onSurpriseMe,
}: StoryGalleryProps) {
  const [tab, setTab] = useState<GalleryTab>("featured");
  const [community, setCommunity] = useState<StoredStorySummary[]>([]);
  const [combos, setCombos] = useState<RankedComboItem[]>([]);
  const [featuredTakes, setFeaturedTakes] = useState<UiCommunityTake[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/takes?featured=1")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const list = Array.isArray(data.featuredTakes)
          ? (data.featuredTakes as UiCommunityTake[]).filter(
              (t) => t.status === "published" && Boolean(t.featuredInCarousel)
            )
          : [];
        setFeaturedTakes(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const sortParam = tab === "featured" ? "trending" : tab;
    fetch(`/api/stories?sort=${sortParam}`)
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            stories?: StoredStorySummary[];
            combos?: RankedComboItem[];
          } | null
        ) => {
          if (cancelled) return;
          setCommunity(Array.isArray(data?.stories) ? data.stories : []);
          setCombos(Array.isArray(data?.combos) ? data.combos : []);
        }
      )
      .catch(() => {
        // Gallery gracefully shows curated presets offline
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab]);

  const trendById = new Map(trends.map((t) => [t.id, t]));
  const storyById = new Map(community.map((s) => [s.id, s]));

  const buildComboStory = (row: RankedComboItem): Story | null => {
    const matchedTrends = row.trend_ids
      .map((id) => trendById.get(id))
      .filter((t): t is Trend => Boolean(t));
    if (matchedTrends.length === 0) return null;

    const preset = row.story_id
      ? STORY_PRESETS.find((p) => p.id === row.story_id)
      : undefined;
    if (preset) return preset;

    const stored = row.story_id ? storyById.get(row.story_id) : undefined;
    const win: TimeWindowId = VALID_WINDOWS.has(row.time_window as TimeWindowId)
      ? (row.time_window as TimeWindowId)
      : "full";
    const mode: AxisMode =
      row.y_mode === "relative" || row.y_mode === "normalized"
        ? row.y_mode
        : "multi";

    return {
      id: row.story_id || row.combo_key,
      label:
        stored?.story_json.title ||
        matchedTrends.map((t) => t.name).join(" vs. "),
      shortLabel: tab === "trending" ? "Trending" : "Community",
      trendIds: matchedTrends.map((t) => t.id),
      pinnedTrendIds: matchedTrends.slice(0, 2).map((t) => t.id),
      yOffsets: {},
      timeWindow: win,
      p: 0.55,
      yMode: mode,
      yRatio: 1.0,
      hook:
        stored?.story_json.hook ||
        `${matchedTrends[0].name}${matchedTrends[1] ? ` vs. ${matchedTrends[1].name}` : ""}`,
      headline:
        stored?.story_json.headline ||
        "Explored and ranked by the Humanity Curve community.",
      frameLine:
        "2 million years of human history on one fair log scale, where every era gets room.",
      theme: "dark",
      showCredit: true,
      source: stored ? "ai" : "template",
    };
  };

  // Show public counters only once a story passes 50 views or shares
  const formatPublicCounter = (views: number, shares: number): string | null => {
    if (views < 50 && shares < 50) return null;
    const parts: string[] = [];
    if (views >= 50) parts.push(`Viewed ${views.toLocaleString("en-US")} times`);
    if (shares >= 50) parts.push(`shared ${shares.toLocaleString("en-US")} times`);
    return parts.join(" · ");
  };

  return (
    <main className="space-y-6 pb-8">
      {/* Calm Editorial Gallery Header */}
      <div className="bg-[var(--hc-surface)] rounded-2xl border border-[var(--hc-rule)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--hc-accent)]">
            Story Gallery
          </div>
          <h2 className="font-editorial text-2xl sm:text-3xl font-medium text-[var(--hc-text)] tracking-tight leading-tight">
            Human progress in {STORY_PRESETS.length} moments — and community discoveries
          </h2>
          <p className="text-xs sm:text-sm text-[var(--hc-text-secondary)] max-w-2xl">
            Every card uses Humanity Curve&apos;s fair 1:1 logarithmic scale. Browse Featured, Trending, Top, or New discoveries — 1 click into the live chart.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onSurpriseMe}
            className="ui-btn inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] hover:border-[var(--hc-text)] cursor-pointer"
          >
            <span>Surprise me</span>
          </button>
          <button
            type="button"
            onClick={onBackToExplorer}
            className="ui-btn inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-[var(--hc-accent)] text-white hover:opacity-95 cursor-pointer"
          >
            <span>← Back to story</span>
          </button>
        </div>
      </div>

      {/* Phase 18: Multi-Slide Stories Shelf */}
      {onOpenStoryDeck && (
        <section className="space-y-3" aria-label="Multi-slide stories" data-testid="multi-slide-stories-shelf">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--hc-accent)]">
                Multi-Slide Stories
              </h3>
              <p className="text-xs text-[var(--hc-text-secondary)]">
                Charts and hope statements woven into tap-through stories.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenStoryDeck(CURATED_STORY_DECKS[0], true)}
              className="ui-btn px-3 py-1.5 rounded-xl bg-[var(--hc-accent)] text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              ✦ New story with AI
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {CURATED_STORY_DECKS.map((deck) => {
              const chartCount = deck.slides.filter((s) => s.kind === "chart").length;
              const textCount = deck.slides.length - chartCount;
              return (
                <button
                  key={deck.id}
                  type="button"
                  onClick={() => onOpenStoryDeck(deck, false)}
                  className="text-left p-4 rounded-2xl bg-[var(--hc-surface)] border border-[var(--hc-rule)] hover:border-[var(--hc-accent)] transition-colors flex flex-col justify-between gap-3 cursor-pointer"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1" aria-hidden="true">
                      {deck.slides.map((sl) => (
                        <span
                          key={sl.id}
                          className={`h-[2.5px] flex-1 rounded-full ${
                            sl.kind === "chart" ? "bg-[var(--hc-accent)]" : "bg-[var(--hc-rule)]"
                          }`}
                        />
                      ))}
                    </div>
                    <h4 className="font-editorial text-lg font-medium text-[var(--hc-text)] leading-snug pt-1">
                      {deck.title}
                    </h4>
                    <p className="text-xs text-[var(--hc-text-secondary)] line-clamp-2">
                      {deck.subtitle}
                    </p>
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono-num text-[var(--hc-text-secondary)]">
                    <span>
                      {deck.slides.length} slides · {chartCount} charts, {textCount} text
                    </span>
                    <span className="text-[var(--hc-accent)] font-semibold">Watch →</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Gallery Tabs: Featured | Trending | Top | New */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div
          className="inline-flex p-1 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] gap-1"
          role="tablist"
          aria-label="Filter stories by ranking"
        >
          {GALLERY_TABS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setTab(item.id);
                  trackEvent("gallery_tab_changed", { tab: item.id });
                }}
                className={
                  active
                    ? "ui-btn px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--hc-surface)] text-[var(--hc-text)] shadow-xs cursor-pointer"
                    : "ui-btn px-3.5 py-1.5 rounded-lg text-xs font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
                }
              >
                {item.label}
              </button>
            );
          })}
        </div>
        <span className="text-[11px] text-[var(--hc-text-secondary)]">
          {tab === "trending"
            ? "Ranked by 7-day decaying interest score"
            : tab === "top"
              ? "Ranked by all-time interest & share rate"
              : tab === "new"
                ? "Most recently explored combinations"
                : "Ranked by popularity & editorial order"}
        </span>
      </div>

      {/* Featured Tab */}
      {tab === "featured" ? (
        <div className="space-y-6">
          {/* WP16.2: Admin-approved featured community takes */}
          {featuredTakes.length > 0 && (
            <section className="space-y-3" aria-label="Featured community takes">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--hc-accent)]">
                  Featured Community Takes
                </h3>
                <span className="text-[11px] text-[var(--hc-text-secondary)]">
                  Selected by editors · credited to their authors
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {featuredTakes.map((tk) => {
                  const matchedPreset = STORY_PRESETS.find((p) => p.id === tk.cardKey);
                  return (
                    <article
                      key={tk.id}
                      className="p-4 rounded-2xl bg-[var(--hc-surface)] border border-[var(--hc-rule)] hover:border-[var(--hc-accent)] transition-colors flex flex-col justify-between gap-2.5"
                    >
                      <p className="font-editorial italic text-base text-[var(--hc-text)] leading-snug">
                        &ldquo;{tk.text}&rdquo;
                      </p>
                      <div className="flex items-center justify-between gap-2 text-xs text-[var(--hc-text-secondary)]">
                        <span>
                          — <strong className="text-[var(--hc-text)] font-medium">{tk.authorName}</strong>
                          {tk.authorHandle ? ` @${tk.authorHandle}` : ""}
                        </span>
                        {matchedPreset && (
                          <button
                            type="button"
                            onClick={() => onOpenStory(matchedPreset)}
                            className="font-semibold text-[var(--hc-accent)] hover:underline cursor-pointer shrink-0"
                          >
                            {matchedPreset.shortLabel} →
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[...STORY_PRESETS]
            .sort((a, b) => {
              const ra = cardRankOrder?.[a.id] ?? a.order;
              const rb = cardRankOrder?.[b.id] ?? b.order;
              return ra - rb;
            })
            .map((preset) => {
            const comboMatch = combos.find((c) => c.story_id === preset.id);
            const counter = formatPublicCounter(
              comboMatch?.view_count ?? 0,
              comboMatch?.share_count ?? 0
            );
            return (
              <article
                key={preset.id}
                className="group bg-[var(--hc-surface)] rounded-2xl border border-[var(--hc-rule)] hover:border-[var(--hc-accent)] transition-colors overflow-hidden flex flex-col shadow-xs"
              >
                {curveOfTheWeekId === preset.id && (
                  <div className="px-4 pt-3 -mb-1">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--hc-accent)]/10 text-[var(--hc-accent)] border border-[var(--hc-accent)]/30">
                      Curve of the Week
                    </span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onOpenStory(preset)}
                  className="text-left flex-1 flex flex-col cursor-pointer"
                >
                  <div className="p-3 pb-0">
                    <StoryCardPreview
                      story={preset}
                      trends={trends}
                      format="landscape"
                      platform="x"
                      className="min-h-[180px]"
                    />
                  </div>

                  <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--hc-accent)]">
                          {preset.label}
                        </span>
                        <span className="text-[11px] font-mono-num text-[var(--hc-text-secondary)]">
                          {preset.subheading}
                        </span>
                      </div>
                      <h4 className="font-editorial text-lg font-medium text-[var(--hc-text)] leading-snug group-hover:text-[var(--hc-accent)] transition-colors">
                        {preset.hook}
                      </h4>
                      <p className="text-xs text-[var(--hc-text-secondary)] leading-relaxed">
                        {preset.headline}
                      </p>
                      {counter && (
                        <p className="text-[11px] font-mono-num text-[var(--hc-text-secondary)] pt-0.5">
                          {counter}
                        </p>
                      )}
                    </div>

                    <div className="pt-2 border-t border-[var(--hc-rule)] flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {preset.trendIds.map((id, idx) => {
                          const t = trendById.get(id);
                          if (!t) return null;
                          return (
                            <span
                              key={id}
                              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)]"
                            >
                              <span
                                className="w-1.5 h-1.5 rounded-full"
                                style={{
                                  backgroundColor:
                                    idx === 0 ? "var(--hc-accent)" : "#A3A8AF",
                                }}
                              />
                              {t.name}
                            </span>
                          );
                        })}
                      </div>
                      <span className="text-xs font-semibold text-[var(--hc-accent)] group-hover:translate-x-0.5 transition-transform shrink-0">
                        Explore →
                      </span>
                    </div>
                  </div>
                </button>
              </article>
            );
          })}
        </section>
        </div>
      ) : (
        /* Trending / Top / New Live Ranked Combinations + Auto AI Stories */
        <section className="space-y-3">
          {loading ? (
            <div className="bg-[var(--hc-surface)] rounded-2xl border border-[var(--hc-rule)] p-6 text-center text-xs text-[var(--hc-text-secondary)]">
              Loading {tab} stories…
            </div>
          ) : combos.length === 0 ? (
            <div className="bg-[var(--hc-surface)] rounded-2xl border border-[var(--hc-rule)] p-6 text-center space-y-2">
              <p className="text-sm font-semibold text-[var(--hc-text)]">
                Explore any combination for 5 seconds to seed {tab} rankings
              </p>
              <p className="text-xs text-[var(--hc-text-secondary)] max-w-md mx-auto">
                Every combination people inspect or share is recorded automatically, and rising pairings receive verified AI headlines.
              </p>
              <button
                type="button"
                onClick={onSurpriseMe}
                className="ui-btn mt-1 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[var(--hc-accent)] text-white hover:opacity-95 cursor-pointer"
              >
                Try a surprising pairing →
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {combos.map((row) => {
                const storyObj = buildComboStory(row);
                if (!storyObj) return null;
                const counter = formatPublicCounter(
                  row.view_count,
                  row.share_count
                );
                return (
                  <button
                    key={row.combo_key}
                    type="button"
                    onClick={() => onOpenStory(storyObj)}
                    className="text-left p-4 rounded-2xl bg-[var(--hc-surface)] border border-[var(--hc-rule)] hover:border-[var(--hc-accent)] transition-colors space-y-2 cursor-pointer flex flex-col justify-between"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-accent)]">
                          {storyObj.presetId ? "Featured" : tab}
                        </span>
                        <span className="text-[10px] font-mono-num text-[var(--hc-text-secondary)]">
                          {row.time_window}
                        </span>
                      </div>
                      <h4 className="font-editorial text-base font-semibold text-[var(--hc-text)] leading-snug">
                        {storyObj.hook}
                      </h4>
                      <p className="text-xs text-[var(--hc-text-secondary)] leading-relaxed">
                        {storyObj.headline}
                      </p>
                      {counter && (
                        <p className="text-[11px] font-mono-num text-[var(--hc-text-secondary)]">
                          {counter}
                        </p>
                      )}
                    </div>
                    <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px]">
                      <span className="text-slate-500 truncate">
                        {storyObj.trendIds.length} dataset
                        {storyObj.trendIds.length === 1 ? "" : "s"}
                      </span>
                      <span className="text-sky-400 font-semibold shrink-0">
                        Open chart →
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
