import type { IncomingMessage, ServerResponse } from "node:http";
import {
  handleCardChatTurn,
  type CardChatContext,
  type CardChatMessage,
} from "../server/cardChat.js";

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
      if (raw.length > 48_000) reject(new Error("Payload too large"));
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
 * WP15.1: Chat with the card endpoint (`POST /api/card-chat`).
 * Never stores chat transcripts — only rate-limit counts & confirmed actions.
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
    const cardKey = typeof body.cardKey === "string" ? body.cardKey.trim().slice(0, 120) : "weapons";
    const deviceId =
      typeof body.deviceId === "string"
        ? body.deviceId.trim().slice(0, 64)
        : typeof req.headers["x-device-id"] === "string"
          ? req.headers["x-device-id"].trim().slice(0, 64)
          : undefined;

    const rawMsgs = Array.isArray(body.messages) ? body.messages : [];
    const messages: CardChatMessage[] = rawMsgs
      .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === "object"))
      .slice(-12)
      .map((m) => ({
        role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
        text: String(m.text ?? "").trim().slice(0, 400),
      }))
      .filter((m) => m.text.length > 0);

    const rawCtx =
      body.cardContext && typeof body.cardContext === "object"
        ? (body.cardContext as Record<string, unknown>)
        : {};

    const cardContext: CardChatContext = {
      cardKey,
      title: String(rawCtx.title ?? cardKey).slice(0, 100),
      hook: String(rawCtx.hook ?? "").slice(0, 200),
      headline: String(rawCtx.headline ?? "").slice(0, 260),
      keyYear: typeof rawCtx.keyYear === "string" ? rawCtx.keyYear.slice(0, 16) : null,
      trends: Array.isArray(rawCtx.trends)
        ? (rawCtx.trends as CardChatContext["trends"]).slice(0, 4)
        : [],
      computedRatios: Array.isArray(rawCtx.computedRatios)
        ? rawCtx.computedRatios.filter((n): n is number => typeof n === "number")
        : [],
      libraryNames: Array.isArray(rawCtx.libraryNames)
        ? rawCtx.libraryNames.filter((s): s is string => typeof s === "string").slice(0, 20)
        : [],
    };

    const supabase = {
      url: process.env.SUPABASE_PROJECT_URL || process.env.SUPABASE_URL || "",
      apiKey:
        process.env.SUPABASE_PROJECT_API_KEY ||
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        "",
    };

    const parsedGlobalCap = Number(
      process.env.CARD_CHAT_DAILY_CAP || process.env.DAILY_AI_CAP || "400"
    );

    const result = await handleCardChatTurn({
      supabase,
      geminiApiKey: process.env.GEMINI_API_KEY || "",
      ip: getClientIp(req),
      deviceId,
      cardKey,
      messages,
      cardContext,
      globalDailyCap: Number.isFinite(parsedGlobalCap) && parsedGlobalCap > 0 ? parsedGlobalCap : 400,
    });

    res.statusCode = result.rateLimited ? 429 : 200;
    res.end(JSON.stringify(result));
  } catch (err) {
    res.statusCode = 400;
    res.end(
      JSON.stringify({
        ok: false,
        reply: err instanceof Error ? err.message : "Invalid chat request",
        fallbackActions: true,
      })
    );
  }
}
