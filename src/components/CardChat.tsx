import { useEffect, useMemo, useRef, useState } from "react";
import type { Story, Trend } from "../types/trend";
import { trackEvent } from "../utils/analytics";
import { getClientDeviceId } from "../utils/deviceId";

export type CardChatActionType = "take" | "fix" | "compare" | "hook";

export interface CardChatAction {
  type: CardChatActionType;
  draft: Record<string, unknown>;
}

interface ChatBubble {
  role: "user" | "assistant";
  text: string;
  action?: CardChatAction;
  fallbackActions?: boolean;
}

interface CardChatProps {
  open: boolean;
  onClose: () => void;
  story: Story;
  activeTrends: Trend[];
  allTrends: Trend[];
  keyYearLabel?: string | null;
  onConfirmTake: (draft: {
    text: string;
    stance?: "optimistic" | "worried" | "contrarian" | "neutral";
  }) => void;
  onConfirmFix: (draft: {
    kind: "hook" | "data_correction" | "pairing" | "title_callout";
    suggestion: string;
    sourceUrl?: string;
  }) => void;
  onConfirmCompare: (datasetName: string) => void;
}

/**
 * WP15.1: Calm light-editorial "Chat with the card" (bottom sheet on mobile,
 * right drawer on desktop). Routes user intent into one confirmed action card
 * without ever ghostwriting or publishing automatically.
 */
export function CardChat({
  open,
  onClose,
  story,
  activeTrends,
  allTrends,
  keyYearLabel,
  onConfirmTake,
  onConfirmFix,
  onConfirmCompare,
}: CardChatProps) {
  const [messages, setMessages] = useState<ChatBubble[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [showAllActions, setShowAllActions] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const relatedLibraryTrend = useMemo(() => {
    const activeSet = new Set(activeTrends.map((t) => t.id));
    return (
      allTrends.find((t) => !activeSet.has(t.id) && !t.isCustom) ??
      allTrends.find((t) => !activeSet.has(t.id)) ??
      null
    );
  }, [activeTrends, allTrends]);

  const starterChips = useMemo(() => {
    const chips: string[] = [];
    if (keyYearLabel) {
      chips.push(`Why the jump in ${keyYearLabel}?`);
    } else {
      chips.push("What drove the biggest jump here?");
    }
    chips.push(
      relatedLibraryTrend
        ? `Compare with ${relatedLibraryTrend.name}`
        : "Compare with Global Population"
    );
    chips.push("This number looks wrong");
    return chips;
  }, [keyYearLabel, relatedLibraryTrend]);

  const computedRatios = useMemo(() => {
    const ratios: number[] = [];
    for (const tr of activeTrends) {
      if (tr.points.length < 2) continue;
      const first = Math.max(1e-12, tr.points[0].value);
      const last = Math.max(1e-12, tr.points[tr.points.length - 1].value);
      ratios.push(last / first);
      for (let i = 1; i < tr.points.length; i++) {
        const a = Math.max(1e-12, tr.points[i - 1].value);
        const b = Math.max(1e-12, tr.points[i].value);
        if (b > a) ratios.push(b / a);
      }
    }
    return ratios;
  }, [activeTrends]);

  useEffect(() => {
    if (!open) return;
    trackEvent("chat_opened", { storyId: story.id });
    setMessages([]);
    setInput("");
    setShowAllActions(false);
  }, [open, story.id]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  if (!open) return null;

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || loading) return;

    const nextHistory: ChatBubble[] = [...messages, { role: "user", text }];
    setMessages(nextHistory);
    setInput("");
    setLoading(true);
    trackEvent("chat_message", { storyId: story.id });

    try {
      const res = await fetch("/api/card-chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Device-Id": getClientDeviceId(),
        },
        body: JSON.stringify({
          cardKey: story.id,
          deviceId: getClientDeviceId(),
          messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
          cardContext: {
            cardKey: story.id,
            title: story.label,
            hook: story.hook,
            headline: story.headline,
            keyYear: keyYearLabel || null,
            computedRatios,
            libraryNames: allTrends.map((t) => t.name).slice(0, 16),
            trends: activeTrends.map((t) => ({
              id: t.id,
              name: t.name,
              unit: t.unit,
              points: t.points.map((p) => ({
                timeLabel: p.timeLabel,
                milestone: p.milestone,
                value: p.value,
                note: p.note,
              })),
            })),
          },
        }),
      });

      const data = (await res.json()) as {
        reply?: string;
        action?: CardChatAction;
        fallbackActions?: boolean;
      };

      const reply =
        data.reply ||
        "Tell me what stands out to you, or choose one of the actions below.";
      if (data.action) {
        trackEvent("chat_action_offered", {
          storyId: story.id,
          actionType: data.action.type,
        });
      }
      if (data.fallbackActions) {
        setShowAllActions(true);
      }

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: reply,
          action: data.action,
          fallbackActions: data.fallbackActions,
        },
      ]);
    } catch {
      setShowAllActions(true);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: "I couldn't reach the assistant right now — pick any action below directly.",
          fallbackActions: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const confirmAction = (action: CardChatAction) => {
    trackEvent("chat_action_confirmed", {
      storyId: story.id,
      actionType: action.type,
    });
    if (action.type === "take") {
      onConfirmTake({
        text: String(action.draft.text ?? ""),
        stance:
          action.draft.stance === "optimistic" ||
          action.draft.stance === "worried" ||
          action.draft.stance === "contrarian"
            ? action.draft.stance
            : "neutral",
      });
      return;
    }
    if (action.type === "fix") {
      onConfirmFix({
        kind: "data_correction",
        suggestion: String(action.draft.proposedValue ?? ""),
        sourceUrl: typeof action.draft.sourceUrl === "string" ? action.draft.sourceUrl : "",
      });
      return;
    }
    if (action.type === "hook") {
      const opts = Array.isArray(action.draft.options)
        ? action.draft.options.filter((s): s is string => typeof s === "string")
        : [];
      onConfirmFix({
        kind: "hook",
        suggestion: opts[0] || String(action.draft.suggestion ?? ""),
      });
      return;
    }
    if (action.type === "compare") {
      onConfirmCompare(String(action.draft.datasetName ?? "Global Population"));
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-end lg:items-stretch lg:justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Chat with this curve"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full lg:max-w-[440px] h-[85vh] lg:h-full bg-[var(--hc-surface)] text-[var(--hc-text)] rounded-t-3xl lg:rounded-none lg:border-l border-[var(--hc-rule)] shadow-2xl flex flex-col">
        {/* Header */}
        <div className="px-5 pt-3 pb-3 border-b border-[var(--hc-rule)] shrink-0">
          <div className="flex justify-center mb-2 lg:hidden">
            <span className="w-10 h-1 rounded-full bg-[var(--hc-rule)]" aria-hidden="true" />
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--hc-accent)] truncate">
                {story.shortLabel}
              </div>
              <h3 className="text-[15px] font-semibold text-[var(--hc-text)] truncate">
                What&apos;s your take?
              </h3>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  trackEvent("chat_action_confirmed", {
                    storyId: story.id,
                    actionType: "take",
                  });
                  onConfirmTake({ text: "" });
                }}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-[var(--hc-rule)] text-[var(--hc-text)] hover:border-[var(--hc-accent)] cursor-pointer"
              >
                Write take directly
              </button>
              <button
                type="button"
                onClick={onClose}
                className="ui-btn w-9 h-9 rounded-xl text-[var(--hc-text-secondary)] hover:bg-[var(--hc-subtle)] flex items-center justify-center cursor-pointer"
                aria-label="Close chat"
              >
                ✕
              </button>
            </div>
          </div>
        </div>

        {/* Messages + Starter Chips */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          <div className="p-3 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] space-y-1">
            <div className="text-[11px] font-semibold text-[#1F7A4D]">✓ Data-checked fact</div>
            <p className="text-xs text-[var(--hc-text)] leading-snug">{story.headline}</p>
          </div>

          {messages.length === 0 && (
            <div className="space-y-2 pt-1">
              <div className="text-[11px] font-medium text-[var(--hc-text-secondary)]">
                Try asking or tapping a starter:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {starterChips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => void sendMessage(chip)}
                    className="ui-btn px-3 py-1.5 rounded-full text-xs font-medium bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] hover:border-[var(--hc-accent)] hover:text-[var(--hc-accent)] cursor-pointer text-left"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m, idx) => (
            <div
              key={idx}
              className={
                m.role === "user" ? "flex justify-end" : "flex flex-col items-start gap-2"
              }
            >
              <div
                className={
                  m.role === "user"
                    ? "max-w-[85%] px-3.5 py-2 rounded-2xl rounded-br-sm bg-[var(--hc-accent)] text-white text-[13px] leading-snug"
                    : "max-w-[90%] px-3.5 py-2.5 rounded-2xl rounded-bl-sm bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] text-[13px] leading-snug"
                }
              >
                {m.text}
              </div>

              {m.action && (
                <div className="w-full max-w-[92%] p-3 rounded-xl bg-[var(--hc-surface)] border border-[var(--hc-accent)]/45 space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--hc-accent)]">
                    {m.action.type === "take"
                      ? "Publish as my take"
                      : m.action.type === "fix"
                        ? "Suggest a fix"
                        : m.action.type === "compare"
                          ? "Add a curve to compare"
                          : "Better hook"}
                  </div>
                  <p className="text-xs text-[var(--hc-text)] leading-snug">
                    {m.action.type === "take"
                      ? `“${String(m.action.draft.text ?? "")}”`
                      : m.action.type === "compare"
                        ? `Compare with: ${String(m.action.draft.datasetName ?? "")}`
                        : m.action.type === "hook"
                          ? (Array.isArray(m.action.draft.options)
                              ? (m.action.draft.options as string[]).join(" · ")
                              : String(m.action.draft.suggestion ?? ""))
                          : `${String(m.action.draft.field ?? "Value")}: ${String(m.action.draft.proposedValue ?? "")}`}
                  </p>
                  <button
                    type="button"
                    onClick={() => confirmAction(m.action!)}
                    className="ui-btn px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--hc-accent)] text-white hover:opacity-95 cursor-pointer"
                  >
                    {m.action.type === "take"
                      ? "Preview & sign take →"
                      : m.action.type === "fix"
                        ? "Open fix form →"
                        : m.action.type === "compare"
                          ? "Add to chart →"
                          : "Send hook suggestion →"}
                  </button>
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="text-xs text-[var(--hc-text-secondary)]">Checking card data…</div>
          )}

          {showAllActions && (
            <div className="pt-2 space-y-1.5">
              <div className="text-[11px] font-medium text-[var(--hc-text-secondary)]">
                Choose an action directly:
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    confirmAction({
                      type: "take",
                      draft: { text: input.trim(), stance: "neutral" },
                    })
                  }
                  className="px-2.5 py-2 rounded-xl border border-[var(--hc-rule)] text-xs font-semibold text-left hover:border-[var(--hc-accent)] cursor-pointer"
                >
                  Publish as my take
                </button>
                <button
                  type="button"
                  onClick={() =>
                    confirmAction({
                      type: "fix",
                      draft: { proposedValue: input.trim(), sourceUrl: "" },
                    })
                  }
                  className="px-2.5 py-2 rounded-xl border border-[var(--hc-rule)] text-xs font-semibold text-left hover:border-[var(--hc-accent)] cursor-pointer"
                >
                  Suggest a fix
                </button>
                <button
                  type="button"
                  onClick={() =>
                    confirmAction({
                      type: "compare",
                      draft: { datasetName: relatedLibraryTrend?.name || "Global Population" },
                    })
                  }
                  className="px-2.5 py-2 rounded-xl border border-[var(--hc-rule)] text-xs font-semibold text-left hover:border-[var(--hc-accent)] cursor-pointer"
                >
                  Add a curve to compare
                </button>
                <button
                  type="button"
                  onClick={() =>
                    confirmAction({
                      type: "hook",
                      draft: { options: [story.hook], suggestion: input.trim() },
                    })
                  }
                  className="px-2.5 py-2 rounded-xl border border-[var(--hc-rule)] text-xs font-semibold text-left hover:border-[var(--hc-accent)] cursor-pointer"
                >
                  Better hook
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Input bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="px-4 py-3 border-t border-[var(--hc-rule)] flex items-center gap-2 shrink-0 bg-[var(--hc-surface)]"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={320}
            placeholder="Ask about this curve, share your view, or tell us what's missing"
            className="flex-1 px-3 py-2.5 rounded-xl border border-[var(--hc-rule)] bg-[var(--hc-subtle)] text-xs sm:text-sm text-[var(--hc-text)] focus:outline-none focus:border-[var(--hc-accent)]"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="ui-btn px-3.5 py-2.5 rounded-xl bg-[var(--hc-accent)] text-white text-xs sm:text-sm font-semibold disabled:opacity-40 cursor-pointer shrink-0"
          >
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
