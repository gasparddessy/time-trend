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
}

export function useGeminiResearcher({
  activeTrends,
  yMode,
  p,
  windowLabel,
  onAddAiTrend,
  onActivateExistingTrend,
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
    async (userText: string) => {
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

      try {
        const res = await fetch("/api/research-trend", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ history: nextHistory }),
        });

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
        let existingTrend: Trend | undefined;
        let isError = false;
        let replyText = data.replyText || "";

        if (data.isDuplicate && data.existingTrend) {
          existingTrend = onActivateExistingTrend(data.existingTrend);
        } else if (data.savedTrend || data.addedTrend) {
          try {
            const payload = data.savedTrend
              ? {
                  ...data.savedTrend,
                  sources: data.savedTrend.sources ?? data.sources,
                }
              : {
                  ...data.addedTrend!,
                  sources: data.addedTrend!.sources ?? data.sources,
                };
            addedTrend = onAddAiTrend(payload);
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
            existingTrend,
            isDuplicate: Boolean(data.isDuplicate && existingTrend),
            persistedToDb: data.persistedToDb,
            sources: data.sources,
            isError,
          },
        ]);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unknown error";
        setMessages((prev) => [
          ...prev,
          {
            id: `e_${Date.now()}`,
            role: "model",
            text: `Could not reach Gemini right now (${msg}). Check \`GEMINI_API_KEY\` in \`.env\` and try again.`,
            isError: true,
          },
        ]);
      } finally {
        setIsLoading(false);
      }
    },
    [activeTrends, isLoading, onActivateExistingTrend, onAddAiTrend, p, windowLabel, yMode]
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
