import type { IncomingMessage, ServerResponse } from "node:http";
import { verifyAdminToken } from "../server/adminAuth.js";
import { listRankedCombos } from "../server/comboStats.js";
import {
  listStoriesFromDb,
  updateStoryStatusInDb,
  type StoredStoryStatus,
} from "../server/supabaseStories.js";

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
      if (raw.length > 64_000) reject(new Error("Payload too large"));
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

/**
 * Public Story Gallery feed & Admin Curation endpoint:
 * GET   /api/stories          -> public featured/approved/auto stories ordered by share_count
 * GET   /api/stories?admin=1  -> admin-only full list for curation
 * PATCH /api/stories          -> admin-only { id, status: 'approved' | 'featured' | 'rejected' }
 */
export default async function handler(
  req: ServerlessRequest,
  res: ServerResponse
) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  const config = {
    url: process.env.SUPABASE_PROJECT_URL || process.env.SUPABASE_URL || "",
    apiKey:
      process.env.SUPABASE_PROJECT_API_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      "",
  };
  const isAdmin = verifyAdminToken(
    req.headers.authorization,
    process.env.ADMIN_TOKEN
  );

  if (req.method === "GET") {
    const url = new URL(req.url || "/api/stories", "http://localhost");
    const wantAdmin = url.searchParams.get("admin") === "1";
    const rawSort = (url.searchParams.get("sort") || "trending").toLowerCase();
    const comboSort: "trending" | "top" | "new" =
      rawSort === "top" || rawSort === "new" ? rawSort : "trending";

    if (wantAdmin && !isAdmin) {
      res.statusCode = 401;
      res.end(JSON.stringify({ error: "Admin authentication required." }));
      return;
    }
    const [stories, combos] = await Promise.all([
      listStoriesFromDb(config, { includeAll: wantAdmin }),
      listRankedCombos(config, comboSort, 24),
    ]);
    res.statusCode = 200;
    res.end(JSON.stringify({ stories, combos, sort: comboSort }));
    return;
  }

  if (req.method === "PATCH") {
    if (!isAdmin) {
      res.statusCode = 401;
      res.end(JSON.stringify({ error: "Admin authentication required." }));
      return;
    }
    try {
      const body = await readBody(req);
      const id = typeof body.id === "string" ? body.id : "";
      const status = body.status as StoredStoryStatus;
      if (
        status !== "approved" &&
        status !== "featured" &&
        status !== "rejected" &&
        status !== "auto"
      ) {
        res.statusCode = 400;
        res.end(JSON.stringify({ ok: false, error: "Invalid story status." }));
        return;
      }
      const result = await updateStoryStatusInDb(config, id, status);
      res.statusCode = result.ok ? 200 : 400;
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
  res.end(JSON.stringify({ error: "Method not allowed" }));
}
