import type { IncomingMessage, ServerResponse } from "node:http";
import {
  isValidCardMetricEvent,
  recordCardMetric,
} from "../server/rankingEngine.js";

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
  if (typeof fwd === "string" && fwd.trim()) {
    return fwd.split(",")[0].trim();
  }
  return req.socket?.remoteAddress || "unknown";
}

/**
 * POST /api/card-event
 * Records a Phase 10 Part A card & dataset interaction or dwell metric.
 * Supports both JSON fetch and text/plain navigator.sendBeacon payloads.
 */
export default async function handler(
  req: ServerlessRequest,
  res: ServerResponse
) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  if (req.method !== "POST") {
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, error: "Method not allowed" }));
    return;
  }

  try {
    const body = await readBody(req);
    const cardKey = typeof body.cardKey === "string" ? body.cardKey.trim() : "";
    const trendIds = Array.isArray(body.trendIds)
      ? body.trendIds
          .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
          .slice(0, 6)
      : [];
    const event = body.event;
    const dwellSeconds =
      typeof body.dwellSeconds === "number" && Number.isFinite(body.dwellSeconds)
        ? body.dwellSeconds
        : 0;

    if (!cardKey || !isValidCardMetricEvent(event)) {
      res.statusCode = 400;
      res.end(JSON.stringify({ ok: false, error: "Invalid card metric payload." }));
      return;
    }

    const supabase = {
      url: process.env.SUPABASE_PROJECT_URL || process.env.SUPABASE_URL || "",
      apiKey:
        process.env.SUPABASE_PROJECT_API_KEY ||
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        "",
    };

    const result = await recordCardMetric({
      supabase,
      ip: getClientIp(req),
      cardKey,
      trendIds,
      event,
      dwellSeconds,
    });

    res.statusCode = result.rateLimited ? 429 : result.ok ? 200 : 400;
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
