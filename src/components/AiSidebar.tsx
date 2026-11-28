import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { STARTER_PROMPTS } from "../data/builtinTrends";
import type { AxisMode, ChatUiMessage, SourceCitation, Trend } from "../types/trend";
import {
  DATASET_CATEGORIES,
  inferDatasetCategory,
  type DatasetCategory,
} from "../utils/categories";
import { MarkerIcon } from "./MarkerIcon";

const DEFAULT_VISIBLE_COUNT = 5;

interface AiSidebarProps {
  trends: Trend[];
  messages: ChatUiMessage[];
  isLoading: boolean;
  geminiConfigured: boolean | null;
  dbSource: "loading" | "supabase" | "fallback";
  dbWarning: string | null;
  modelName: string;
  activeCount: number;
  yMode: AxisMode;
  focusTrigger: number;
  onToggleTrend: (id: string) => void;
  onRemoveCustomTrend: (id: string) => void;
  onSendMessage: (text: string) => void;
  onClearChat: () => void;
  onSwitchToRelative: () => void;
}

function renderFormattedText(text: string) {
  const lines = text.split("\n");
  return lines.map((line, lineIdx) => {
    const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return (
      <Fragment key={lineIdx}>
        {tokens.map((token, tokenIdx) => {
          if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
            return (
              <strong key={tokenIdx} className="font-semibold text-slate-900">
                {token.slice(2, -2)}
              </strong>
            );
          }
          if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
            return (
              <code
                key={tokenIdx}
                className="font-mono-num text-[11px] bg-slate-200/70 px-1 py-0.5 rounded"
              >
                {token.slice(1, -1)}
              </code>
            );
          }
          return <Fragment key={tokenIdx}>{token}</Fragment>;
        })}
        {lineIdx < lines.length - 1 && <br />}
      </Fragment>
    );
  });
}

function SourceList({ sources }: { sources: SourceCitation[] }) {
  if (sources.length === 0) return null;
  return (
    <div className="mt-2 pt-2 border-t border-slate-200/70 flex flex-wrap items-center gap-1.5">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
        Sources:
      </span>
      {sources.map((src) => (
        <a
          key={src.url}
          href={src.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-medium text-blue-700 hover:bg-blue-50 hover:border-blue-300"
        >
          <span className="truncate max-w-[140px]">{src.title}</span>
          <span aria-hidden="true">↗</span>
        </a>
      ))}
    </div>
  );
}

function getOomGainText(trend: Trend): string {
  if (trend.points.length < 2) return "";
  const first = Math.max(1e-12, trend.points[0].value);
  const last = Math.max(1e-12, trend.points[trend.points.length - 1].value);
  const gain = Math.log10(last / first);
  return `${gain >= 0 ? "+" : ""}${gain.toFixed(1)} OoM`;
}

export function AiSidebar({
  trends,
  messages,
  isLoading,
  geminiConfigured,
  dbSource,
  dbWarning,
  modelName,
  activeCount,
  yMode,
  focusTrigger,
  onToggleTrend,
  onRemoveCustomTrend,
  onSendMessage,
  onClearChat,
  onSwitchToRelative,
}: AiSidebarProps) {
  const [panelTab, setPanelTab] = useState<"explore" | "chat">("explore");
  const [searchQuery, setSearchQuery] = useState("");
  const [category, setCategory] = useState<DatasetCategory>("all");
  const [showAll, setShowAll] = useState(false);

  const [chatInput, setChatInput] = useState("");
  const [highlightSearch, setHighlightSearch] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const chatTextareaRef = useRef<HTMLTextAreaElement>(null);

  const hasChatActivity = messages.length > 0 || isLoading;

  useEffect(() => {
    if (scrollRef.current && panelTab === "chat") {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isLoading, panelTab]);

  useEffect(() => {
    if (focusTrigger === 0) return;
    setPanelTab("explore");
    setTimeout(() => searchInputRef.current?.focus(), 20);
    setHighlightSearch(true);
    const t = setTimeout(() => setHighlightSearch(false), 1200);
    return () => clearTimeout(t);
  }, [focusTrigger]);

  // Compute category counts
  const categoryCounts = useMemo(() => {
    const counts: Record<DatasetCategory, number> = {
      all: trends.length,
      tech: 0,
      humanity: 0,
      energy_space: 0,
    };
    for (const t of trends) {
      counts[inferDatasetCategory(t)]++;
    }
    return counts;
  }, [trends]);

  // Filter datasets by instant search query + category
  const filteredTrends = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return trends.filter((t) => {
      if (!q && category !== "all" && inferDatasetCategory(t) !== category) {
        return false;
      }
      if (!q) return true;
      const haystack = `${t.name} ${t.unit} ${t.shortUnit} ${t.description}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [trends, searchQuery, category]);

  // In default browse view (no search query), show curated featured examples first + Show All toggle
  const visibleTrends = useMemo(() => {
    const q = searchQuery.trim();
    if (q || showAll) return filteredTrends;
    // Prioritize unplotted interesting datasets + active ones cleanly within top 5
    const unplotted = filteredTrends.filter((t) => !t.active);
    const plotted = filteredTrends.filter((t) => t.active);
    const featured = [...unplotted.slice(0, 4), ...plotted.slice(0, 1)];
    if (featured.length < DEFAULT_VISIBLE_COUNT) {
      for (const t of filteredTrends) {
        if (!featured.some((f) => f.id === t.id)) featured.push(t);
        if (featured.length >= DEFAULT_VISIBLE_COUNT) break;
      }
    }
    return featured.slice(0, DEFAULT_VISIBLE_COUNT);
  }, [filteredTrends, searchQuery, showAll]);

  const hiddenCount = Math.max(0, filteredTrends.length - visibleTrends.length);

  const launchAiResearch = (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || isLoading) return;
    setSearchQuery("");
    setPanelTab("chat");
    onSendMessage(trimmed);
  };

  const submitChatFollowUp = () => {
    const trimmed = chatInput.trim();
    if (!trimmed || isLoading) return;
    setChatInput("");
    if (chatTextareaRef.current) {
      chatTextareaRef.current.style.height = "auto";
    }
    onSendMessage(trimmed);
  };

  const needsSchema =
    dbSource === "fallback" &&
    Boolean(dbWarning && /trends|schema cache|relation/i.test(dbWarning));

  return (
    <aside className="w-full lg:w-[35%] xl:w-[33%] shrink-0 bg-white rounded-2xl border border-slate-200/80 shadow-xs flex flex-col overflow-hidden lg:sticky lg:top-4 h-[600px] lg:h-[calc(100vh-100px)] lg:min-h-[580px]">
      {/* Unified Header with Explore / AI Chat Switcher */}
      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/60">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-xs shrink-0">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 3l1.912 5.813a2 2 0 0 0 1.275 1.275L21 12l-5.813 1.912a2 2 0 0 0-1.275 1.275L12 21l-1.912-5.813a2 2 0 0 0-1.275-1.275L3 12l5.813-1.912a2 2 0 0 0 1.275-1.275L12 3z" />
            </svg>
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 leading-tight truncate">
              Explore &amp; AI Researcher
            </h2>
            <p className="text-[11px] text-slate-500 truncate">
              {trends.length} datasets{dbSource === "supabase" ? " · Supabase" : ""} · {modelName}
            </p>
          </div>
        </div>

        {/* Mode Tabs: Explore Library vs AI Chat */}
        <div
          className="inline-flex p-0.5 rounded-xl bg-slate-200/70 shrink-0"
          role="tablist"
          aria-label="Sidebar view"
        >
          <button
            type="button"
            role="tab"
            aria-selected={panelTab === "explore"}
            onClick={() => setPanelTab("explore")}
            className={
              panelTab === "explore"
                ? "ui-btn px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white text-slate-900 shadow-xs cursor-pointer"
                : "ui-btn px-2.5 py-1 rounded-lg text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            }
          >
            Explore
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={panelTab === "chat"}
            onClick={() => setPanelTab("chat")}
            className={
              panelTab === "chat"
                ? "ui-btn px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white text-slate-900 shadow-xs cursor-pointer inline-flex items-center gap-1"
                : "ui-btn px-2.5 py-1 rounded-lg text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer inline-flex items-center gap-1"
            }
          >
            <span>AI Chat</span>
            {messages.length > 0 && (
              <span className="text-[9px] font-mono-num px-1 rounded-full bg-blue-100 text-blue-700">
                {messages.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Status Banners if misconfigured */}
      {geminiConfigured === false && (
        <div className="px-3.5 py-2 bg-amber-50 border-b border-amber-200/80 text-[11px] text-amber-800 leading-snug">
          <strong className="font-semibold">API key not set:</strong> Add{" "}
          <code className="font-mono-num bg-amber-100 px-1 rounded">
            GEMINI_API_KEY
          </code>{" "}
          to enable live AI research.
        </div>
      )}
      {needsSchema && (
        <div className="px-3.5 py-2 bg-blue-50 border-b border-blue-200/80 text-[11px] text-blue-800 leading-snug">
          <strong className="font-semibold">Supabase table pending:</strong> Run{" "}
          <code className="font-mono-num bg-blue-100 px-1 rounded">
            supabase/schema.sql
          </code>{" "}
          to enable shared persistence.
        </div>
      )}

      {panelTab === "explore" ? (
        /* UNIFIED EXPLORE + GOOGLE-STYLE OMNI-SEARCH VIEW */
        <div className="flex-1 flex flex-col min-h-0">
          {/* Big Google-Style Omni-Search Box */}
          <div className="p-3.5 pb-3 border-b border-slate-100 bg-gradient-to-b from-slate-50/50 to-white">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (searchQuery.trim()) {
                  launchAiResearch(searchQuery);
                }
              }}
              className={`flex items-center gap-2 bg-white rounded-2xl border-2 px-3.5 py-2.5 shadow-sm hover:shadow transition-all ${
                highlightSearch
                  ? "border-blue-500 ring-4 ring-blue-500/15"
                  : "border-slate-200 focus-within:border-blue-500 focus-within:ring-4 focus-within:ring-blue-500/15"
              }`}
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="text-slate-400 shrink-0"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>

              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search ${trends.length} datasets or ask AI for any trend...`}
                className="flex-1 min-w-0 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                aria-label="Search datasets or research a new dataset with AI"
              />

              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="text-slate-400 hover:text-slate-600 text-sm font-bold px-1 cursor-pointer"
                  aria-label="Clear search"
                >
                  ×
                </button>
              )}

              <button
                type="submit"
                disabled={!searchQuery.trim() || isLoading}
                className="ui-btn px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed shrink-0 cursor-pointer"
              >
                Ask AI
              </button>
            </form>

            {/* Category Filter Chips (when not actively filtering by text) */}
            {!searchQuery.trim() && (
              <div
                className="mt-2.5 flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label="Filter datasets by category"
              >
                {DATASET_CATEGORIES.map((cat) => {
                  const selected = category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setCategory(cat.id);
                        setShowAll(false);
                      }}
                      className={
                        selected
                          ? "ui-btn px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-900 text-white cursor-pointer"
                          : "ui-btn px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
                      }
                    >
                      {cat.label}{" "}
                      <span className="opacity-65 font-mono-num">
                        ({categoryCounts[cat.id]})
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Scrollable Dataset Results + AI Research CTA */}
          <div className="flex-1 overflow-y-auto custom-scroll p-3.5 space-y-2">
            {/* Direct AI Research Banner whenever user types a query */}
            {searchQuery.trim() && (
              <button
                type="button"
                disabled={isLoading}
                onClick={() => launchAiResearch(searchQuery)}
                className="ui-btn w-full text-left p-3 rounded-xl bg-gradient-to-r from-blue-50 to-indigo-50/70 border border-blue-200 hover:border-blue-400 hover:shadow-xs flex items-center justify-between gap-2.5 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-blue-900 flex items-center gap-1.5">
                    <span>✨ Research &ldquo;{searchQuery.trim()}&rdquo; with Gemini AI</span>
                  </div>
                  <p className="text-[11px] text-blue-700/80 mt-0.5">
                    Plots historical milestones &amp; saves automatically to Supabase
                  </p>
                </div>
                <span className="text-blue-700 font-bold text-sm shrink-0">→</span>
              </button>
            )}

            {/* Section label */}
            <div className="flex items-center justify-between pt-0.5 px-0.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {searchQuery.trim()
                  ? `Matching in Library (${filteredTrends.length})`
                  : showAll
                    ? `All Datasets (${filteredTrends.length})`
                    : `Featured Datasets (${visibleTrends.length} of ${filteredTrends.length})`}
              </span>
              {!searchQuery.trim() && filteredTrends.length > DEFAULT_VISIBLE_COUNT && (
                <button
                  type="button"
                  onClick={() => setShowAll((s) => !s)}
                  className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  {showAll ? "Show fewer ▴" : `Show all (${filteredTrends.length}) ▾`}
                </button>
              )}
            </div>

            {visibleTrends.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                No matching dataset in your library yet—click{" "}
                <strong className="text-blue-700">Research with Gemini AI</strong>{" "}
                above to create it!
              </div>
            ) : (
              <div className="space-y-1.5">
                {visibleTrends.map((trend) => (
                  <div
                    key={trend.id}
                    className={`group rounded-xl border px-3 py-2 flex items-center justify-between gap-2 transition-colors ${
                      trend.active
                        ? "border-slate-300 bg-slate-50/90"
                        : "border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50/50"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onToggleTrend(trend.id)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5">
                        <MarkerIcon
                          shape={trend.marker}
                          color={trend.color}
                          size={10}
                        />
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {trend.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-slate-500 font-mono-num">
                        <span>{trend.shortUnit}</span>
                        <span>·</span>
                        <span className="text-blue-700 font-semibold">
                          {getOomGainText(trend)}
                        </span>
                        {trend.isCustom && (
                          <>
                            <span>·</span>
                            <span className="text-emerald-700">AI</span>
                          </>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-pressed={trend.active}
                        onClick={() => onToggleTrend(trend.id)}
                        className={
                          trend.active
                            ? "ui-btn px-2.5 py-1 rounded-lg text-[11px] font-semibold text-white cursor-pointer"
                            : "ui-btn px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 text-slate-700 hover:bg-slate-900 hover:text-white cursor-pointer"
                        }
                        style={
                          trend.active
                            ? { backgroundColor: trend.color }
                            : undefined
                        }
                      >
                        {trend.active ? "Plotted ✓" : "+ Plot"}
                      </button>

                      {trend.isCustom && (
                        <button
                          type="button"
                          title={`Delete ${trend.name} from Supabase library`}
                          aria-label={`Delete ${trend.name} from library`}
                          onClick={() => onRemoveCustomTrend(trend.id)}
                          className="ui-btn p-1 rounded-lg text-slate-300 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <svg
                            width="12"
                            height="12"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M3 6h18" />
                            <path d="M8 6V4h8v2" />
                            <path d="M19 6l-1 14H6L5 6" />
                          </svg>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Show More button at bottom of preview list */}
            {!searchQuery.trim() && hiddenCount > 0 && (
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="ui-btn w-full py-2 rounded-xl border border-dashed border-slate-300 text-xs font-medium text-slate-600 hover:text-slate-900 hover:border-slate-400 hover:bg-slate-50 cursor-pointer"
              >
                Show {hiddenCount} more dataset{hiddenCount === 1 ? "" : "s"} ▾
              </button>
            )}
          </div>

          {/* Footer: Quick-Add New AI Ideas */}
          <div className="px-3.5 py-2.5 border-t border-slate-100 bg-slate-50/50">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Or research a new dataset with AI
            </div>
            <div className="flex flex-wrap gap-1.5">
              {STARTER_PROMPTS.map((chip) => (
                <button
                  key={chip.prompt}
                  type="button"
                  disabled={isLoading}
                  onClick={() => launchAiResearch(chip.prompt)}
                  className="ui-btn text-[11px] font-medium px-2.5 py-1 rounded-full bg-white border border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-700 hover:bg-blue-50/50 disabled:opacity-50 cursor-pointer"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        /* AI CHAT VIEW */
        <div className="flex-1 flex flex-col min-h-0">
          {hasChatActivity && (
            <div className="px-4 py-1.5 border-b border-slate-100 flex items-center justify-between bg-white">
              <button
                type="button"
                onClick={() => setPanelTab("explore")}
                className="text-[11px] font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                ← Back to Library ({trends.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearChat();
                  setPanelTab("explore");
                }}
                className="text-[11px] font-medium text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                Clear chat
              </button>
            </div>
          )}

          {!hasChatActivity ? (
            <div className="flex-1 flex flex-col justify-center items-center px-5 py-8 text-center">
              <h3 className="text-base font-bold text-slate-900">
                Ask Gemini about the chart
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-xs">
                Request any new historical trend or ask analytical questions
                comparing the curves on screen.
              </p>
              <div className="flex flex-wrap justify-center gap-1.5 mt-4">
                {STARTER_PROMPTS.map((chip) => (
                  <button
                    key={chip.prompt}
                    type="button"
                    onClick={() => launchAiResearch(chip.prompt)}
                    className="ui-btn text-[11px] font-medium px-2.5 py-1 rounded-full bg-white border border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-700 cursor-pointer"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div
              ref={scrollRef}
              className="flex-1 overflow-y-auto custom-scroll p-4 space-y-3.5"
            >
              {messages.map((msg) => {
                if (msg.role === "user") {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[88%] bg-slate-900 text-white rounded-2xl rounded-tr-sm px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed shadow-xs">
                        {msg.text}
                      </div>
                    </div>
                  );
                }

                const cardTrend = msg.addedTrend ?? msg.existingTrend;
                const isDuplicateCard = Boolean(
                  msg.isDuplicate && msg.existingTrend
                );
                const oomSpan = cardTrend
                  ? Math.log10(
                      cardTrend.points[cardTrend.points.length - 1].value /
                        cardTrend.points[0].value
                    )
                  : 0;
                const msgSources = msg.sources ?? cardTrend?.sources ?? [];

                return (
                  <div key={msg.id} className="flex flex-col gap-2 items-start">
                    <div
                      className={
                        msg.isError
                          ? "max-w-[94%] bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed"
                          : "max-w-[94%] bg-slate-50 border border-slate-200/70 text-slate-700 rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed"
                      }
                    >
                      {msg.title && (
                        <p className="font-semibold text-slate-900 mb-1">
                          {msg.title}
                        </p>
                      )}
                      <div>{renderFormattedText(msg.text)}</div>
                      {!cardTrend && msgSources.length > 0 && (
                        <SourceList sources={msgSources} />
                      )}
                    </div>

                    {cardTrend && (
                      <div className="w-full max-w-[94%] bg-white border border-slate-200 rounded-2xl p-3 shadow-xs">
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <MarkerIcon
                              shape={cardTrend.marker}
                              color={cardTrend.color}
                              size={11}
                            />
                            <span className="text-xs font-semibold text-slate-900 truncate">
                              {cardTrend.name}
                            </span>
                          </div>
                          <span
                            className={
                              isDuplicateCard
                                ? "text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 shrink-0"
                                : "text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0"
                            }
                          >
                            {isDuplicateCard
                              ? "Already in Library"
                              : msg.persistedToDb
                                ? "Saved to DB"
                                : "Added to Chart"}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 font-mono-num">
                          <span>Unit: {cardTrend.unit}</span>
                          <span>·</span>
                          <span>{cardTrend.points.length} pts</span>
                          <span>·</span>
                          <span className="font-semibold text-blue-700">
                            {oomSpan >= 0 ? "+" : ""}
                            {oomSpan.toFixed(1)} OoM
                          </span>
                        </div>

                        {msgSources.length > 0 && (
                          <SourceList sources={msgSources} />
                        )}

                        {activeCount > 3 && yMode === "multi" && (
                          <button
                            type="button"
                            onClick={onSwitchToRelative}
                            className="ui-btn mt-2.5 w-full py-1.5 px-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200/80 text-[11px] font-semibold cursor-pointer"
                          >
                            Switch to Relative (+OoM) Mode to Compare All Curves
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {isLoading && (
                <div className="flex justify-start">
                  <div className="bg-slate-50 border border-slate-200/80 rounded-2xl rounded-tl-sm px-4 py-3 flex items-center gap-1.5">
                    <span className="typing-dot w-1.5 h-1.5 rounded-full bg-blue-600 inline-block" />
                    <span className="typing-dot w-1.5 h-1.5 rounded-full bg-blue-600 inline-block" />
                    <span className="typing-dot w-1.5 h-1.5 rounded-full bg-blue-600 inline-block" />
                    <span className="text-[11px] text-slate-400 ml-1.5">
                      Researching &amp; grounding historical milestones...
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Prominent Bottom Chat Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitChatFollowUp();
            }}
            className="p-3 border-t border-slate-200/80 bg-white"
          >
            <div className="flex items-end gap-2 rounded-2xl border-2 border-slate-200 focus-within:border-blue-500 focus-within:ring-4 focus-within:ring-blue-500/15 p-2 pl-3.5 transition-all bg-slate-50/70 focus-within:bg-white">
              <textarea
                ref={chatTextareaRef}
                rows={1}
                value={chatInput}
                onChange={(e) => {
                  setChatInput(e.target.value);
                  e.target.style.height = "auto";
                  e.target.style.height = `${Math.min(120, e.target.scrollHeight)}px`;
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    submitChatFollowUp();
                  }
                }}
                placeholder="Ask a follow-up or research another dataset..."
                className="flex-1 resize-none bg-transparent py-1.5 text-sm leading-snug text-slate-900 placeholder:text-slate-400 focus:outline-none min-h-[34px] max-h-28"
              />
              <button
                type="submit"
                disabled={isLoading || !chatInput.trim()}
                className="ui-btn h-9 px-4 rounded-xl bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed flex items-center justify-center shrink-0 cursor-pointer shadow-xs"
              >
                <span>Send</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </aside>
  );
}
