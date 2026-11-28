import type { IncomingMessage, ServerResponse } from "node:http";
import { maybeGenerateAutoStoryForCombo } from "../server/autoStoryTrigger.js";
import {
  isValidComboEvent,
  recordComboEvent,
} from "../server/comboStats.js";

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
      if (raw.length > 32_000) reject(new Error("Payload too large"));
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
 * POST /api/combo
 * Records anonymous combination interest events (`view`, `explore`, `studio`, `share`, `link_open`)
 * with session dedupe on the client and per-IP hourly dedupe + rate limiting on the server.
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
    const trendIds = Array.isArray(body.trendIds)
      ? body.trendIds.filter((x): x is string => typeof x === "string" && x.trim().length > 0).slice(0, 8)
      : [];
    const timeWindow =
      typeof body.timeWindow === "string" ? body.timeWindow.trim() : "full";
    const yMode = typeof body.yMode === "string" ? body.yMode.trim() : "multi";
    const storyId =
      typeof body.storyId === "string" && body.storyId.trim()
        ? body.storyId.trim().slice(0, 48)
        : null;

    if (trendIds.length === 0 || !isValidComboEvent(body.event)) {
      res.statusCode = 400;
      res.end(JSON.stringify({ ok: false, error: "Invalid combination event." }));
      return;
    }

    const supabaseCfg = {
      url: process.env.SUPABASE_PROJECT_URL || process.env.SUPABASE_URL || "",
      apiKey:
        process.env.SUPABASE_PROJECT_API_KEY ||
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        "",
    };

    const result = await recordComboEvent(supabaseCfg, {
      trendIds,
      timeWindow,
      yMode,
      event: body.event,
      storyId,
      ip: getClientIp(req),
    });

    if (!result.ok) {
      res.statusCode = 429;
      res.end(JSON.stringify({ ok: false, error: "Too many events." }));
      return;
    }

    // Fire-and-forget auto-story check when combination crosses interest threshold >= 30
    if (result.persisted && result.comboKey) {
      void maybeGenerateAutoStoryForCombo({
        supabase: supabaseCfg,
        geminiApiKey: process.env.GEMINI_API_KEY || "",
        geminiModel: process.env.GEMINI_STORY_MODEL || "gemini-2.5-flash-lite",
        comboKey: result.comboKey,
      });
    }

    res.statusCode = 200;
    res.end(JSON.stringify(result));
  } catch (err) {
    res.statusCode = 400;
    res.end(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : "Invalid request",
      })
    );
  }
}
