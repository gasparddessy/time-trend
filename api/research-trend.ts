import type { IncomingMessage, ServerResponse } from "node:http";
import { handleCardEditRequest, type CardEditorState } from "../server/cardEditor.js";
import { handleStoryDeckRequest } from "../server/storyDeckEditor.js";
import { handleResearchTrendRequest } from "../server/geminiResearcher.js";
import type { StoryDeck } from "../src/types/storyDeck.js";
import { checkResearchRateLimit } from "../server/rateLimiter.js";
import { listTrendsFromDb, saveAiTrendToDb } from "../server/supabaseTrends.js";

type ServerlessRequest = IncomingMessage & { body?: unknown };

async function getBody(req: ServerlessRequest): Promise<unknown> {
  if (req.body !== undefined) {
    if (typeof req.body === "string") {
      return req.body.trim() ? JSON.parse(req.body) : {};
    }
    return req.body;
  }

  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk: Buffer) => {
      raw += chunk.toString("utf8");
      if (raw.length > 512_000) {
        reject(new Error("Request payload too large"));
      }
    });
    req.on("end", () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON request body"));
      }
    });
    req.on("error", reject);
  });
}

function getClientIp(req: IncomingMessage): string {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) {
    return fwd.split(",")[0].trim();
  }
  return req.socket?.remoteAddress || "unknown";
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

/**
 * Production serverless proxy for Gemini AI trend research + moderated Supabase persistence.
 */
export default async function handler(
  req: ServerlessRequest,
  res: ServerResponse
) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  if (req.method !== "POST") {
    res.statusCode = 405;
    res.end(JSON.stringify({ replyText: "", error: "Method not allowed" }));
    return;
  }

  const supabaseCfg = {
    url: process.env.SUPABASE_PROJECT_URL || process.env.SUPABASE_URL || "",
    apiKey:
      process.env.SUPABASE_PROJECT_API_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      "",
  };

  const dailyCap = parsePositiveInt(process.env.DAILY_AI_CAP, 200);
  const limit = await checkResearchRateLimit({
    supabase: supabaseCfg,
    ip: getClientIp(req),
    perMinute: 5,
    perDay: 30,
    globalDailyCap: dailyCap,
  });

  if (!limit.allowed) {
    res.statusCode = 429;
    res.setHeader("Retry-After", String(limit.retryAfterSeconds));
    res.end(
      JSON.stringify({
        replyText: "",
        code: limit.reason || "rate_limited",
        error:
          limit.errorMessage ||
          `Rate limit exceeded. Try again in ${limit.retryAfterSeconds}s.`,
      })
    );
    return;
  }

  try {
    const body = (await getBody(req)) as Record<string, unknown>;
    const existing = await listTrendsFromDb(supabaseCfg, { status: "approved" });

    if (body?.mode === "story_deck") {
      const deckResult = handleStoryDeckRequest({
        prompt: typeof body.prompt === "string" ? body.prompt : undefined,
        deck: (body.deck as StoryDeck | null | undefined) ?? null,
        activeSlideIndex:
          typeof body.activeSlideIndex === "number" ? body.activeSlideIndex : 0,
        existingTrends: existing.trends,
      });
      res.statusCode = deckResult.status;
      res.end(JSON.stringify(deckResult.body));
      return;
    }

    const isEditMode = body?.mode === "edit_card";
    const result = isEditMode
      ? await handleCardEditRequest(
          {
            prompt: typeof body.prompt === "string" ? body.prompt : undefined,
            history: Array.isArray(body.history)
              ? (body.history as Array<{ role: string; text: string }>)
              : undefined,
            cardState: body.cardState as CardEditorState | undefined,
          },
          {
            apiKey: process.env.GEMINI_API_KEY || "",
            model: process.env.GEMINI_MODEL || "gemini-3-flash-preview",
            existingTrends: existing.trends,
          }
        )
      : await handleResearchTrendRequest(body, {
          apiKey: process.env.GEMINI_API_KEY || "",
          model: process.env.GEMINI_MODEL || "gemini-3-flash-preview",
          existingTrends: existing.trends,
        });

    if (result.status === 200) {
      const incomingRaw =
        result.body.cardPatch?.addNewTrends &&
        result.body.cardPatch.addNewTrends.length > 0
          ? result.body.cardPatch.addNewTrends
          : result.body.addedTrends && result.body.addedTrends.length > 0
            ? result.body.addedTrends
            : result.body.addedTrend
              ? [result.body.addedTrend]
              : [];

      if (incomingRaw.length > 0) {
        const savedTrends: typeof existing.trends = [];
        const matchedExisting: typeof existing.trends = [
          ...(result.body.existingTrends ?? []),
          ...(result.body.existingTrend ? [result.body.existingTrend] : []),
        ];
        let anyPersisted = false;

        for (const rawTrend of incomingRaw.slice(0, 2)) {
          const saved = await saveAiTrendToDb(supabaseCfg, rawTrend);
          if (saved.duplicateOf) {
            if (!matchedExisting.some((t) => t.id === saved.duplicateOf!.id)) {
              matchedExisting.push(saved.duplicateOf);
            }
          } else if (saved.trend) {
            savedTrends.push(saved.trend);
            if (saved.persisted) anyPersisted = true;
            if (saved.warning) result.body.dbWarning = saved.warning;
          }
        }

        if (savedTrends.length > 0) {
          result.body.savedTrends = savedTrends;
          result.body.savedTrend = savedTrends[0];
          result.body.persistedToDb = anyPersisted;
          if (result.body.cardPatch) {
            result.body.cardPatch.savedNewTrends = savedTrends;
          }
        }
        if (matchedExisting.length > 0) {
          result.body.existingTrends = matchedExisting;
          if (result.body.cardPatch) {
            const existingIds = new Set(
              result.body.cardPatch.addExistingTrendIds ?? []
            );
            for (const m of matchedExisting) existingIds.add(m.id);
            result.body.cardPatch.addExistingTrendIds = Array.from(existingIds);
          }
          if (!result.body.savedTrend) {
            result.body.addedTrend = undefined;
            result.body.existingTrend = matchedExisting[0];
            result.body.isDuplicate = true;
            result.body.persistedToDb = false;
            if (!result.body.cardPatch) {
              result.body.replyText = `A similar dataset (**${matchedExisting[0].name}**, in \`${matchedExisting[0].unit}\`) already exists in the library, so I plotted it on your chart instead of creating a duplicate.`;
            }
          }
        }
      }
    }

    res.statusCode = result.status;
    res.end(JSON.stringify(result.body));
  } catch (err) {
    res.statusCode = 400;
    const message = err instanceof Error ? err.message : "Invalid request";
    res.end(JSON.stringify({ replyText: "", error: message }));
  }
}
