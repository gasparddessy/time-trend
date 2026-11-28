import { useEffect, useState } from "react";
import { STORY_PRESETS, type StoryPreset } from "../data/stories";
import type { Story, TimeWindowId, Trend } from "../types/trend";
import { StoryCardPreview } from "./StoryCardPreview";

interface CommunityStoryRow {
  id: string;
  trend_ids: string[];
  time_window: string;
  story_json: {
    hook: string;
    headline: string;
    title?: string;
    suggestedMode?: "multi" | "relative" | "normalized";
  };
  source: "curated" | "ai" | "template";
  status: "auto" | "approved" | "featured" | "rejected";
  share_count: number;
}

interface StoryGalleryProps {
  trends: Trend[];
  onOpenStory: (story: StoryPreset | Story) => void;
  onBackToExplorer: () => void;
}

const VALID_WINDOWS = new Set<TimeWindowId>([
  "full",
  "holocene",
  "modern",
  "century",
]);

export function StoryGallery({
  trends,
  onOpenStory,
  onBackToExplorer,
}: StoryGalleryProps) {
  const [community, setCommunity] = useState<CommunityStoryRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/stories")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { stories?: CommunityStoryRow[] } | null) => {
        if (cancelled) return;
        setCommunity(Array.isArray(data?.stories) ? data.stories : []);
      })
      .catch(() => {
        // Gallery gracefully shows curated presets even offline
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const trendById = new Map(trends.map((t) => [t.id, t]));

  const buildCommunityStoryObj = (row: CommunityStoryRow): Story => {
    const win: TimeWindowId = VALID_WINDOWS.has(row.time_window as TimeWindowId)
      ? (row.time_window as TimeWindowId)
      : "full";
    const mode =
      row.story_json.suggestedMode === "relative" ||
      row.story_json.suggestedMode === "normalized"
        ? row.story_json.suggestedMode
        : "multi";
    return {
      id: row.id,
      label: row.story_json.title || "Community Story",
      shortLabel: "Community",
      trendIds: row.trend_ids,
      pinnedTrendIds: row.trend_ids.slice(0, 2),
      yOffsets: {},
      timeWindow: win,
      p: 0.55,
      yMode: mode,
      yRatio: 1.0,
      hook: row.story_json.hook,
      headline: row.story_json.headline,
      frameLine:
        "2 million years of human history on one fair log scale, where every era gets room.",
      theme: "dark",
      showCredit: true,
      source: row.source === "ai" ? "ai" : "template",
    };
  };

  return (
    <main className="space-y-6 pb-8">
      {/* Gallery Header */}
      <div className="bg-[#0F172A] rounded-2xl border border-slate-800/90 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-400/15 border border-sky-400/30 text-sky-300">
            <span>Story Gallery</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-50 tracking-tight">
            Human progress in {STORY_PRESETS.length} moments — and community discoveries
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
            Every card is rendered on Humanity Curve&apos;s fair 1:1 logarithmic scale. Click any story to explore its milestones live, compare datasets, or export a 4:5 card or 9:16 reveal video.
          </p>
        </div>

        <button
          type="button"
          onClick={onBackToExplorer}
          className="ui-btn inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-sky-400 text-slate-950 hover:bg-sky-300 shadow-md shrink-0 cursor-pointer"
        >
          <span>← Open Interactive Explorer</span>
        </button>
      </div>

      {/* Curated Stories Grid */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Curated Stories ({STORY_PRESETS.length})
          </h3>
          <span className="text-[11px] text-slate-500">
            1-click into live chart &amp; Share Studio
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {STORY_PRESETS.map((preset) => (
            <article
              key={preset.id}
              className="group bg-[#0F172A] rounded-2xl border border-slate-800/90 hover:border-sky-400/50 transition-colors overflow-hidden flex flex-col shadow-lg"
            >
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
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-400">
                        {preset.label}
                      </span>
                      <span className="text-[11px] font-mono-num text-slate-500">
                        {preset.subheading}
                      </span>
                    </div>
                    <h4 className="text-base font-bold text-slate-50 leading-snug group-hover:text-sky-300 transition-colors">
                      {preset.hook}
                    </h4>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      {preset.headline}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {preset.trendIds.map((id) => {
                        const t = trendById.get(id);
                        if (!t) return null;
                        return (
                          <span
                            key={id}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#070C18] border border-slate-800 text-slate-300"
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full"
                              style={{ backgroundColor: t.color }}
                            />
                            {t.name}
                          </span>
                        );
                      })}
                    </div>
                    <span className="text-xs font-semibold text-sky-400 group-hover:translate-x-0.5 transition-transform shrink-0">
                      Explore →
                    </span>
                  </div>
                </div>
              </button>
            </article>
          ))}
        </div>
      </section>

      {/* Community & Featured AI Stories */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Community &amp; AI Discoveries
          </h3>
          <span className="text-[11px] text-slate-500">
            Ranked by shares · verified against dataset numbers
          </span>
        </div>

        {loading ? (
          <div className="bg-[#0F172A] rounded-2xl border border-slate-800 p-6 text-center text-xs text-slate-400">
            Loading community stories…
          </div>
        ) : community.length === 0 ? (
          <div className="bg-[#0F172A] rounded-2xl border border-slate-800 p-6 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-200">
              Create the next featured comparison
            </p>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Pair any two datasets in the Explorer and click{" "}
              <strong className="text-slate-200">Share Card → ✨ Suggest with AI</strong>{" "}
              to publish a new verified story to this gallery.
            </p>
            <button
              type="button"
              onClick={onBackToExplorer}
              className="ui-btn mt-1 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-sky-500/15 border border-sky-400/35 text-sky-300 hover:bg-sky-500/25 cursor-pointer"
            >
              Build a custom comparison →
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {community.map((row) => {
              const storyObj = buildCommunityStoryObj(row);
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => onOpenStory(storyObj)}
                  className="text-left p-4 rounded-2xl bg-[#0F172A] border border-slate-800 hover:border-sky-400/50 transition-colors space-y-2 cursor-pointer flex flex-col justify-between"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-400/30 text-indigo-300">
                        {row.status === "featured" ? "Featured" : "AI Story"}
                      </span>
                      <span className="text-[10px] font-mono-num text-slate-500">
                        {row.share_count} {row.share_count === 1 ? "share" : "shares"}
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-slate-100 leading-snug">
                      {row.story_json.hook}
                    </h4>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      {row.story_json.headline}
                    </p>
                  </div>
                  <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px]">
                    <span className="text-slate-500 truncate">
                      {row.trend_ids.length} datasets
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
    </main>
  );
}
