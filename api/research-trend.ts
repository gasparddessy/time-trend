import type { IncomingMessage, ServerResponse } from "node:http";
import { handleResearchTrendRequest } from "../server/geminiResearcher.js";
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
    const body = await getBody(req);
    const existing = await listTrendsFromDb(supabaseCfg, { status: "approved" });

    const result = await handleResearchTrendRequest(body, {
      apiKey: process.env.GEMINI_API_KEY || "",
      model: process.env.GEMINI_MODEL || "gemini-3-flash-preview",
      existingTrends: existing.trends,
    });

    if (result.status === 200 && result.body.addedTrend) {
      const saved = await saveAiTrendToDb(supabaseCfg, result.body.addedTrend);
      if (saved.duplicateOf) {
        result.body.addedTrend = undefined;
        result.body.existingTrend = saved.duplicateOf;
        result.body.isDuplicate = true;
        result.body.persistedToDb = false;
        result.body.replyText = `A similar dataset (**${saved.duplicateOf.name}**, in \`${saved.duplicateOf.unit}\`) already exists in the library, so I plotted it on your chart instead of creating a duplicate.`;
      } else {
        result.body.savedTrend = saved.trend;
        result.body.persistedToDb = saved.persisted;
        if (saved.warning) result.body.dbWarning = saved.warning;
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
