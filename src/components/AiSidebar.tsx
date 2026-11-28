import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { STARTER_PROMPTS } from "../data/builtinTrends";
import type {
  AiSuggestedAction,
  AxisMode,
  ChatUiMessage,
  SavedCard,
  SourceCitation,
  Story,
  Trend,
} from "../types/trend";
import {
  DATASET_CATEGORIES,
  inferDatasetCategory,
  type DatasetCategory,
} from "../utils/categories";
import { getSessionUserDatasets } from "../utils/cardMetrics";
import { formatCanonicalMultiplier } from "../utils/multiplierMath";
import { MarkerIcon } from "./MarkerIcon";

const DEFAULT_VISIBLE_COUNT = 6;

interface AiSidebarProps {
  trends: Trend[];
  datasetRankOrder?: Record<string, number>;
  messages: ChatUiMessage[];
  isLoading: boolean;
  geminiConfigured: boolean | null;
  dbSource: "loading" | "supabase" | "fallback";
  dbWarning: string | null;
  modelName: string;
  activeCount: number;
  yMode: AxisMode;
  focusTrigger: number;
  isAdmin?: boolean;
  onClose?: () => void;
  onToggleTrend: (id: string) => void;
  onRemoveCustomTrend: (id: string) => void;
  onSendMessage: (text: string, opts?: { mode?: "new_card" | "add" }) => void;
  onClearChat: () => void;
  onSwitchToRelative: () => void;
  onOptimizeView?: () => void;
  onOpenShare?: () => void;
  savedCards?: SavedCard[];
  onLoadSavedCard?: (story: Story) => void;
  onDeleteSavedCard?: (id: string) => void;
}

function renderFormattedText(text: string) {
  const lines = text.split("\n");
  return lines.map((line, lineIdx) => {
    const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return (
      <Fragment key={lineIdx}>
        {tokens.map((token, tokenIdx) => {
          if (
            token.startsWith("**") &&
            token.endsWith("**") &&
            token.length > 4
          ) {
            return (
              <strong key={tokenIdx} className="font-semibold text-[var(--hc-text)]">
                {token.slice(2, -2)}
              </strong>
            );
          }
          if (
            token.startsWith("`") &&
            token.endsWith("`") &&
            token.length > 2
          ) {
            return (
              <code
                key={tokenIdx}
                className="font-mono-num text-[11px] bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-accent)] px-1 py-0.5 rounded"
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
    <div className="mt-2 pt-2 border-t border-[var(--hc-rule)] flex flex-wrap items-center gap-1.5">
      {sources.map((src) => (
        <a
          key={src.url}
          href={src.url}
          target="_blank"
          rel="noopener noreferrer"
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-medium ${
            src.unverified
              ? "bg-amber-50 border-amber-300 text-amber-900 hover:border-amber-500"
              : "bg-[var(--hc-subtle)] border-[var(--hc-rule)] text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:border-[var(--hc-text)]"
          }`}
        >
          <span className="truncate max-w-[130px]">{src.title}</span>
          {src.unverified && (
            <span className="px-1 py-px rounded bg-amber-200/80 text-amber-900 text-[9px] font-semibold">
              Unverified
            </span>
          )}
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
  return formatCanonicalMultiplier(last / first);
}

export function AiSidebar({
  trends,
  datasetRankOrder,
  messages,
  isLoading,
  geminiConfigured,
  dbSource,
  dbWarning,
  activeCount,
  yMode,
  focusTrigger,
  isAdmin = false,
  onClose,
  onToggleTrend,
  onRemoveCustomTrend,
  onSendMessage,
  onClearChat,
  onSwitchToRelative,
  onOptimizeView,
  onOpenShare,
  savedCards = [],
  onLoadSavedCard,
  onDeleteSavedCard,
}: AiSidebarProps) {
  const [query, setQuery] = useState("");
  const [aiMode, setAiMode] = useState<"new_card" | "add">("new_card");
  const [category, setCategory] = useState<DatasetCategory>("all");
  const [showAll, setShowAll] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [highlightInput, setHighlightInput] = useState(false);
  const [loadingStep, setLoadingStep] = useState<0 | 1 | 2>(0);

  const inputRef = useRef<HTMLInputElement>(null);

  // WP6: Step progress while generating ("Finding sources" -> "Checking numbers" -> "Drawing")
  useEffect(() => {
    if (!isLoading) {
      setLoadingStep(0);
      return;
    }
    setLoadingStep(0);
    const t1 = window.setTimeout(() => setLoadingStep(1), 2200);
    const t2 = window.setTimeout(() => setLoadingStep(2), 4800);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [isLoading]);

  useEffect(() => {
    if (focusTrigger === 0) return;
    setTimeout(() => inputRef.current?.focus(), 20);
    setHighlightInput(true);
    const t = setTimeout(() => setHighlightInput(false), 1200);
    return () => clearTimeout(t);
  }, [focusTrigger]);

  // Separate session-created "Your cards" (visible at top only to this visitor)
  // and sort public datasets by popularity + editorial ranking
  const sessionUserIds = useMemo(() => getSessionUserDatasets(), [trends.length]);

  const sortedTrends = useMemo(() => {
    if (!datasetRankOrder || Object.keys(datasetRankOrder).length === 0) {
      return trends;
    }
    return [...trends].sort((a, b) => {
      const ra = datasetRankOrder[a.id] ?? 9999;
      const rb = datasetRankOrder[b.id] ?? 9999;
      return ra - rb;
    });
  }, [trends, datasetRankOrder]);

  // Instant search + category filter over existing library
  const filteredTrends = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortedTrends.filter((t) => {
      if (!q && category !== "all" && inferDatasetCategory(t) !== category) {
        return false;
      }
      if (!q) return true;
      const haystack =
        `${t.name} ${t.unit} ${t.shortUnit} ${t.description}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [sortedTrends, query, category]);

  const yourSessionTrends = useMemo(
    () => filteredTrends.filter((t) => sessionUserIds.has(t.id)),
    [filteredTrends, sessionUserIds]
  );

  const publicFilteredTrends = useMemo(
    () => filteredTrends.filter((t) => !sessionUserIds.has(t.id)),
    [filteredTrends, sessionUserIds]
  );

  // Curated concise preview when browsing without a search query
  const visibleTrends = useMemo(() => {
    const q = query.trim();
    if (q || showAll) return publicFilteredTrends;
    const unplotted = publicFilteredTrends.filter((t) => !t.active);
    const plotted = publicFilteredTrends.filter((t) => t.active);
    const featured = [...unplotted.slice(0, 4), ...plotted.slice(0, 2)];
    if (featured.length < DEFAULT_VISIBLE_COUNT) {
      for (const t of publicFilteredTrends) {
        if (!featured.some((f) => f.id === t.id)) featured.push(t);
        if (featured.length >= DEFAULT_VISIBLE_COUNT) break;
      }
    }
    return featured.slice(0, DEFAULT_VISIBLE_COUNT);
  }, [publicFilteredTrends, query, showAll]);

  // Latest AI response (plus optional collapsible history)
  const assistantMessages = useMemo(
    () => messages.filter((m) => m.role === "model"),
    [messages]
  );
  const latestReply =
    assistantMessages.length > 0
      ? assistantMessages[assistantMessages.length - 1]
      : null;
  const latestUserPrompt = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "user") return messages[i].text;
    }
    return null;
  }, [messages]);
  const hasAiActivity = isLoading || latestReply !== null;

  const submitAiQuery = (text: string, modeOverride?: "new_card" | "add") => {
    const trimmed = text.trim();
    if (!trimmed || isLoading) return;
    setQuery("");
    setShowHistory(false);
    onSendMessage(trimmed, { mode: modeOverride ?? aiMode });
  };

  const runSuggestedAction = (action: AiSuggestedAction) => {
    if (action.kind === "autofit") {
      onOptimizeView?.();
      onClose?.();
      return;
    }
    if (action.kind === "open_share") {
      onClose?.();
      onOpenShare?.();
      return;
    }
    if (action.prompt) {
      submitAiQuery(action.prompt, action.mode ?? "new_card");
    }
  };

  const needsSchema =
    dbSource === "fallback" &&
    Boolean(dbWarning && /trends|schema cache|relation/i.test(dbWarning));

  const trimmedQuery = query.trim();

  return (
    <aside className="w-full bg-[var(--hc-surface)] text-[var(--hc-text)] rounded-t-3xl lg:rounded-2xl border border-[var(--hc-rule)] shadow-2xl lg:shadow-xs flex flex-col overflow-hidden lg:sticky lg:top-4 max-h-[84vh] h-[84vh] lg:h-[calc(100vh-100px)] lg:max-h-none lg:min-h-[580px]">
      {/* Mobile Sheet Handle */}
      <div className="pt-2 pb-0.5 flex justify-center lg:hidden">
        <span className="w-10 h-1 rounded-full bg-[var(--hc-rule)]" aria-hidden="true" />
      </div>

      {/* Pure, Minimal Header */}
      <div className="px-4 pt-2.5 lg:pt-4 pb-3 space-y-3 border-b border-[var(--hc-rule)]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-sm font-semibold text-[var(--hc-text)] tracking-tight">
              Datasets &amp; AI Builder
            </h2>
            <span className="text-[11px] font-mono-num text-[var(--hc-text-secondary)]">
              {trends.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {hasAiActivity && !isLoading && (
              <button
                type="button"
                onClick={() => {
                  setShowHistory(false);
                  onClearChat();
                }}
                className="text-[11px] font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
              >
                Clear AI
              </button>
            )}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="ui-btn p-1 rounded-lg text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] cursor-pointer"
                aria-label="Close datasets sheet"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                >
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
        </div>

        {/* Single Unified Search & AI Create Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (trimmedQuery) {
              submitAiQuery(trimmedQuery);
            }
          }}
          className={`flex items-center gap-2 bg-[var(--hc-subtle)] rounded-xl border px-3 py-2 transition-all ${
            highlightInput
              ? "border-[var(--hc-accent)] ring-3 ring-[var(--hc-accent)]/20"
              : "border-[var(--hc-rule)] focus-within:border-[var(--hc-accent)]"
          }`}
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="text-[var(--hc-text-secondary)] shrink-0"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>

          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search or build a curve card with AI..."
            className="flex-1 min-w-0 bg-transparent text-sm text-[var(--hc-text)] placeholder:text-[var(--hc-text-secondary)] focus:outline-none"
            aria-label="Search existing datasets or build a new card with AI"
          />

          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="text-slate-500 hover:text-slate-200 text-sm leading-none px-1 cursor-pointer"
              aria-label="Clear search"
            >
              ×
            </button>
          )}

          {trimmedQuery && (
            <button
              type="submit"
              disabled={isLoading}
              className="ui-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-400 text-slate-950 text-[11px] font-bold hover:bg-sky-300 disabled:opacity-40 cursor-pointer shrink-0"
              title="Research & build this curve card with AI"
            >
              <svg
                width="11"
                height="11"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 3l1.912 5.813a2 2 0 0 0 1.275 1.275L21 12l-5.813 1.912a2 2 0 0 0-1.275 1.275L12 21l-1.912-5.813a2 2 0 0 0-1.275-1.275L3 12l5.813-1.912a2 2 0 0 0 1.275-1.275L12 3z" />
              </svg>
              <span>{aiMode === "new_card" ? "Build" : "Add"}</span>
            </button>
          )}
        </form>

        {/* Compact AI Mode Selector: New card (clean auto-fitted card) vs Add to chart */}
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--hc-subtle)] border border-[var(--hc-rule)]">
            <button
              type="button"
              aria-pressed={aiMode === "new_card"}
              onClick={() => setAiMode("new_card")}
              className={
                aiMode === "new_card"
                  ? "px-2.5 py-0.5 rounded-md font-semibold bg-[var(--hc-surface)] text-[var(--hc-text)] shadow-xs cursor-pointer"
                  : "px-2.5 py-0.5 rounded-md text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
              }
            >
              New card
            </button>
            <button
              type="button"
              aria-pressed={aiMode === "add"}
              onClick={() => setAiMode("add")}
              className={
                aiMode === "add"
                  ? "px-2.5 py-0.5 rounded-md font-semibold bg-[var(--hc-surface)] text-[var(--hc-text)] shadow-xs cursor-pointer"
                  : "px-2.5 py-0.5 rounded-md text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
              }
            >
              Add to chart
            </button>
          </div>
          <span className="text-[10px] text-[var(--hc-text-secondary)] truncate">
            {aiMode === "new_card" ? "Auto-fits clean 1–2 curves" : "Keeps active curves"}
          </span>
        </div>

        {/* Quiet Category Pills (hidden while actively searching) */}
        {!trimmedQuery && (
          <div
            className="flex flex-wrap items-center gap-1"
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
                      ? "ui-btn px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--hc-text)] text-[var(--hc-bg)] cursor-pointer"
                      : "ui-btn px-2.5 py-1 rounded-full text-[11px] font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] cursor-pointer"
                  }
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Config Warnings (only if something is actually misconfigured) */}
      {geminiConfigured === false && (
        <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-[11px] text-amber-900">
          Add <code className="font-mono-num">GEMINI_API_KEY</code> to create
          new datasets with AI.
        </div>
      )}
      {needsSchema && (
        <div className="px-4 py-2 bg-[var(--hc-subtle)] border-b border-[var(--hc-rule)] text-[11px] text-[var(--hc-text)]">
          Run <code className="font-mono-num">supabase/schema.sql</code> to save
          datasets to Supabase.
        </div>
      )}

      {/* Unified Scroll Body: Inline AI Result + Clean Dataset List */}
      <div className="flex-1 overflow-y-auto custom-scroll px-3 py-3 space-y-3">
        {/* Instant Create-with-AI Row while typing */}
        {trimmedQuery && (
          <button
            type="button"
            disabled={isLoading}
            onClick={() => submitAiQuery(trimmedQuery)}
            className="ui-btn w-full text-left px-3 py-2.5 rounded-xl bg-[var(--hc-accent)]/8 hover:bg-[var(--hc-accent)]/12 border border-[var(--hc-accent)]/30 flex items-center justify-between gap-2.5 cursor-pointer disabled:opacity-50"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-6 h-6 rounded-lg bg-[var(--hc-accent)] text-white flex items-center justify-center shrink-0">
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 3l1.912 5.813a2 2 0 0 0 1.275 1.275L21 12l-5.813 1.912a2 2 0 0 0-1.275 1.275L12 21l-1.912-5.813a2 2 0 0 0-1.275-1.275L3 12l5.813-1.912a2 2 0 0 0 1.275-1.275L12 3z" />
                </svg>
              </span>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--hc-text)] truncate">
                  Create &ldquo;{trimmedQuery}&rdquo; with AI
                </div>
                <div className="text-[11px] text-[var(--hc-text-secondary)]">
                  Finds authoritative sources, checks numbers &amp; draws live
                </div>
              </div>
            </div>
            <span className="text-[var(--hc-accent)] text-xs font-semibold shrink-0">
              →
            </span>
          </button>
        )}

        {/* Inline AI Loading / Step Progress Card (WP6) */}
        {isLoading && (
          <div className="rounded-xl border border-[var(--hc-accent)]/30 bg-[var(--hc-subtle)] px-3.5 py-3 space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="flex items-center gap-1 shrink-0">
                <span className="typing-dot w-1.5 h-1.5 rounded-full bg-[var(--hc-accent)] inline-block" />
                <span className="typing-dot w-1.5 h-1.5 rounded-full bg-[var(--hc-accent)] inline-block" />
                <span className="typing-dot w-1.5 h-1.5 rounded-full bg-[var(--hc-accent)] inline-block" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--hc-text)] truncate">
                  {latestUserPrompt
                    ? `Building “${latestUserPrompt}”…`
                    : "Building your curve…"}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-[11px]">
              {(["Finding sources", "Checking numbers", "Drawing"] as const).map(
                (stepLabel, idx) => {
                  const active = loadingStep === idx;
                  const done = loadingStep > idx;
                  return (
                    <span
                      key={stepLabel}
                      className={`px-2 py-0.5 rounded-full border ${
                        active
                          ? "border-[var(--hc-accent)] bg-[var(--hc-accent)]/10 text-[var(--hc-accent)] font-semibold"
                          : done
                            ? "border-[#1F7A4D]/30 bg-[#1F7A4D]/10 text-[#1F7A4D] font-medium"
                            : "border-[var(--hc-rule)] text-[var(--hc-text-secondary)]"
                      }`}
                    >
                      {done ? `✓ ${stepLabel}` : stepLabel}
                    </span>
                  );
                }
              )}
            </div>
          </div>
        )}

        {!isLoading && latestReply && (() => {
          const cardTrend = latestReply.addedTrend ?? latestReply.existingTrend;
          const isDuplicateCard = Boolean(
            latestReply.isDuplicate && latestReply.existingTrend
          );
          const msgSources = latestReply.sources ?? cardTrend?.sources ?? [];

          return (
            <div
              className={`rounded-xl border p-3 text-xs leading-relaxed ${
                latestReply.isError
                  ? "bg-rose-50 border-rose-200 text-rose-800"
                  : "bg-[var(--hc-surface)] border-[var(--hc-rule)] text-[var(--hc-text)]"
              }`}
            >
              <div className="flex items-start justify-between gap-2 mb-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  {cardTrend ? (
                    <>
                      <MarkerIcon
                        shape={cardTrend.marker}
                        color={cardTrend.color}
                        size={10}
                      />
                      <span className="font-semibold text-[var(--hc-text)] truncate">
                        {cardTrend.name}
                      </span>
                    </>
                  ) : (
                    <span className="font-semibold text-[var(--hc-text)]">
                      {latestReply.title ?? "AI Answer"}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {cardTrend && (
                    <span
                      className={
                        isDuplicateCard
                          ? "text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-300"
                          : cardTrend.status === "pending"
                            ? "text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-300"
                            : "text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-[#1F7A4D]/10 text-[#1F7A4D] border border-[#1F7A4D]/30"
                      }
                    >
                      {isDuplicateCard
                        ? "Exists"
                        : cardTrend.status === "pending"
                          ? "Unverified"
                          : latestReply.persistedToDb
                            ? "Saved"
                            : "Added"}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShowHistory(false);
                      onClearChat();
                    }}
                    className="text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] text-sm leading-none px-0.5 cursor-pointer"
                    aria-label="Dismiss AI result"
                    title="Dismiss"
                  >
                    ×
                  </button>
                </div>
              </div>

              <div>{renderFormattedText(latestReply.text)}</div>

              {/* Multi-curve pills when AI built a 2-curve card */}
              {latestReply.addedTrends && latestReply.addedTrends.length > 1 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {latestReply.addedTrends.map((t) => (
                    <span
                      key={t.id}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)]"
                    >
                      <MarkerIcon shape={t.marker} color={t.color} size={8} />
                      <span>{t.name}</span>
                    </span>
                  ))}
                </div>
              )}

              {msgSources.length > 0 && <SourceList sources={msgSources} />}

              {/* 1-Tap Action Chips: never leave AI replies as a dead-end wall of text */}
              <div className="mt-2.5 pt-2 border-t border-[var(--hc-rule)] flex flex-wrap items-center gap-1.5">
                {cardTrend && onClose && (
                  <button
                    type="button"
                    onClick={onClose}
                    className="ui-btn px-2.5 py-1 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 text-[11px] font-bold cursor-pointer"
                  >
                    View Card →
                  </button>
                )}
                {cardTrend && onOpenShare && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose?.();
                      onOpenShare();
                    }}
                    className="ui-btn px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-[11px] font-semibold cursor-pointer"
                  >
                    Share Card
                  </button>
                )}
                {latestReply.isError && latestUserPrompt && (
                  <button
                    type="button"
                    onClick={() => submitAiQuery(latestUserPrompt)}
                    className="ui-btn px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 border border-rose-400/40 text-[11px] font-semibold cursor-pointer"
                  >
                    Try again
                  </button>
                )}
                {latestReply.suggestedActions?.map((act) => (
                  <button
                    key={act.label}
                    type="button"
                    onClick={() => runSuggestedAction(act)}
                    className="ui-btn px-2.5 py-1 rounded-lg bg-[var(--hc-subtle)] hover:border-[var(--hc-accent)] text-[var(--hc-accent)] border border-[var(--hc-rule)] text-[11px] font-semibold cursor-pointer"
                  >
                    {act.label}
                  </button>
                ))}
                {!cardTrend && !latestReply.isError && !latestReply.suggestedActions?.length && latestUserPrompt && (
                  <button
                    type="button"
                    onClick={() =>
                      submitAiQuery(
                        `Build a clean 1-2 curve card for: ${latestUserPrompt.slice(0, 100)}`,
                        "new_card"
                      )
                    }
                    className="ui-btn px-2.5 py-1 rounded-lg bg-[var(--hc-accent)]/10 hover:bg-[var(--hc-accent)]/15 text-[var(--hc-accent)] border border-[var(--hc-accent)]/30 text-[11px] font-semibold cursor-pointer"
                  >
                    + Plot as New Card
                  </button>
                )}
                {onOptimizeView && (
                  <button
                    type="button"
                    onClick={() => {
                      onOptimizeView();
                      onClose?.();
                    }}
                    className="ui-btn px-2 py-1 rounded-lg bg-[var(--hc-subtle)] hover:border-[var(--hc-text)] text-[var(--hc-text)] border border-[var(--hc-rule)] text-[11px] font-medium cursor-pointer"
                  >
                    ✨ Auto-fit
                  </button>
                )}
              </div>

              {cardTrend && activeCount > 3 && yMode === "multi" && (
                <button
                  type="button"
                  onClick={onSwitchToRelative}
                  className="ui-btn mt-2 w-full py-1.5 px-2.5 rounded-lg bg-[var(--hc-subtle)] hover:border-[var(--hc-accent)] text-[var(--hc-accent)] border border-[var(--hc-rule)] text-[11px] font-medium cursor-pointer"
                >
                  Switch to Growth mode to compare all curves
                </button>
              )}

              {assistantMessages.length > 1 && (
                <div className="mt-2 pt-2 border-t border-[var(--hc-rule)]">
                  <button
                    type="button"
                    onClick={() => setShowHistory((h) => !h)}
                    className="text-[11px] font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
                  >
                    {showHistory
                      ? "Hide earlier replies ▴"
                      : `Show ${assistantMessages.length - 1} earlier ${
                          assistantMessages.length - 1 === 1
                            ? "reply"
                            : "replies"
                        } ▾`}
                  </button>
                  {showHistory && (
                    <div className="mt-2 space-y-2">
                      {assistantMessages
                        .slice(0, -1)
                        .reverse()
                        .map((msg) => (
                          <div
                            key={msg.id}
                            className="p-2 rounded-lg bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[11px] text-[var(--hc-text-secondary)]"
                          >
                            {renderFormattedText(msg.text)}
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* Your cards — visitor's own session-added datasets at top of their list only */}
        {yourSessionTrends.length > 0 && (
          <div className="mb-3 pb-2 border-b border-[var(--hc-rule)]">
            <div className="px-1.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-[var(--hc-accent)]">
              Your cards
            </div>
            <div className="divide-y divide-[var(--hc-rule)]">
              {yourSessionTrends.map((trend) => (
                <div
                  key={trend.id}
                  className="group py-2 px-1.5 rounded-xl hover:bg-[var(--hc-subtle)] flex items-center justify-between gap-2 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onToggleTrend(trend.id)}
                    className="flex-1 min-w-0 text-left flex items-center gap-2.5 cursor-pointer"
                  >
                    <MarkerIcon shape={trend.marker} color={trend.color} size={10} />
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[var(--hc-text)] truncate leading-snug">
                        {trend.name}
                      </div>
                      <div className="text-[11px] text-[var(--hc-text-secondary)] font-mono-num flex items-center gap-1.5">
                        <span>{trend.shortUnit}</span>
                        <span>·</span>
                        <span>{getOomGainText(trend)}</span>
                        {trend.status === "pending" && (
                          <>
                            <span>·</span>
                            <span className="text-amber-700 font-sans font-medium">
                              Unverified
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-pressed={trend.active}
                    onClick={() => onToggleTrend(trend.id)}
                    className={
                      trend.active
                        ? "ui-btn px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[var(--hc-accent)] text-white cursor-pointer"
                        : "ui-btn px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[var(--hc-subtle)] text-[var(--hc-text)] border border-[var(--hc-rule)] cursor-pointer"
                    }
                  >
                    {trend.active ? "Plotted" : "+ Plot"}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Clean Dataset List */}
        {visibleTrends.length === 0 ? (
          <div className="py-6 text-center text-xs text-[var(--hc-text-secondary)]">
            No dataset named &ldquo;{trimmedQuery}&rdquo; yet — press{" "}
            <strong className="text-[var(--hc-text)]">Create</strong> above to add it.
          </div>
        ) : (
          <div className="divide-y divide-[var(--hc-rule)]">
            {visibleTrends.map((trend) => (
              <div
                key={trend.id}
                className="group py-2 px-1.5 rounded-xl hover:bg-[var(--hc-subtle)] flex items-center justify-between gap-2 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onToggleTrend(trend.id)}
                  className="flex-1 min-w-0 text-left flex items-center gap-2.5 cursor-pointer"
                >
                  <MarkerIcon
                    shape={trend.marker}
                    color={trend.color}
                    size={10}
                  />
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-[var(--hc-text)] truncate leading-snug">
                      {trend.name}
                    </div>
                    <div className="text-[11px] text-[var(--hc-text-secondary)] font-mono-num flex items-center gap-1.5">
                      <span>{trend.shortUnit}</span>
                      <span>·</span>
                      <span>{getOomGainText(trend)}</span>
                      {trend.status === "pending" && (
                        <>
                          <span>·</span>
                          <span className="text-amber-700 font-sans font-medium">
                            Unverified
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  {isAdmin && trend.isCustom && (
                    <button
                      type="button"
                      title={`Delete ${trend.name}`}
                      aria-label={`Delete ${trend.name} from library`}
                      onClick={() => onRemoveCustomTrend(trend.id)}
                      className="ui-btn p-1 rounded-lg text-slate-600 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-rose-400 hover:bg-rose-500/15 cursor-pointer transition-opacity"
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

                  <button
                    type="button"
                    aria-pressed={trend.active}
                    onClick={() => onToggleTrend(trend.id)}
                    className={
                      trend.active
                        ? "ui-btn px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--hc-accent)] text-white cursor-pointer"
                        : "ui-btn px-2.5 py-1 rounded-full text-[11px] font-medium bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] hover:border-[var(--hc-text)] cursor-pointer"
                    }
                  >
                    {trend.active ? "Plotted" : "+ Plot"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Saved Custom Cards / Drafts (1-tap reload for marketing & repeat edits) */}
        {!trimmedQuery && savedCards.length > 0 && onLoadSavedCard && (
          <div className="pt-2 border-t border-[var(--hc-rule)] space-y-1.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--hc-text-secondary)]">
                Saved Cards ({savedCards.length})
              </span>
            </div>
            <div className="space-y-1">
              {savedCards.slice(0, 5).map((card) => (
                <div
                  key={card.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] hover:border-[var(--hc-accent)]"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onLoadSavedCard(card.story);
                      onClose?.();
                    }}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="text-xs font-medium text-[var(--hc-text)] truncate">
                      {card.story.hook}
                    </div>
                    <div className="text-[10px] text-[var(--hc-text-secondary)] font-mono-num">
                      {card.story.trendIds.length} curve{card.story.trendIds.length === 1 ? "" : "s"} · {card.story.theme}
                    </div>
                  </button>
                  {onDeleteSavedCard && (
                    <button
                      type="button"
                      onClick={() => onDeleteSavedCard(card.id)}
                      className="text-[var(--hc-text-secondary)] hover:text-rose-600 text-xs px-1 cursor-pointer"
                      aria-label="Delete saved card"
                      title="Delete saved card"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Expand / Collapse Remaining Datasets */}
        {!trimmedQuery && filteredTrends.length > DEFAULT_VISIBLE_COUNT && (
          <button
            type="button"
            onClick={() => setShowAll((s) => !s)}
            className="ui-btn w-full py-2 rounded-xl text-xs font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] cursor-pointer"
          >
            {showAll
              ? "Show fewer"
              : `Show all ${filteredTrends.length} datasets`}
          </button>
        )}
      </div>

      {/* Subtle Footer: One-Click New Ideas (only when idle & not searching) */}
      {!trimmedQuery && !hasAiActivity && (
        <div className="px-4 py-2.5 border-t border-[var(--hc-rule)] bg-[var(--hc-subtle)]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-[var(--hc-text-secondary)] mr-0.5">
              Try AI:
            </span>
            {STARTER_PROMPTS.slice(0, 3).map((chip) => (
              <button
                key={chip.prompt}
                type="button"
                disabled={isLoading}
                onClick={() => submitAiQuery(chip.prompt)}
                className="ui-btn text-[11px] font-medium px-2.5 py-1 rounded-full bg-[var(--hc-surface)] border border-[var(--hc-rule)] text-[var(--hc-text)] hover:border-[var(--hc-accent)] disabled:opacity-50 cursor-pointer"
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
