import { useEffect, useState } from "react";
import { STORY_PRESETS, type StoryPreset } from "../data/stories";
import type { AxisMode, Story, TimeWindowId, Trend } from "../types/trend";

export interface RankedComboItem {
  combo_key: string;
  trend_ids: string[];
  time_window: string;
  y_mode: string;
  story_id: string | null;
  view_count: number;
  share_count: number;
  trendingScore: number;
  topScore: number;
}

export interface StoredStorySummary {
  id: string;
  trend_ids: string[];
  time_window: string;
  story_json: {
    hook: string;
    headline: string;
    title?: string;
    suggestedMode?: AxisMode;
  };
  source: "curated" | "ai" | "template";
  status: string;
  share_count: number;
}

interface TrendingShelfProps {
  trends: Trend[];
  activeStoryId: string;
  onSelectStory: (story: StoryPreset | Story) => void;
  onSurpriseMe: () => void;
  onOpenGallery: () => void;
}

const VALID_WINDOWS = new Set<TimeWindowId>([
  "full",
  "holocene",
  "modern",
  "century",
]);

function MiniSparkline({ trend }: { trend: Trend | undefined }) {
  if (!trend || trend.points.length < 2) return null;
  const logs = trend.points.map((p) => Math.log10(Math.max(1e-12, p.value)));
  const minL = Math.min(...logs);
  const maxL = Math.max(...logs);
  const span = Math.max(0.5, maxL - minL);
  const pts = logs
    .map((l, idx) => {
      const x = 2 + (idx / (logs.length - 1)) * 44;
      const y = 18 - ((l - minL) / span) * 14;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg width="48" height="20" viewBox="0 0 48 20" className="shrink-0" aria-hidden="true">
      <polyline
        fill="none"
        stroke={trend.color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

export function TrendingShelf({
  trends,
  activeStoryId,
  onSelectStory,
  onSurpriseMe,
  onOpenGallery,
}: TrendingShelfProps) {
  const [combos, setCombos] = useState<RankedComboItem[]>([]);
  const [storedStories, setStoredStories] = useState<StoredStorySummary[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/stories?sort=trending")
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            combos?: RankedComboItem[];
            stories?: StoredStorySummary[];
          } | null
        ) => {
          if (cancelled || !data) return;
          if (Array.isArray(data.combos)) setCombos(data.combos);
          if (Array.isArray(data.stories)) setStoredStories(data.stories);
        }
      )
      .catch(() => {
        // Non-blocking shelf hydration
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const trendById = new Map(trends.map((t) => [t.id, t]));
  const storyById = new Map(storedStories.map((s) => [s.id, s]));

  // Build 6-8 crisp desktop shelf cards: live trending combos (with stories) + curated first set
  const cards: Array<{
    key: string;
    story: StoryPreset | Story;
    primaryTrend: Trend | undefined;
    badge: string | null;
  }> = [];
  const seenKeys = new Set<string>();

  for (const preset of STORY_PRESETS) {
    const comboMatch = combos.find((c) => c.story_id === preset.id);
    const views = comboMatch?.view_count ?? 0;
    const shares = comboMatch?.share_count ?? 0;
    const badge =
      shares >= 50
        ? `${shares.toLocaleString("en-US")} shares`
        : views >= 50
          ? `${views.toLocaleString("en-US")} views`
          : null;
    seenKeys.add(preset.id);
    cards.push({
      key: preset.id,
      story: preset,
      primaryTrend: trendById.get(preset.trendIds[0]),
      badge,
    });
  }

  for (const c of combos) {
    if (cards.length >= 7) break;
    if (c.story_id && seenKeys.has(c.story_id)) continue;
    const stored = c.story_id ? storyById.get(c.story_id) : undefined;
    const validTrends = c.trend_ids
      .map((id) => trendById.get(id))
      .filter((t): t is Trend => Boolean(t));
    if (validTrends.length === 0) continue;

    const win: TimeWindowId = VALID_WINDOWS.has(c.time_window as TimeWindowId)
      ? (c.time_window as TimeWindowId)
      : "full";
    const mode: AxisMode =
      c.y_mode === "relative" || c.y_mode === "normalized" ? c.y_mode : "multi";
    const id = c.story_id || c.combo_key;
    seenKeys.add(id);

    const synthetic: Story = {
      id,
      label: stored?.story_json.title || validTrends.map((t) => t.name).join(" vs. "),
      shortLabel: "Trending",
      trendIds: validTrends.map((t) => t.id),
      pinnedTrendIds: validTrends.slice(0, 2).map((t) => t.id),
      yOffsets: {},
      timeWindow: win,
      p: 0.55,
      yMode: mode,
      yRatio: 1.0,
      hook:
        stored?.story_json.hook ||
        `${validTrends[0].name}${validTrends[1] ? ` vs. ${validTrends[1].name}` : ""}`,
      headline:
        stored?.story_json.headline ||
        "Trending community comparison on Humanity Curve.",
      frameLine:
        "2 million years of human history on one fair log scale, where every era gets room.",
      theme: "dark",
      showCredit: true,
      source: stored ? "ai" : "template",
    };

    const badge =
      c.share_count >= 50
        ? `${c.share_count.toLocaleString("en-US")} shares`
        : c.view_count >= 50
          ? `${c.view_count.toLocaleString("en-US")} views`
          : "Trending";

    cards.push({
      key: c.combo_key,
      story: synthetic,
      primaryTrend: validTrends[0],
      badge,
    });
  }

  return (
    <section
      className="hidden lg:block mb-3"
      aria-label="Trending stories shelf"
    >
      <div className="flex items-center justify-between mb-1.5 px-0.5">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Trending &amp; Featured Stories
          </span>
          <button
            type="button"
            onClick={onOpenGallery}
            className="text-[11px] text-sky-400 hover:underline font-medium cursor-pointer"
          >
            View all in Gallery →
          </button>
        </div>

        <button
          type="button"
          onClick={onSurpriseMe}
          className="ui-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-indigo-500/15 border border-indigo-400/35 text-indigo-200 hover:bg-indigo-500/25 cursor-pointer"
        >
          <span>🎲 Surprise me</span>
        </button>
      </div>

      <div className="flex items-stretch gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {cards.map((item) => {
          const isActive = item.story.id === activeStoryId;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelectStory(item.story)}
              className={
                isActive
                  ? "ui-btn text-left w-56 shrink-0 p-2.5 rounded-xl bg-sky-500/12 border border-sky-400/50 flex flex-col justify-between gap-1.5 cursor-pointer"
                  : "ui-btn text-left w-56 shrink-0 p-2.5 rounded-xl bg-[#0F172A] border border-slate-800/90 hover:border-slate-600 flex flex-col justify-between gap-1.5 cursor-pointer"
              }
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-sky-400 truncate">
                  {item.story.shortLabel}
                </span>
                <MiniSparkline trend={item.primaryTrend} />
              </div>
              <div className="text-xs font-semibold text-slate-100 leading-snug line-clamp-2">
                {item.story.hook}
              </div>
              {item.badge && (
                <div className="text-[10px] font-mono-num text-slate-400">
                  {item.badge}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
