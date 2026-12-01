import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type {
  AiRequestMode,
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
import { getCalmSeriesColor } from "../utils/designTokens";
import { MarkerIcon } from "./MarkerIcon";

const NEW_CARD_STARTERS: ReadonlyArray<{ label: string; prompt: string }> = [
  { label: "Cost of solar panels", prompt: "Cost of solar panels" },
  { label: "Global vaccination rate", prompt: "Global vaccination rate across history" },
  { label: "Child survival vs GDP", prompt: "Compare child mortality with GDP per capita" },
  { label: "Speed of communication", prompt: "Speed of human communication from runners to fiber optics" },
];

interface AiSidebarProps {
  trends: Trend[];
  activeTrends: Trend[];
  heroTrendId?: string | null;
  initialMode?: "edit_card" | "new_card";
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
  canUndo?: boolean;
  lastUndoLabel?: string | null;
  onUndo?: () => void;
  onClose?: () => void;
  onToggleTrend: (id: string) => void;
  onRemoveTrend?: (id: string) => void;
  onPromoteHero?: (id: string) => void;
  onRemoveCustomTrend: (id: string) => void;
  onSendMessage: (text: string, opts?: { mode?: AiRequestMode }) => void;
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
    const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
    return (
      <Fragment key={lineIdx}>
        {tokens.map((token, tokenIdx) => {
          if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
            return (
              <strong key={tokenIdx} className="font-semibold text-[var(--hc-text)]">
                {token.slice(2, -2)}
              </strong>
            );
          }
          if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
            return (
              <em key={tokenIdx} className="italic">
                {token.slice(1, -1)}
              </em>
            );
          }
          if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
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

/**
 * Unified Conversational Card Co-Editor ("Edit with AI" + blank-slate "New card").
 * Replaces the fragmented sidebar controls with:
 * - Active curves strip (1-tap Main hero switch, 1-tap × remove, collapsible + Library picker)
 * - Direct natural-language chat that patches the live card immediately with 1-tap Undo
 * - Blank-slate "+ New card" tab that never inherits curves from the current card
 */
export function AiSidebar({
  trends,
  activeTrends,
  initialMode = "edit_card",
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
  canUndo = false,
  lastUndoLabel = null,
  onUndo,
  onClose,
  onToggleTrend,
  onRemoveTrend,
  onPromoteHero,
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
  const [aiMode, setAiMode] = useState<"edit_card" | "new_card">(initialMode);
  const [promptInput, setPromptInput] = useState("");
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [librarySearch, setLibrarySearch] = useState("");
  const [category, setCategory] = useState<DatasetCategory>("all");
  const [savedOpen, setSavedOpen] = useState(false);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [highlightInput, setHighlightInput] = useState(false);
  const [loadingStep, setLoadingStep] = useState<0 | 1 | 2>(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const prevLoadingRef = useRef<boolean>(false);

  // Sync mode when opened from different entry points ("Edit with AI" vs "Make your own")
  useEffect(() => {
    setAiMode(initialMode);
  }, [initialMode, focusTrigger]);

  // After a brand-new card finishes building, switch smoothly into "Edit this card" so follow-ups refine it!
  useEffect(() => {
    if (prevLoadingRef.current && !isLoading && aiMode === "new_card") {
      const latest = messages[messages.length - 1];
      if (latest && latest.role === "model" && !latest.isError) {
        setAiMode("edit_card");
      }
    }
    prevLoadingRef.current = isLoading;
  }, [isLoading, aiMode, messages]);

  useEffect(() => {
    if (!isLoading) {
      setLoadingStep(0);
      return;
    }
    setLoadingStep(0);
    const t1 = window.setTimeout(() => setLoadingStep(1), 1800);
    const t2 = window.setTimeout(() => setLoadingStep(2), 4200);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [isLoading]);

  useEffect(() => {
    if (focusTrigger === 0) return;
    setTimeout(() => inputRef.current?.focus(), 40);
    setHighlightInput(true);
    const t = setTimeout(() => setHighlightInput(false), 1000);
    return () => clearTimeout(t);
  }, [focusTrigger]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.length, isLoading]);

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

  const filteredLibraryTrends = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    return sortedTrends.filter((t) => {
      if (!q && category !== "all" && inferDatasetCategory(t) !== category) {
        return false;
      }
      if (!q) return true;
      const hay = `${t.name} ${t.unit} ${t.shortUnit} ${t.description}`.toLowerCase();
      return hay.includes(q);
    });
  }, [sortedTrends, librarySearch, category]);

  const suggestedCompareTrend = useMemo(() => {
    const activeIds = new Set(activeTrends.map((t) => t.id));
    const primaryId = activeTrends[0]?.id ?? "";
    const topicGroups: ReadonlyArray<readonly string[]> = [
      ["malaria_death_rate", "child_mortality", "famine_deaths", "extreme_poverty_share", "global_literacy"],
      ["carbon_emissions", "solar_pv_price", "solar_cost", "global_energy", "artificial_light", "plastic_production"],
      ["weapon_power", "weapon_range", "travel_speed", "farthest_reach", "stored_information", "genome_sequencing_cost"],
      ["gdp_per_capita", "global_gdp", "global_population", "livestock_population"],
    ];
    for (const group of topicGroups) {
      if (group.includes(primaryId)) {
        for (const id of group) {
          if (!activeIds.has(id)) {
            const found = trends.find((t) => t.id === id);
            if (found) return found;
          }
        }
      }
    }
    const preferred = [
      "child_mortality",
      "extreme_poverty_share",
      "gdp_per_capita",
      "global_population",
      "solar_pv_price",
      "malaria_death_rate",
    ];
    for (const id of preferred) {
      if (!activeIds.has(id)) {
        const found = trends.find((t) => t.id === id);
        if (found) return found;
      }
    }
    return trends.find((t) => !activeIds.has(t.id)) ?? null;
  }, [activeTrends, trends]);

  // Phase 17.1 (#3): At most 3 topic-relevant, never-truncated shortcut chips; skip Zoom 1900–today if already >= 1900
  const editQuickChips = useMemo(() => {
    const chips: Array<{ label: string; prompt: string }> = [];
    const shortenName = (name: string): string => {
      if (/travel speed/i.test(name)) return "Travel speed";
      if (/extreme poverty/i.test(name)) return "Extreme poverty";
      if (/child mortality/i.test(name)) return "Child survival";
      if (/global population/i.test(name)) return "Population";
      if (/gdp per capita/i.test(name)) return "Wealth/person";
      if (/solar/i.test(name)) return "Solar price";
      if (/malaria/i.test(name)) return "Malaria";
      if (/co2|carbon/i.test(name)) return "CO₂ emissions";
      if (/famine/i.test(name)) return "Famine deaths";
      if (/literacy/i.test(name)) return "Literacy";
      if (/plastic/i.test(name)) return "Plastic";
      if (/genome|dna/i.test(name)) return "DNA cost";
      if (/weapon power/i.test(name)) return "Weapon power";
      if (/reach/i.test(name)) return "Human reach";
      if (/stored info/i.test(name)) return "Stored data";
      const cleaned = name.replace(/^(?:max|global|world|human)\s+/i, "").trim();
      return cleaned.split(/\s+/).slice(0, 2).join(" ");
    };

    const currentYear = new Date().getFullYear();
    const cutoffYbp = currentYear - 1895;
    const alreadyStarts1900 =
      activeTrends.length > 0 &&
      activeTrends.every((t) => {
        if (!t.points || t.points.length === 0) return false;
        const maxYbp = Math.max(...t.points.map((pt) => pt.yearsBeforePresent));
        return maxYbp <= cutoffYbp;
      });

    if (activeTrends.length > 1) {
      // Only suggest removing a secondary curve (index >= 1), NEVER activeTrends[0] (the main curve)
      const secondary = activeTrends[activeTrends.length - 1];
      chips.push({
        label: `Hide ${shortenName(secondary.name)}`,
        prompt: `Remove ${secondary.name}`,
      });
    }
    if (suggestedCompareTrend) {
      chips.push({
        label: `+ ${shortenName(suggestedCompareTrend.name)}`,
        prompt: `Add ${suggestedCompareTrend.name}`,
      });
    }
    chips.push({
      label: "Normal chart",
      prompt: "Make it a normal chart",
    });
    if (!alreadyStarts1900) {
      chips.push({
        label: "Zoom 1900–today",
        prompt: "Zoom to 1900–today",
      });
    } else {
      chips.push({
        label: "Shorter title",
        prompt: "Make the title shorter",
      });
    }
    return chips.slice(0, 3);
  }, [activeTrends, suggestedCompareTrend]);

  const latestUserPrompt = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "user") return messages[i].text;
    }
    return null;
  }, [messages]);

  const submitPrompt = (text: string, modeOverride?: AiRequestMode) => {
    const trimmed = text.trim();
    if (!trimmed || isLoading) return;
    setPromptInput("");
    setLibraryOpen(false);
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
      submitPrompt(action.prompt, action.mode ?? "edit_card");
    }
  };

  const needsSchema =
    dbSource === "fallback" &&
    Boolean(dbWarning && /trends|schema cache|relation/i.test(dbWarning));

  return (
    <aside
      className="w-full bg-[var(--hc-surface)] text-[var(--hc-text)] rounded-t-3xl lg:rounded-2xl border border-[var(--hc-rule)] shadow-2xl lg:shadow-sm flex flex-col overflow-hidden lg:sticky lg:top-4 max-h-[66vh] h-[66vh] lg:h-[calc(100vh-120px)] lg:max-h-[760px] lg:min-h-[540px]"
      role="dialog"
      aria-label="Edit card with AI"
    >
      {/* Mobile Sheet Handle */}
      <div className="pt-2 pb-0.5 flex justify-center lg:hidden shrink-0">
        <span className="w-10 h-1 rounded-full bg-[var(--hc-rule)]" aria-hidden="true" />
      </div>

      {/* Clean Single-Line Header + Mode Switcher (Undo & Clear tucked inside "···" menu) */}
      <div className="px-4 pt-2.5 lg:pt-4 pb-3 space-y-2.5 border-b border-[var(--hc-rule)] shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] shrink-0">
            <button
              type="button"
              aria-pressed={aiMode === "edit_card"}
              onClick={() => setAiMode("edit_card")}
              className={
                aiMode === "edit_card"
                  ? "px-3 py-1 rounded-lg text-xs font-semibold bg-[var(--hc-surface)] text-[var(--hc-text)] shadow-xs cursor-pointer whitespace-nowrap"
                  : "px-3 py-1 rounded-lg text-xs font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer whitespace-nowrap"
              }
            >
              Edit this card
            </button>
            <button
              type="button"
              aria-pressed={aiMode === "new_card"}
              onClick={() => {
                setAiMode("new_card");
                setLibraryOpen(false);
              }}
              className={
                aiMode === "new_card"
                  ? "px-3 py-1 rounded-lg text-xs font-semibold bg-[var(--hc-surface)] text-[var(--hc-text)] shadow-xs cursor-pointer whitespace-nowrap"
                  : "px-3 py-1 rounded-lg text-xs font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer whitespace-nowrap"
              }
            >
              + New card
            </button>
          </div>

          <div className="relative flex items-center gap-1">
            {((canUndo && onUndo) || (messages.length > 0 && !isLoading)) && (
              <>
                <button
                  type="button"
                  onClick={() => setHeaderMenuOpen((v) => !v)}
                  aria-label="Editor actions"
                  aria-expanded={headerMenuOpen}
                  className="ui-btn w-8 h-8 rounded-lg text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] flex items-center justify-center cursor-pointer text-sm font-bold"
                >
                  ···
                </button>
                {headerMenuOpen && (
                  <div className="absolute right-9 top-9 z-40 w-40 rounded-xl bg-[var(--hc-surface)] border border-[var(--hc-rule)] shadow-lg py-1 text-xs">
                    {canUndo && onUndo && (
                      <button
                        type="button"
                        onClick={() => {
                          setHeaderMenuOpen(false);
                          onUndo();
                        }}
                        className="w-full text-left px-3 py-2 text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] cursor-pointer"
                      >
                        ↶ Undo{lastUndoLabel ? ` (${lastUndoLabel})` : ""}
                      </button>
                    )}
                    {messages.length > 0 && !isLoading && (
                      <button
                        type="button"
                        onClick={() => {
                          setHeaderMenuOpen(false);
                          onClearChat();
                        }}
                        className="w-full text-left px-3 py-2 text-[var(--hc-text-secondary)] hover:bg-[var(--hc-subtle)] cursor-pointer"
                      >
                        Clear chat
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="ui-btn w-8 h-8 rounded-lg text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] flex items-center justify-center cursor-pointer"
                aria-label="Close AI editor"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* Active Curves Strip (Always visible in Edit mode — 1-tap remove, 1-tap Main hero, + Library) */}
        {aiMode === "edit_card" && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold uppercase tracking-wider text-[var(--hc-text-secondary)]">
                On this card ({activeTrends.length})
              </span>
              <button
                type="button"
                onClick={() => setLibraryOpen((v) => !v)}
                className={`ui-btn px-2 py-0.5 rounded-full text-[11px] font-semibold border cursor-pointer ${
                  libraryOpen
                    ? "border-[var(--hc-accent)] bg-[var(--hc-accent)]/10 text-[var(--hc-accent)]"
                    : "border-[var(--hc-rule)] bg-[var(--hc-subtle)] text-[var(--hc-text)] hover:border-[var(--hc-accent)]"
                }`}
              >
                {libraryOpen ? "Hide library" : `+ Library (${trends.length})`}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {activeTrends.map((t, idx) => {
                const isMain = idx === 0;
                const lineColor = getCalmSeriesColor(idx, "light");
                return (
                  <div
                    key={t.id}
                    className={`inline-flex items-center rounded-full border text-xs overflow-hidden ${
                      isMain
                        ? "border-[var(--hc-accent)]/50 bg-[var(--hc-accent)]/8 text-[var(--hc-text)]"
                        : "border-[var(--hc-rule)] bg-[var(--hc-subtle)] text-[var(--hc-text)]"
                    }`}
                  >
                    <button
                      type="button"
                      disabled={isMain || !onPromoteHero}
                      onClick={() => onPromoteHero?.(t.id)}
                      title={
                        isMain
                          ? "Main highlighted curve"
                          : `Tap to make ${t.name} the main orange curve`
                      }
                      className={`inline-flex items-center gap-1.5 pl-2.5 py-1 ${
                        activeTrends.length > 1 ? "pr-1.5" : "pr-2.5"
                      } ${!isMain && onPromoteHero ? "hover:text-[var(--hc-accent)] cursor-pointer" : ""}`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: lineColor }}
                      />
                      <span className="font-medium max-w-[140px] truncate">{t.name}</span>
                      {isMain && activeTrends.length > 1 && (
                        <span className="text-[9px] font-bold uppercase tracking-wider text-[var(--hc-accent)]">
                          Main
                        </span>
                      )}
                    </button>
                    {activeTrends.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          onRemoveTrend ? onRemoveTrend(t.id) : onToggleTrend(t.id)
                        }
                        aria-label={`Remove ${t.name} from card`}
                        title={`Remove ${t.name}`}
                        className="pl-1 pr-2 py-1 text-[var(--hc-text-secondary)] hover:text-rose-600 font-bold cursor-pointer"
                      >
                        ×
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {aiMode === "new_card" && (
          <div className="px-3 py-2 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[11px] text-[var(--hc-text-secondary)] flex items-center gap-2">
            <span className="text-[#1F7A4D] font-bold">✓</span>
            <span>Starts fresh from a blank slate — won&apos;t include curves from your current card.</span>
          </div>
        )}
      </div>

      {/* Config Warnings */}
      {geminiConfigured === false && (
        <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-[11px] text-amber-900 shrink-0">
          Add <code className="font-mono-num">GEMINI_API_KEY</code> to research new datasets with AI.
        </div>
      )}
      {needsSchema && (
        <div className="px-4 py-2 bg-[var(--hc-subtle)] border-b border-[var(--hc-rule)] text-[11px] text-[var(--hc-text)] shrink-0">
          Run <code className="font-mono-num">supabase/schema.sql</code> to save datasets to Supabase.
        </div>
      )}

      {/* Main Scroll Body: Collapsible Library Picker OR Conversational Co-Editor */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto custom-scroll px-4 py-3 space-y-3">
        {/* Collapsible Verified Dataset Library Picker */}
        {aiMode === "edit_card" && libraryOpen && (
          <div className="p-3 rounded-2xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] space-y-2.5">
            <div className="flex items-center gap-2 bg-[var(--hc-surface)] rounded-xl border border-[var(--hc-rule)] px-2.5 py-1.5">
              <input
                type="text"
                value={librarySearch}
                onChange={(e) => setLibrarySearch(e.target.value)}
                placeholder="Filter verified datasets..."
                className="flex-1 min-w-0 bg-transparent text-xs text-[var(--hc-text)] placeholder:text-[var(--hc-text-secondary)] focus:outline-none"
                aria-label="Filter verified datasets"
              />
              {librarySearch && (
                <button
                  type="button"
                  onClick={() => setLibrarySearch("")}
                  className="text-xs text-[var(--hc-text-secondary)] cursor-pointer"
                >
                  ×
                </button>
              )}
            </div>

            {!librarySearch && (
              <div className="flex flex-wrap gap-1">
                {DATASET_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={
                      category === cat.id
                        ? "px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--hc-text)] text-[var(--hc-bg)] cursor-pointer"
                        : "px-2 py-0.5 rounded-full text-[10px] font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
                    }
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            )}

            <div className="max-h-56 overflow-y-auto divide-y divide-[var(--hc-rule)]">
              {filteredLibraryTrends.map((trend) => (
                <div
                  key={trend.id}
                  className="py-1.5 flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => onToggleTrend(trend.id)}
                    className="flex-1 min-w-0 text-left flex items-center gap-2 cursor-pointer"
                  >
                    <MarkerIcon shape={trend.marker} color={trend.color} size={9} />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[var(--hc-text)] truncate">
                        {trend.name}
                        {sessionUserIds.has(trend.id) && (
                          <span className="ml-1.5 text-[9px] uppercase font-bold text-[var(--hc-accent)]">
                            Yours
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-[var(--hc-text-secondary)] font-mono-num">
                        {trend.shortUnit} · {getOomGainText(trend)}
                      </div>
                    </div>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    {isAdmin && trend.isCustom && (
                      <button
                        type="button"
                        onClick={() => onRemoveCustomTrend(trend.id)}
                        className="px-1.5 py-0.5 rounded text-[10px] text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Delete custom dataset"
                      >
                        Del
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onToggleTrend(trend.id)}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border cursor-pointer ${
                        trend.active
                          ? "border-[var(--hc-accent)] bg-[var(--hc-accent)] text-white"
                          : "border-[var(--hc-rule)] bg-[var(--hc-surface)] text-[var(--hc-text)] hover:border-[var(--hc-accent)]"
                      }`}
                    >
                      {trend.active ? "On" : "+ Add"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Starter Suggestions when Chat is Empty */}
        {messages.length === 0 && !isLoading && (
          <div className="space-y-2.5 pt-1">
            <div className="text-xs font-medium text-[var(--hc-text-secondary)]">
              {aiMode === "new_card"
                ? "Try building a fresh curve:"
                : "Tell me how to improve this card, or tap a shortcut:"}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {aiMode === "new_card"
                ? NEW_CARD_STARTERS.map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      onClick={() => submitPrompt(s.prompt, "new_card")}
                      className="ui-btn px-3 py-1.5 rounded-full text-xs font-medium bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] hover:border-[var(--hc-accent)] hover:text-[var(--hc-accent)] cursor-pointer text-left"
                    >
                      {s.label}
                    </button>
                  ))
                : editQuickChips.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => submitPrompt(chip.prompt, "edit_card")}
                      className="ui-btn px-3 py-1.5 rounded-full text-xs font-medium bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] hover:border-[var(--hc-accent)] hover:text-[var(--hc-accent)] cursor-pointer text-left whitespace-nowrap"
                    >
                      {chip.label}
                    </button>
                  ))}
            </div>
          </div>
        )}

        {/* Conversation Feed */}
        {messages.map((msg) => {
          if (msg.role === "user") {
            return (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[85%] px-3.5 py-2 rounded-2xl rounded-br-sm bg-[var(--hc-accent)] text-white text-[13px] leading-snug">
                  {msg.text}
                </div>
              </div>
            );
          }

          const cardTrend = msg.addedTrend ?? msg.existingTrend;
          const msgSources = msg.sources ?? cardTrend?.sources ?? [];
          return (
            <div
              key={msg.id}
              className={`rounded-2xl border p-3 text-xs leading-relaxed space-y-2 ${
                msg.isError
                  ? "bg-rose-50 border-rose-200 text-rose-800"
                  : "bg-[var(--hc-subtle)] border-[var(--hc-rule)] text-[var(--hc-text)]"
              }`}
            >
              {msg.patchSummary && !msg.isError && (
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#1F7A4D]/12 text-[#1F7A4D] border border-[#1F7A4D]/25">
                    ✓ {msg.patchSummary}
                  </span>
                  {msg.canUndo && canUndo && onUndo && (
                    <button
                      type="button"
                      onClick={onUndo}
                      className="text-[11px] font-semibold text-[var(--hc-accent)] hover:underline cursor-pointer"
                    >
                      Undo
                    </button>
                  )}
                </div>
              )}

              <div>{renderFormattedText(msg.text)}</div>

              {msgSources.length > 0 && <SourceList sources={msgSources} />}

              {/* Contextual follow-up chips on latest model message (View Card / Share live once in bottom footer, #5) */}
              {msg.id === messages[messages.length - 1]?.id &&
                (msg.isError || (msg.suggestedActions && msg.suggestedActions.length > 0) || (activeCount > 3 && yMode === "multi")) && (
                <div className="pt-1.5 border-t border-[var(--hc-rule)] flex flex-wrap items-center gap-1.5">
                  {msg.isError && latestUserPrompt && (
                    <button
                      type="button"
                      onClick={() => submitPrompt(latestUserPrompt)}
                      className="ui-btn px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Try again
                    </button>
                  )}
                  {msg.suggestedActions?.map((act) => (
                    <button
                      key={act.label}
                      type="button"
                      onClick={() => runSuggestedAction(act)}
                      className="ui-btn px-2.5 py-1 rounded-lg bg-[var(--hc-surface)] border border-[var(--hc-rule)] text-[var(--hc-accent)] text-[11px] font-semibold hover:border-[var(--hc-accent)] cursor-pointer"
                    >
                      {act.label}
                    </button>
                  ))}
                  {activeCount > 3 && yMode === "multi" && (
                    <button
                      type="button"
                      onClick={onSwitchToRelative}
                      className="ui-btn px-2.5 py-1 rounded-lg bg-[var(--hc-surface)] border border-[var(--hc-rule)] text-[var(--hc-text)] text-[11px] font-medium cursor-pointer"
                    >
                      Switch to Growth scale
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* Inline AI Loading Indicator */}
        {isLoading && (
          <div className="rounded-2xl border border-[var(--hc-accent)]/30 bg-[var(--hc-subtle)] px-3.5 py-3 space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="flex items-center gap-1 shrink-0">
                <span className="typing-dot w-1.5 h-1.5 rounded-full bg-[var(--hc-accent)] inline-block" />
                <span className="typing-dot w-1.5 h-1.5 rounded-full bg-[var(--hc-accent)] inline-block" />
                <span className="typing-dot w-1.5 h-1.5 rounded-full bg-[var(--hc-accent)] inline-block" />
              </div>
              <div className="text-xs font-semibold text-[var(--hc-text)] truncate">
                {aiMode === "new_card"
                  ? latestUserPrompt
                    ? `Building “${latestUserPrompt}”…`
                    : "Building fresh card…"
                  : "Updating your card…"}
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

        {/* Collapsible Saved Cards */}
        {savedCards.length > 0 && onLoadSavedCard && (
          <div className="pt-2 border-t border-[var(--hc-rule)]">
            <button
              type="button"
              onClick={() => setSavedOpen((v) => !v)}
              className="w-full flex items-center justify-between text-[11px] font-semibold text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer py-1"
            >
              <span>Saved cards ({savedCards.length})</span>
              <span>{savedOpen ? "▴" : "▾"}</span>
            </button>
            {savedOpen && (
              <div className="mt-1.5 space-y-1.5">
                {savedCards.map((sc) => (
                  <div
                    key={sc.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onLoadSavedCard(sc.story);
                        onClose?.();
                      }}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="text-xs font-medium text-[var(--hc-text)] truncate">
                        {sc.story.hook}
                      </div>
                      <div className="text-[10px] text-[var(--hc-text-secondary)] truncate">
                        {sc.story.label}
                      </div>
                    </button>
                    {onDeleteSavedCard && (
                      <button
                        type="button"
                        onClick={() => onDeleteSavedCard(sc.id)}
                        className="text-xs text-[var(--hc-text-secondary)] hover:text-rose-600 px-1 cursor-pointer"
                        aria-label="Delete saved card"
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Single sticky View Card / Share footer bar once the assistant has replied (#5) */}
      {messages.some((m) => m.role === "model" && !m.isError) && (onClose || onOpenShare) && (
        <div
          data-testid="ai-chat-footer-actions"
          className="px-4 py-2 border-t border-[var(--hc-rule)] bg-[var(--hc-surface)] flex items-center gap-2 shrink-0"
        >
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="ui-btn flex-1 py-2 rounded-xl bg-[var(--hc-accent)] text-white text-xs font-semibold cursor-pointer"
            >
              View Card →
            </button>
          )}
          {onOpenShare && (
            <button
              type="button"
              onClick={() => {
                onClose?.();
                onOpenShare();
              }}
              className="ui-btn flex-1 py-2 rounded-xl bg-[var(--hc-surface)] border border-[var(--hc-rule)] text-[var(--hc-text)] text-xs font-semibold hover:border-[var(--hc-text)] cursor-pointer"
            >
              Share
            </button>
          )}
        </div>
      )}

      {/* Bottom Chat Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitPrompt(promptInput);
        }}
        className="px-4 py-3 border-t border-[var(--hc-rule)] flex items-center gap-2 shrink-0 bg-[var(--hc-surface)]"
      >
        <input
          ref={inputRef}
          type="text"
          value={promptInput}
          onChange={(e) => setPromptInput(e.target.value)}
          maxLength={280}
          placeholder={
            aiMode === "new_card"
              ? "What curve do you want to create?"
              : "Ask AI to change this card…"
          }
          className={`flex-1 min-w-0 px-3 py-2.5 rounded-xl border bg-[var(--hc-subtle)] text-xs sm:text-sm text-[var(--hc-text)] placeholder:text-[var(--hc-text-secondary)] focus:outline-none transition-all ${
            highlightInput
              ? "border-[var(--hc-accent)] ring-3 ring-[var(--hc-accent)]/20"
              : "border-[var(--hc-rule)] focus:border-[var(--hc-accent)]"
          }`}
          aria-label={
            aiMode === "new_card"
              ? "Describe a new curve card to create with AI"
              : "Tell AI how to edit this card"
          }
        />
        <button
          type="submit"
          disabled={isLoading || !promptInput.trim()}
          className="ui-btn px-3.5 py-2.5 rounded-xl bg-[var(--hc-accent)] text-white text-xs sm:text-sm font-semibold disabled:opacity-40 cursor-pointer shrink-0"
        >
          {aiMode === "new_card" ? "Build" : "Send"}
        </button>
      </form>
    </aside>
  );
}
