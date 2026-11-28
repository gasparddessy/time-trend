import {
  FunctionCallingConfigMode,
  GoogleGenAI,
  Type,
  type FunctionDeclaration,
} from "@google/genai";
import type {
  ChatTurn,
  RawTrendInput,
  ResearchTrendApiResponse,
  SourceCitation,
  Trend,
} from "../src/types/trend";
import { findSimilarTrend } from "../src/utils/trendSanitizer.js";

const SYSTEM_INSTRUCTION = `You are Humanity Curve AI, an expert data journalist, historian of technology, and evolutionary quantitative researcher embedded inside the Humanity Curve multi-dataset logarithmic comparator web app.

Your three roles:
1. DUPLICATE CHECK FIRST: You are given the full catalog of Existing Datasets already saved in the database. Whenever the user asks to add, plot, graph, or create a dataset that is identical or substantially similar in concept and unit to an existing dataset (e.g., "World Population" when "Global Population" exists, or "Cost of Computing" / "FLOPS per dollar" when "Compute per Dollar (FLOPS/$)" exists), DO NOT call \`add_trend\`. Instead, call \`activate_existing_dataset\` with that existing dataset's exact \`datasetId\` and a brief friendly message letting the user know a similar dataset already exists and has been activated on the chart.
   - Only create a new dataset if the user asks for a genuinely distinct metric/unit (e.g., "Weapon Lethal Range" vs "Weapon Power" are distinct) OR explicitly asks to create a separate regional/specialized variant.

2. ADDING NEW DATASETS: When the requested dataset is genuinely new, call \`add_trend\` with 7 to 11 historically grounded milestones spanning from deep history (up to 2000000 yearsBeforePresent if applicable, or the earliest relevant era) to 1 ("Present"), along with a crisp 1-2 sentence analytical \`insight\`.
   - Every milestone "value" MUST be a strictly positive number (> 0) suitable for log10 plotting.
   - Sort points oldest to newest (largest yearsBeforePresent down to 1).

3. ANALYTICAL QUESTIONS: If the user asks a question about the curves currently displayed on the chart, answer concisely (2-4 sentences) with concrete orders-of-magnitude insights directly in text without calling any tool.`;

const GROUNDED_RESEARCH_INSTRUCTION = `You are Humanity Curve AI, a quantitative historian of science and technology.
ALWAYS use Google Search to verify the latest present-day records and authoritative historical values (even for well-known topics) so citations are grounded in real web sources.
- If the user asks to add, plot, graph, compare, or create a historical dataset, provide:
  1. A crisp 1-2 sentence analytical insight highlighting the main inflection point and total orders of magnitude gained.
  2. A concise bullet list of 7 to 11 historically accurate milestones from deep history up to the present, each with approximate years before present (1 = Present, up to 2000000), era, milestone name, and a strictly positive numeric value (> 0) in a consistent unit.
- If the user asks an analytical question about the current chart, answer concisely in 2-4 sentences with concrete orders-of-magnitude insights.`;

const ACTIVATE_EXISTING_DECLARATION: FunctionDeclaration = {
  name: "activate_existing_dataset",
  description:
    "Prevent creating a duplicate dataset when a substantially similar dataset already exists in the Supabase library, and activate that existing dataset on the chart instead.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      datasetId: {
        type: Type.STRING,
        description:
          "Exact `id` of the matching existing dataset from the provided Existing Datasets catalog.",
      },
      message: {
        type: Type.STRING,
        description:
          "Friendly 1-2 sentence explanation telling the user a similar dataset already exists and has been activated on their chart.",
      },
    },
    required: ["datasetId", "message"],
  },
};

const ADD_TREND_DECLARATION: FunctionDeclaration = {
  name: "add_trend",
  description:
    "Plot a newly researched historical logarithmic dataset onto the user's Humanity Curve chart and save it to Supabase.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      insight: {
        type: Type.STRING,
        description:
          "A crisp 1-2 sentence analytical insight highlighting the dataset's major inflection point and total orders of magnitude gained.",
      },
      name: {
        type: Type.STRING,
        description: "Human-readable name of the dataset (e.g., 'Computing Power').",
      },
      unit: {
        type: Type.STRING,
        description: "Full unit name (e.g., 'FLOPS', 'Watts', 'Meters').",
      },
      shortUnit: {
        type: Type.STRING,
        description: "Short compact unit label (max 10 chars, e.g., 'FLOPS', 'W', 'm').",
      },
      description: {
        type: Type.STRING,
        description: "Concise one-line description of what the metric measures.",
      },
      points: {
        type: Type.ARRAY,
        description:
          "7 to 11 historically grounded milestones sorted oldest to newest (largest yearsBeforePresent down to 1).",
        items: {
          type: Type.OBJECT,
          properties: {
            yearsBeforePresent: {
              type: Type.NUMBER,
              description: "Years before present, clamped between 1 (Present) and 2000000 (2M ya).",
            },
            timeLabel: {
              type: Type.STRING,
              description: "Short time label such as '2M ya', '10k ya', '1945', 'Present'.",
            },
            era: {
              type: Type.STRING,
              description: "Historical era name.",
            },
            milestone: {
              type: Type.STRING,
              description: "Concrete historical milestone or technological breakthrough.",
            },
            value: {
              type: Type.NUMBER,
              description: "Strictly positive (> 0) numeric quantity for log10 plotting.",
            },
            note: {
              type: Type.STRING,
              description: "Brief context note explaining the milestone.",
            },
          },
          required: ["yearsBeforePresent", "timeLabel", "era", "milestone", "value"],
        },
      },
    },
    required: ["insight", "name", "unit", "shortUnit", "description", "points"],
  },
};

export interface GeminiServerConfig {
  apiKey: string;
  model: string;
  existingTrends?: Trend[];
}

export interface ResearchHandlerResult {
  status: number;
  body: ResearchTrendApiResponse;
}

function extractUserPromptText(lastUserText: string): string {
  const userRequestMatch = lastUserText.match(/User request:\s*([\s\S]*)$/i);
  return (userRequestMatch ? userRequestMatch[1] : lastUserText).trim();
}

function isAddTrendIntent(lastUserText: string): boolean {
  const prompt = extractUserPromptText(lastUserText);
  return /\b(add|plot|graph|chart|create|generate|show me|compare|track|map|overlay)\b/i.test(
    prompt
  );
}

function buildCatalogPrompt(existingTrends: Trend[]): string {
  if (existingTrends.length === 0) return "";
  const lines = existingTrends.map(
    (t) => `- id="${t.id}" | name="${t.name}" | unit="${t.unit}" (${t.shortUnit}) | description="${t.description}"`
  );
  return `\n\nExisting Datasets Library (already saved in Supabase — DO NOT duplicate these):\n${lines.join("\n")}`;
}

function extractGroundingSources(response: unknown): SourceCitation[] {
  const candidates = (
    response as {
      candidates?: Array<{
        groundingMetadata?: {
          groundingChunks?: Array<{
            web?: { uri?: string; title?: string };
          }>;
        };
      }>;
    }
  )?.candidates;

  const chunks = candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const sources: SourceCitation[] = [];

  for (const chunk of chunks) {
    const uri = chunk.web?.uri?.trim();
    if (!uri || !/^https?:\/\//i.test(uri) || seen.has(uri)) continue;
    seen.add(uri);
    let title = chunk.web?.title?.trim() ?? "";
    if (!title) {
      try {
        title = new URL(uri).hostname.replace(/^www\./, "");
      } catch {
        title = "Web Source";
      }
    }
    sources.push({ title: title.slice(0, 80), url: uri });
    if (sources.length >= 6) break;
  }

  return sources;
}

function extractFallbackJsonTrend(text: string): {
  cleanText: string;
  trend?: RawTrendInput;
} {
  const regex = /```json\s*([\s\S]*?)```/i;
  const match = text.match(regex);
  if (!match) return { cleanText: text.trim() };

  const cleanText = text.replace(regex, "").trim();
  try {
    const parsed = JSON.parse(match[1].trim());
    if (parsed && parsed.action === "add_trend" && parsed.trend) {
      return { cleanText, trend: parsed.trend as RawTrendInput };
    }
  } catch {
    // ignore malformed fallback block
  }
  return { cleanText };
}

function isRetryableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const status = (err as { status?: number }).status;
  if (typeof status === "number" && (status === 429 || status >= 500)) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return /\b(429|500|502|503|504)\b|rate limit|temporarily unavailable/i.test(msg);
}

async function callWithBackoff<T>(fn: () => Promise<T>): Promise<T> {
  const delays = [1000, 2000, 4000];
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < delays.length && isRetryableError(err)) {
        await new Promise((r) => setTimeout(r, delays[attempt]));
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

export async function handleResearchTrendRequest(
  rawBody: unknown,
  config: GeminiServerConfig
): Promise<ResearchHandlerResult> {
  if (!config.apiKey.trim()) {
    return {
      status: 503,
      body: {
        replyText: "",
        code: "MISSING_API_KEY",
        error:
          "GEMINI_API_KEY is not configured on the server. Add it to .env and restart Vite.",
      },
    };
  }

  const body = rawBody as { history?: unknown };
  if (!body || !Array.isArray(body.history) || body.history.length === 0) {
    return {
      status: 400,
      body: {
        replyText: "",
        error: "Request must include a non-empty conversation history array.",
      },
    };
  }

  const sanitizedHistory: ChatTurn[] = body.history
    .filter(
      (item): item is ChatTurn =>
        Boolean(
          item &&
            typeof item === "object" &&
            ((item as ChatTurn).role === "user" || (item as ChatTurn).role === "model") &&
            typeof (item as ChatTurn).text === "string" &&
            (item as ChatTurn).text.trim().length > 0
        )
    )
    .slice(-10);

  if (sanitizedHistory.length === 0) {
    return {
      status: 400,
      body: {
        replyText: "",
        error: "No valid chat turns found in request.",
      },
    };
  }

  const existingTrends = config.existingTrends ?? [];
  const lastUserTurn = [...sanitizedHistory].reverse().find((t) => t.role === "user");
  const wantsAddTrend = lastUserTurn ? isAddTrendIntent(lastUserTurn.text) : false;

  // Fast Layer-0 deterministic duplicate short-circuit before calling Gemini (saves latency & API cost)
  if (wantsAddTrend && lastUserTurn && existingTrends.length > 0) {
    const rawPrompt = extractUserPromptText(lastUserTurn.text)
      .replace(/^(please\s+)?(add|plot|graph|chart|create|generate|show me|compare|track|map|overlay)\s+(a\s+|an\s+|the\s+)?/i, "")
      .trim();
    const directMatch = findSimilarTrend({ name: rawPrompt }, existingTrends);
    if (directMatch) {
      return {
        status: 200,
        body: {
          replyText: `A similar dataset (**${directMatch.name}**, in \`${directMatch.unit}\`) already exists in your library, so I activated it on your chart instead of creating a duplicate.`,
          existingTrend: directMatch,
          isDuplicate: true,
          model: config.model,
        },
      };
    }
  }

  const ai = new GoogleGenAI({ apiKey: config.apiKey.trim() });
  const contents = sanitizedHistory.map((turn) => ({
    role: turn.role,
    parts: [{ text: turn.text }],
  }));
  const systemWithCatalog = `${SYSTEM_INSTRUCTION}${buildCatalogPrompt(existingTrends)}`;

  try {
    // Stage 1: Grounded Google Search for verifiable facts & citations
    let groundedNotes = "";
    let sources: SourceCitation[] = [];
    let grounded = false;

    try {
      const searchResponse = await callWithBackoff(() =>
        ai.models.generateContent({
          model: config.model,
          contents,
          config: {
            systemInstruction: `${GROUNDED_RESEARCH_INSTRUCTION}${buildCatalogPrompt(existingTrends)}`,
            tools: [{ googleSearch: {} }],
          },
        })
      );
      groundedNotes = (searchResponse.text ?? "").trim();
      sources = extractGroundingSources(searchResponse);
      grounded = sources.length > 0;

      if (!wantsAddTrend && groundedNotes) {
        return {
          status: 200,
          body: {
            replyText: groundedNotes,
            sources: sources.length > 0 ? sources : undefined,
            grounded,
            model: config.model,
          },
        };
      }
    } catch {
      // Gracefully fall through if search tool is unavailable
    }

    // Stage 2: Native Function Calling — Gemini chooses between activating an existing dataset OR adding a genuinely new one
    const extractionContents = groundedNotes
      ? [
          ...contents,
          {
            role: "user" as const,
            parts: [
              {
                text: `First verify whether this request duplicates an existing dataset in the Existing Datasets Library (if so, call \`activate_existing_dataset\`). Otherwise, convert the following grounded research notes into the \`add_trend\` tool call with 7-11 strictly positive milestones sorted oldest to newest:\n\n${groundedNotes}`,
              },
            ],
          },
        ]
      : contents;

    const response = await callWithBackoff(() =>
      ai.models.generateContent({
        model: config.model,
        contents: extractionContents,
        config: {
          systemInstruction: systemWithCatalog,
          tools: [
            {
              functionDeclarations: [
                ACTIVATE_EXISTING_DECLARATION,
                ADD_TREND_DECLARATION,
              ],
            },
          ],
          ...(wantsAddTrend
            ? {
                toolConfig: {
                  functionCallingConfig: {
                    mode: FunctionCallingConfigMode.ANY,
                    allowedFunctionNames: [
                      "activate_existing_dataset",
                      "add_trend",
                    ],
                  },
                },
              }
            : {}),
        },
      })
    );

    const activateCall = response.functionCalls?.find(
      (fc) => fc.name === "activate_existing_dataset"
    );
    if (activateCall && activateCall.args) {
      const args = activateCall.args as Record<string, unknown>;
      const datasetId = String(args.datasetId ?? "").trim();
      const matched = existingTrends.find((t) => t.id === datasetId);
      if (matched) {
        const msg =
          typeof args.message === "string" && args.message.trim()
            ? args.message.trim()
            : `A similar dataset (**${matched.name}**) already exists in your library, so I activated it on your chart instead of creating a duplicate.`;
        return {
          status: 200,
          body: {
            replyText: msg,
            existingTrend: matched,
            isDuplicate: true,
            model: config.model,
          },
        };
      }
    }

    const addTrendCall = response.functionCalls?.find(
      (fc) => fc.name === "add_trend"
    );
    if (addTrendCall && addTrendCall.args) {
      const args = addTrendCall.args as Record<string, unknown>;
      const addedTrend: RawTrendInput = {
        name: String(args.name ?? ""),
        unit: String(args.unit ?? ""),
        shortUnit: String(args.shortUnit ?? args.unit ?? ""),
        description: String(args.description ?? ""),
        points: Array.isArray(args.points) ? args.points : [],
        ...(sources.length > 0 ? { sources } : {}),
      };

      // Deterministic Layer-2 check on the generated name + unit before saving
      const similar = findSimilarTrend(addedTrend, existingTrends);
      if (similar) {
        return {
          status: 200,
          body: {
            replyText: `A similar dataset (**${similar.name}**, in \`${similar.unit}\`) already exists in your library, so I activated it on your chart instead of saving a duplicate.`,
            existingTrend: similar,
            isDuplicate: true,
            model: config.model,
          },
        };
      }

      const insight = typeof args.insight === "string" ? args.insight.trim() : "";
      const replyText = insight || `Added **${addedTrend.name}** to your chart.`;

      return {
        status: 200,
        body: {
          replyText,
          addedTrend,
          sources: sources.length > 0 ? sources : undefined,
          grounded,
          model: config.model,
        },
      };
    }

    const rawText = (response.text ?? "").trim();
    if (!rawText) {
      throw new Error("No response returned by Gemini.");
    }

    const fallback = extractFallbackJsonTrend(rawText);
    return {
      status: 200,
      body: {
        replyText: fallback.cleanText,
        addedTrend: fallback.trend
          ? {
              ...fallback.trend,
              ...(sources.length > 0 ? { sources } : {}),
            }
          : undefined,
        sources: sources.length > 0 ? sources : undefined,
        grounded,
        model: config.model,
      },
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Gemini request failed";
    return {
      status: 502,
      body: {
        replyText: "",
        error: errMsg.slice(0, 200),
      },
    };
  }
}
