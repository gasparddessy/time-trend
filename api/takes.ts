import type { IncomingMessage, ServerResponse } from "node:http";
import { verifyAdminToken } from "../server/adminAuth.js";
import cardChatHandler from "../server/cardChatHandler.js";
import takeStoryboardHandler from "../server/takeStoryboardHandler.js";
import {
  buildActorKey,
  createCommunityTake,
  createImprovementSuggestion,
  generateAiTakeCoachResponse,
  getCardReactions,
  likeCommunityTake,
  listApprovedContributorsForCard,
  listFeaturedCommunityTakes,
  listImprovementSuggestions,
  listTakesForCard,
  moderateCommunityTake,
  moderateImprovementSuggestion,
  recordCardReaction,
  reportCommunityTake,
  type ImprovementKind,
  type ReactionKind,
  type TakeStatus,
} from "../server/takesEngine.js";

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

function getDeviceId(req: IncomingMessage, body: Record<string, unknown>): string | undefined {
  const hdr = req.headers["x-device-id"];
  if (typeof hdr === "string" && hdr.trim()) return hdr.trim().slice(0, 64);
  if (typeof body.deviceId === "string" && body.deviceId.trim()) {
    return body.deviceId.trim().slice(0, 64);
  }
  return undefined;
}

/**
 * Phase 11 Takes, Hope/Worry Reactions, AI Coach & Improvement Queue API (Supabase-persisted).
 * GET   /api/takes?cardKey=...(&admin=1)
 * POST  /api/takes { action: "create" | "coach" | "react" | "like" | "report" | "improve", ... }
 * PATCH /api/takes (admin moderation: { takeId, status })
 */
export default async function handler(
  req: ServerlessRequest,
  res: ServerResponse
) {
  const reqUrl = new URL(req.url || "/api/takes", "http://localhost");
  const subRoute = reqUrl.searchParams.get("route");
  if (subRoute === "card-chat" || reqUrl.pathname === "/api/card-chat") {
    return cardChatHandler(req, res);
  }
  if (subRoute === "take-storyboard" || reqUrl.pathname === "/api/take-storyboard") {
    return takeStoryboardHandler(req, res);
  }

  res.setHeader("Content-Type", "application/json; charset=utf-8");

  const supabase = {
    url: process.env.SUPABASE_PROJECT_URL || process.env.SUPABASE_URL || "",
    apiKey:
      process.env.SUPABASE_PROJECT_API_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      "",
  };
  const geminiApiKey = process.env.GEMINI_API_KEY || "";
  const isAdmin = verifyAdminToken(
    req.headers.authorization,
    process.env.ADMIN_TOKEN
  );

  if (req.method === "GET") {
    const url = new URL(req.url || "/api/takes", "http://localhost");
    const wantFeatured = url.searchParams.get("featured") === "1";
    if (wantFeatured) {
      const featuredTakes = await listFeaturedCommunityTakes(supabase, 12);
      res.statusCode = 200;
      res.end(JSON.stringify({ featuredTakes }));
      return;
    }

    const cardKey = (url.searchParams.get("cardKey") || "").trim();
    const wantAdmin = url.searchParams.get("admin") === "1" && isAdmin;

    const [takes, reactions, improvedBy, improvements] = await Promise.all([
      listTakesForCard(supabase, cardKey, wantAdmin),
      cardKey ? getCardReactions(supabase, cardKey) : Promise.resolve(null),
      cardKey ? listApprovedContributorsForCard(supabase, cardKey) : Promise.resolve([]),
      wantAdmin ? listImprovementSuggestions(supabase) : Promise.resolve(undefined),
    ]);

    res.statusCode = 200;
    res.end(JSON.stringify({ takes, reactions, improvedBy, improvements }));
    return;
  }

  if (req.method === "POST") {
    try {
      const body = await readBody(req);
      const action = typeof body.action === "string" ? body.action : "create";
      const cardKey = typeof body.cardKey === "string" ? body.cardKey.trim() : "";

      if (action === "coach") {
        const result = await generateAiTakeCoachResponse({
          cardKey,
          cardTitle: String(body.cardTitle ?? "this curve"),
          factLine: String(body.factLine ?? ""),
          computedRatios: Array.isArray(body.computedRatios)
            ? body.computedRatios.filter((n): n is number => typeof n === "number")
            : [],
          draftText: typeof body.draftText === "string" ? body.draftText : undefined,
          geminiApiKey,
        });
        res.statusCode = 200;
        res.end(JSON.stringify(result));
        return;
      }

      const ip = getClientIp(req);
      const deviceId = getDeviceId(req, body);
      const actorKey = buildActorKey(ip, deviceId);

      if (action === "react") {
        const reaction: ReactionKind = body.reaction === "worry" ? "worry" : "hope";
        if (!cardKey) {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, error: "Missing cardKey" }));
          return;
        }
        const summary = await recordCardReaction(supabase, cardKey, reaction, actorKey, ip);
        res.statusCode = summary.rateLimited ? 429 : 200;
        res.end(JSON.stringify({ ok: !summary.rateLimited, reactions: summary }));
        return;
      }

      if (action === "like") {
        const takeId = typeof body.takeId === "string" ? body.takeId : "";
        const result = await likeCommunityTake(supabase, takeId, actorKey, ip);
        res.statusCode = result.rateLimited ? 429 : result.ok ? 200 : 404;
        res.end(JSON.stringify(result));
        return;
      }

      if (action === "report") {
        const takeId = typeof body.takeId === "string" ? body.takeId : "";
        const reason = typeof body.reason === "string" ? body.reason : undefined;
        const result = await reportCommunityTake(supabase, takeId, reason, actorKey, ip);
        res.statusCode = result.rateLimited ? 429 : result.ok ? 200 : 404;
        res.end(JSON.stringify(result));
        return;
      }

      if (action === "improve") {
        const kind = (body.kind as ImprovementKind) || "hook";
        const result = await createImprovementSuggestion({
          supabase,
          cardKey,
          kind,
          suggestion: String(body.suggestion ?? ""),
          sourceUrl: typeof body.sourceUrl === "string" ? body.sourceUrl : undefined,
          contributorName: String(body.contributorName ?? "Reader"),
          actorKey,
        });
        res.statusCode = result.rateLimited ? 429 : result.ok ? 200 : 400;
        res.end(JSON.stringify(result));
        return;
      }

      const result = await createCommunityTake({
        supabase,
        ip,
        deviceId,
        cardKey,
        text: String(body.text ?? ""),
        authorName: String(body.authorName ?? ""),
        authorHandle:
          typeof body.authorHandle === "string" ? body.authorHandle : undefined,
        stance:
          body.stance === "optimistic" ||
          body.stance === "worried" ||
          body.stance === "contrarian"
            ? body.stance
            : "neutral",
        computedRatios: Array.isArray(body.computedRatios)
          ? body.computedRatios.filter((n): n is number => typeof n === "number")
          : [],
        hasPendingDataset: Boolean(body.hasPendingDataset),
        geminiApiKey,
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
    return;
  }

  if (req.method === "PATCH") {
    if (!isAdmin) {
      res.statusCode = 401;
      res.end(JSON.stringify({ ok: false, error: "Admin authentication required." }));
      return;
    }
    try {
      const body = await readBody(req);
      if (typeof body.improvementId === "string" && body.improvementId.trim()) {
        const impStatus = body.status;
        if (impStatus !== "approved" && impStatus !== "rejected") {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, error: "Invalid improvement status." }));
          return;
        }
        const result = await moderateImprovementSuggestion(
          supabase,
          body.improvementId.trim(),
          impStatus
        );
        res.statusCode = result.ok ? 200 : 404;
        res.end(JSON.stringify(result));
        return;
      }

      const takeId = typeof body.takeId === "string" ? body.takeId : "";
      const rawStatus = body.status as TakeStatus | undefined;
      if (
        rawStatus !== undefined &&
        rawStatus !== "published" &&
        rawStatus !== "held" &&
        rawStatus !== "rejected"
      ) {
        res.statusCode = 400;
        res.end(JSON.stringify({ ok: false, error: "Invalid take status." }));
        return;
      }
      const featured =
        typeof body.featuredInCarousel === "boolean"
          ? body.featuredInCarousel
          : undefined;
      const result = await moderateCommunityTake(
        supabase,
        takeId,
        rawStatus,
        featured
      );
      res.statusCode = result.ok ? 200 : 404;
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
    return;
  }

  res.statusCode = 405;
  res.end(JSON.stringify({ ok: false, error: "Method not allowed" }));
}
