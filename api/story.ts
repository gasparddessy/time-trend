import type { IncomingMessage, ServerResponse } from "node:http";
import { checkResearchRateLimit } from "../server/rateLimiter.js";
import {
  buildDeterministicFallbackStory,
  generateAiStoryCopy,
} from "../server/storyGenerator.js";
import {
  getCachedStoryFromDb,
  saveStoryToDb,
} from "../server/supabaseStories.js";
import type { ComputedStoryFacts } from "../src/utils/autoFit";

type ServerlessRequest = IncomingMessage & { body?: unknown };

async function readBody(req: ServerlessRequest): Promise<Record<string, unknown>> {
  if (req.body !== undefined) {
    if (typeof req.body === "string") {
      return req.body.trim() ? (JSON.parse(req.body) as Record<string, unknown>) : {};
    }
    return (req.body as Record<string, unknown>) ?? {};
  }
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk: Buffer) => {
      raw += chunk.toString("utf8");
      if (raw.length > 128_000) reject(new Error("Payload too large"));
    });
    req.on("end", () => {
      try {
        resolve(raw.trim() ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function getClientIp(req: IncomingMessage): string {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) return fwd.split(",")[0].trim();
  return req.socket?.remoteAddress || "unknown";
}

/**
 * Generates (or returns cached) concise hook + headline copy using Gemini Flash-Lite
 * strictly grounded in computed numerical facts, cached in Supabase `stories`.
 */
export default async function handler(
  req: ServerlessRequest,
  res: ServerResponse
) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  if (req.method !== "POST") {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }

  try {
    const body = await readBody(req);
    const storyId = typeof body.storyId === "string" ? body.storyId.trim() : "";
    const timeWindow =
      typeof body.timeWindow === "string" ? body.timeWindow.trim() : "full";
    const forceRefresh = Boolean(body.forceRefresh);
    const facts = body.facts as ComputedStoryFacts | undefined;

    if (!facts || !Array.isArray(facts.trends) || facts.trends.length === 0) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: "Missing computed story facts." }));
      return;
    }

    const supabaseCfg = {
      url: process.env.SUPABASE_PROJECT_URL || process.env.SUPABASE_URL || "",
      apiKey:
        process.env.SUPABASE_PROJECT_API_KEY ||
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        "",
    };

    // 1. Check Supabase cache first (zero Gemini cost for repeat pairings!)
    if (storyId && !forceRefresh) {
      const cached = await getCachedStoryFromDb(supabaseCfg, storyId);
      if (cached) {
        res.statusCode = 200;
        res.end(
          JSON.stringify({
            story: {
              ...cached.story_json,
              source: cached.source,
            },
            cached: true,
          })
        );
        return;
      }
    }

    // 2. Enforce shared rate limit + global daily cap
    const dailyCap = Number(process.env.DAILY_AI_CAP) || 200;
    const limit = await checkResearchRateLimit({
      supabase: supabaseCfg,
      ip: getClientIp(req),
      perMinute: 8,
      perDay: 40,
      globalDailyCap: dailyCap,
    });

    if (!limit.allowed) {
      // Gracefully return deterministic template copy even if AI cap is reached
      const fallback = buildDeterministicFallbackStory(facts);
      res.statusCode = 200;
      res.end(JSON.stringify({ story: fallback, cached: false, rateLimited: true }));
      return;
    }

    // 3. Generate with Gemini Flash-Lite + strict number guardrails
    const generated = await generateAiStoryCopy({
      facts,
      apiKey: process.env.GEMINI_API_KEY || "",
      model: process.env.GEMINI_STORY_MODEL || "gemini-2.5-flash-lite",
    });

    // 4. Cache valid AI story into Supabase `stories`
    if (storyId && generated.source === "ai") {
      await saveStoryToDb(supabaseCfg, {
        id: storyId,
        trend_ids: facts.trends.map((t) => t.id),
        time_window: timeWindow,
        story_json: {
          hook: generated.hook,
          headline: generated.headline,
          title: generated.title,
          suggestedMode: generated.suggestedMode,
        },
        source: "ai",
        status: "auto",
      });
    }

    res.statusCode = 200;
    res.end(JSON.stringify({ story: generated, cached: false }));
  } catch (err) {
    res.statusCode = 400;
    res.end(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Story generation failed",
      })
    );
  }
}
