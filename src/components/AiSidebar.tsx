import { Fragment, useEffect, useRef, useState } from "react";
import { STARTER_PROMPTS } from "../data/builtinTrends";
import type { AxisMode, ChatUiMessage, SourceCitation } from "../types/trend";
import { MarkerIcon } from "./MarkerIcon";

interface AiSidebarProps {
  messages: ChatUiMessage[];
  isLoading: boolean;
  geminiConfigured: boolean | null;
  dbSource: "loading" | "supabase" | "fallback";
  dbWarning: string | null;
  modelName: string;
  activeCount: number;
  yMode: AxisMode;
  focusTrigger: number;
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

export function AiSidebar({
  messages,
  isLoading,
  geminiConfigured,
  dbSource,
  dbWarning,
  modelName,
  activeCount,
  yMode,
  focusTrigger,
  onSendMessage,
  onClearChat,
  onSwitchToRelative,
}: AiSidebarProps) {
  const [input, setInput] = useState("");
  const [highlightInput, setHighlightInput] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const isEmpty = messages.length === 0 && !isLoading;

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isLoading]);

  useEffect(() => {
    if (focusTrigger === 0) return;
    textareaRef.current?.focus();
    setHighlightInput(true);
    const t = setTimeout(() => setHighlightInput(false), 1200);
    return () => clearTimeout(t);
  }, [focusTrigger]);

  const submitCurrent = () => {
    const trimmed = input.trim();
    if (!trimmed || isLoading) return;
    setInput("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
    onSendMessage(trimmed);
  };

  const needsSchema =
    dbSource === "fallback" &&
    Boolean(dbWarning && /trends|schema cache|relation/i.test(dbWarning));

  return (
    <aside
      className={`w-full lg:w-[35%] xl:w-[33%] shrink-0 bg-white rounded-2xl border border-slate-200/80 shadow-xs flex flex-col overflow-hidden lg:sticky lg:top-4 ${
        isEmpty
          ? "h-auto lg:h-[calc(100vh-100px)] lg:min-h-[580px]"
          : "h-[540px] lg:h-[calc(100vh-100px)] lg:min-h-[580px]"
      }`}
    >
      {/* Sidebar Header */}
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
            <h2 className="text-sm font-semibold text-slate-900 leading-tight">
              AI Dataset Researcher
            </h2>
            <p className="text-[11px] text-slate-500 truncate">
              Gemini Search Grounding · {modelName}
            </p>
          </div>
        </div>
        {!isEmpty && (
          <button
            type="button"
            onClick={onClearChat}
            className="ui-btn text-[11px] font-medium text-slate-400 hover:text-slate-700 px-2 py-1 rounded-lg hover:bg-slate-100 cursor-pointer shrink-0"
            title="Start a fresh search"
          >
            New Search
          </button>
        )}
      </div>

      {/* API Key Status Hint when unconfigured */}
      {geminiConfigured === false && (
        <div className="px-3.5 py-2 bg-amber-50 border-b border-amber-200/80 text-[11px] text-amber-800 leading-snug">
          <strong className="font-semibold">API key not set:</strong> Add{" "}
          <code className="font-mono-num bg-amber-100 px-1 rounded">
            GEMINI_API_KEY
          </code>{" "}
          to <code className="font-mono-num bg-amber-100 px-1 rounded">.env</code>{" "}
          to enable live AI research.
        </div>
      )}

      {/* Supabase schema setup hint when table isn't created yet */}
      {needsSchema && (
        <div className="px-3.5 py-2 bg-blue-50 border-b border-blue-200/80 text-[11px] text-blue-800 leading-snug">
          <strong className="font-semibold">Supabase table pending:</strong> Run{" "}
          <code className="font-mono-num bg-blue-100 px-1 rounded">
            supabase/schema.sql
          </code>{" "}
          once in your Supabase SQL Editor to enable shared persistence.
        </div>
      )}

      {isEmpty ? (
        /* HERO SEARCH STATE (Google / Perplexity style — zero empty void) */
        <div className="flex-1 flex flex-col justify-center items-center px-5 py-7 sm:py-10 text-center bg-gradient-to-b from-white via-slate-50/35 to-white">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-md mb-3.5">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
          </div>

          <h3 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">
            What dataset do you want to plot?
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-md leading-relaxed">
            Name any trend across 2M years of history—AI will research milestones,
            plot the curve, and save it to your library.
          </p>

          {/* Prominent Google-style Search Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitCurrent();
            }}
            className={`w-full max-w-xl mt-5 bg-white rounded-2xl border-2 transition-all shadow-md hover:shadow-lg p-2.5 pl-4 flex flex-col gap-2 text-left ${
              highlightInput
                ? "border-blue-500 ring-4 ring-blue-500/15"
                : "border-slate-200 focus-within:border-blue-500 focus-within:ring-4 focus-within:ring-blue-500/15"
            }`}
          >
            <div className="flex items-start gap-2.5">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="text-slate-400 shrink-0 mt-1"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <textarea
                ref={textareaRef}
                rows={2}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  e.target.style.height = "auto";
                  e.target.style.height = `${Math.min(132, Math.max(52, e.target.scrollHeight))}px`;
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    submitCurrent();
                  }
                }}
                placeholder='Try "Add Global GDP", "Battery Energy Density (Wh/kg)", or ask why 1945 spiked...'
                className="flex-1 resize-none bg-transparent text-sm sm:text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none min-h-[52px] max-h-32"
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
              <span className="text-[11px] text-slate-400">
                Press <span className="font-mono-num text-slate-500">Enter</span> to research &amp; plot
              </span>
              <button
                type="submit"
                disabled={isLoading || !input.trim()}
                className="ui-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed shadow-xs cursor-pointer"
              >
                <span>Research &amp; Plot</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </form>

          {/* Quick-Add Dataset Suggestions right beneath the hero search box */}
          <div className="w-full max-w-xl mt-5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Or try a quick-add dataset
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {STARTER_PROMPTS.map((chip) => (
                <button
                  key={chip.prompt}
                  type="button"
                  disabled={isLoading}
                  onClick={() => onSendMessage(chip.prompt)}
                  className="ui-btn text-xs font-medium px-3 py-1.5 rounded-full bg-white border border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-700 hover:bg-blue-50/50 shadow-2xs disabled:opacity-50 cursor-pointer"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        /* ACTIVE CONVERSATION STATE */
        <>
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
              const isDuplicateCard = Boolean(msg.isDuplicate && msg.existingTrend);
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

                      {msgSources.length > 0 && <SourceList sources={msgSources} />}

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

          {/* Compact Quick-Add Strip */}
          <div className="px-4 pt-2 pb-2 border-t border-slate-100 bg-slate-50/40">
            <div className="flex flex-wrap gap-1.5">
              {STARTER_PROMPTS.map((chip) => (
                <button
                  key={chip.prompt}
                  type="button"
                  disabled={isLoading}
                  onClick={() => onSendMessage(chip.prompt)}
                  className="ui-btn text-[11px] font-medium px-2.5 py-1 rounded-full bg-white border border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-700 hover:bg-blue-50/50 disabled:opacity-50 cursor-pointer"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          {/* Upgraded Larger Bottom Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitCurrent();
            }}
            className="p-3 border-t border-slate-200/80 bg-white"
          >
            <div
              className={`flex items-end gap-2 rounded-2xl border-2 p-2 pl-3.5 transition-all bg-slate-50/70 focus-within:bg-white ${
                highlightInput
                  ? "border-blue-500 ring-4 ring-blue-500/15"
                  : "border-slate-200 focus-within:border-blue-500 focus-within:ring-4 focus-within:ring-blue-500/15"
              }`}
            >
              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  e.target.style.height = "auto";
                  e.target.style.height = `${Math.min(120, e.target.scrollHeight)}px`;
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    submitCurrent();
                  }
                }}
                placeholder="Ask a follow-up or add another dataset..."
                className="flex-1 resize-none bg-transparent py-1.5 text-sm leading-snug text-slate-900 placeholder:text-slate-400 focus:outline-none min-h-[34px] max-h-28"
              />
              <button
                type="submit"
                disabled={isLoading || !input.trim()}
                className="ui-btn h-9 px-4 rounded-xl bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed flex items-center justify-center shrink-0 cursor-pointer shadow-xs"
              >
                <span>Send</span>
              </button>
            </div>
          </form>
        </>
      )}
    </aside>
  );
}
