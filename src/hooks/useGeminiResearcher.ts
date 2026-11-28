import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AxisMode,
  ChatTurn,
  ChatUiMessage,
  RawTrendInput,
  ResearchTrendApiResponse,
  Trend,
} from "../types/trend";
import { buildActiveChartContext } from "../utils/trendSanitizer";

interface UseGeminiResearcherOptions {
  activeTrends: Trend[];
  yMode: AxisMode;
  p: number;
  windowLabel: string;
  onAddAiTrend: (trend: Trend | RawTrendInput) => Trend;
  onActivateExistingTrend: (trend: Trend) => Trend;
  onApplyAiCard?: (opts: {
    newTrends: Array<Trend | RawTrendInput>;
    existingTrends: Trend[];
    replaceActive: boolean;
    suggestedHook?: string;
    suggestedHeadline?: string;
  }) => Trend[];
}

export function isTransientNetworkError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /load failed|failed to fetch|networkerror|network request failed|aborted/i.test(
    msg
  );
}

export function formatResearchClientError(err: unknown, hostname?: string): string {
  const msg = err instanceof Error ? err.message : "Unknown error";
  const host =
    hostname ??
    (typeof window !== "undefined" ? window.location.hostname : "");
  const isLocal = host === "localhost" || host === "127.0.0.1";

  if (isTransientNetworkError(err)) {
    return "Connection was interrupted while researching (mobile network blip or tab backgrounded). Please tap Try again.";
  }
  if (isLocal) {
    return `Could not reach Gemini right now (${msg}). Check \`GEMINI_API_KEY\` in \`.env\` and try again.`;
  }
  return `Could not complete AI research right now (${msg}). Please try again in a moment.`;
}

export function useGeminiResearcher({
  activeTrends,
  yMode,
  p,
  windowLabel,
  onAddAiTrend,
  onActivateExistingTrend,
  onApplyAiCard,
}: UseGeminiResearcherOptions) {
  const [messages, setMessages] = useState<ChatUiMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);
  const [supabaseConfigured, setSupabaseConfigured] = useState<boolean | null>(
    null
  );
  const [modelName, setModelName] = useState<string>("gemini-3-flash-preview");
  const historyRef = useRef<ChatTurn[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/health")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setGeminiConfigured(Boolean(data.geminiConfigured));
        setSupabaseConfigured(Boolean(data.supabaseConfigured));
        if (typeof data.model === "string") setModelName(data.model);
      })
      .catch(() => {
        if (!cancelled) {
          setGeminiConfigured(null);
          setSupabaseConfigured(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const sendMessage = useCallback(
    async (userText: string, opts?: { mode?: "new_card" | "add" }) => {
      const trimmed = userText.trim();
      if (!trimmed || isLoading) return;

      setIsLoading(true);
      const userMsgId = `u_${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        { id: userMsgId, role: "user", text: trimmed },
      ]);

      const contextPrefix = buildActiveChartContext(
        activeTrends,
        yMode,
        p,
        windowLabel
      );
      const userMessageForApi = `${contextPrefix}\n\nUser request: ${trimmed}`;

      const nextHistory: ChatTurn[] = [
        ...historyRef.current,
        { role: "user" as const, text: userMessageForApi },
      ].slice(-10);

      const postResearch = () =>
        fetch("/api/research-trend", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            history: nextHistory,
            ...(opts?.mode ? { mode: opts.mode } : {}),
          }),
        });

      try {
        let res: Response;
        try {
          res = await postResearch();
        } catch (firstErr) {
          if (isTransientNetworkError(firstErr)) {
            await new Promise((r) => setTimeout(r, 800));
            res = await postResearch();
          } else {
            throw firstErr;
          }
        }

        const data = (await res.json().catch(() => ({}))) as ResearchTrendApiResponse;

        if (!res.ok) {
          if (res.status === 429) {
            setMessages((prev) => [
              ...prev,
              {
                id: `rl_${Date.now()}`,
                role: "model",
                title:
                  data.code === "global_day"
                    ? "Daily AI limit reached"
                    : "Slow down a moment",
                text:
                  data.error ||
                  "AI research is temporarily rate-limited. Please try again shortly.",
                isError: true,
              },
            ]);
            return;
          }
          throw new Error(data.error || `API returned status ${res.status}`);
        }

        let addedTrend: Trend | undefined;
        let addedTrends: Trend[] | undefined;
        let existingTrend: Trend | undefined;
        let isError = false;
        let replyText = data.replyText || "";

        const incomingNew: Array<Trend | RawTrendInput> =
          data.savedTrends && data.savedTrends.length > 0
            ? data.savedTrends.map((t) => ({
                ...t,
                sources: t.sources ?? data.sources,
              }))
            : data.savedTrend
              ? [{ ...data.savedTrend, sources: data.savedTrend.sources ?? data.sources }]
              : data.addedTrends && data.addedTrends.length > 0
                ? data.addedTrends.map((t) => ({
                    ...t,
                    sources: t.sources ?? data.sources,
                  }))
                : data.addedTrend
                  ? [{ ...data.addedTrend, sources: data.addedTrend.sources ?? data.sources }]
                  : [];

        const incomingExisting: Trend[] =
          data.existingTrends && data.existingTrends.length > 0
            ? data.existingTrends
            : data.existingTrend
              ? [data.existingTrend]
              : [];

        if ((incomingNew.length > 0 || incomingExisting.length > 0) && onApplyAiCard) {
          try {
            const plotted = onApplyAiCard({
              newTrends: incomingNew,
              existingTrends: incomingExisting,
              replaceActive:
                data.replaceActive !== undefined
                  ? data.replaceActive
                  : opts?.mode !== "add",
              suggestedHook: data.suggestedHook,
              suggestedHeadline: data.suggestedHeadline,
            });
            addedTrends = plotted;
            addedTrend = plotted[0];
            if (data.isDuplicate && incomingExisting[0]) {
              existingTrend = incomingExisting[0];
            }
          } catch {
            isError = true;
            replyText =
              replyText ||
              "I generated trend data, but some values were invalid for a logarithmic scale. Try asking again!";
          }
        } else if (data.isDuplicate && data.existingTrend) {
          existingTrend = onActivateExistingTrend(data.existingTrend);
        } else if (incomingNew.length > 0) {
          try {
            addedTrend = onAddAiTrend(incomingNew[0]);
            addedTrends = [addedTrend];
          } catch {
            isError = true;
            replyText =
              replyText ||
              "I generated trend data, but some values were invalid for a logarithmic scale. Try asking again!";
          }
        }

        if (!replyText && addedTrend) {
          replyText = `Added **${addedTrend.name}** to your chart.`;
        }

        historyRef.current = [
          ...nextHistory,
          { role: "model" as const, text: replyText },
        ].slice(-10);

        setMessages((prev) => [
          ...prev,
          {
            id: `m_${Date.now()}`,
            role: "model",
            text: replyText,
            addedTrend,
            addedTrends,
            existingTrend,
            isDuplicate: Boolean(data.isDuplicate && existingTrend),
            persistedToDb: data.persistedToDb,
            replaceActive: data.replaceActive,
            suggestedHook: data.suggestedHook,
            suggestedHeadline: data.suggestedHeadline,
            suggestedActions: data.suggestedActions,
            sources: data.sources,
            isError,
          },
        ]);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e_${Date.now()}`,
            role: "model",
            text: formatResearchClientError(err),
            isError: true,
          },
        ]);
      } finally {
        setIsLoading(false);
      }
    },
    [
      activeTrends,
      isLoading,
      onActivateExistingTrend,
      onAddAiTrend,
      onApplyAiCard,
      p,
      windowLabel,
      yMode,
    ]
  );

  const clearChat = useCallback(() => {
    historyRef.current = [];
    setMessages([]);
  }, []);

  return {
    messages,
    isLoading,
    geminiConfigured,
    supabaseConfigured,
    modelName,
    sendMessage,
    clearChat,
  };
}
