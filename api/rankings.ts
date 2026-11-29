import type { IncomingMessage, ServerResponse } from "node:http";
import { verifyAdminToken } from "../server/adminAuth.js";
import {
  computeEntityRankings,
  fetchAdmin14dHeadlineMetrics,
  fetchCardTakeLikeSignals,
  fetchDailyMetricRows,
  fetchEditorialOverrides,
  saveEditorialControl,
  toPublicRankingSummary,
  type EditorialControl,
} from "../server/rankingEngine.js";
import { listTrendsFromDb } from "../server/supabaseTrends.js";
import { listStoriesFromDb } from "../server/supabaseStories.js";

const DEFAULT_STORY_EDITORIAL: ReadonlyArray<{
  id: string;
  order: number;
  hidden?: boolean;
}> = [
  { id: "weapons", order: 1 },
  { id: "information", order: 2 },
  { id: "reach", order: 3 },
  { id: "energy", order: 4 },
  { id: "great_acceleration", order: 5 },
  { id: "livestock_people", order: 6 },
  { id: "speed", order: 7 },
  { id: "compute", order: 8 },
  { id: "child_survival", order: 9 },
  { id: "malaria", order: 10 },
  { id: "extreme_poverty", order: 11 },
  { id: "famine", order: 12 },
  { id: "wealth_per_person", order: 13 },
  { id: "carbon_emissions", order: 14 },
  { id: "solar_power_price", order: 15 },
  { id: "reading_genes", order: 16 },
  { id: "plastic", order: 17 },
  { id: "literacy", order: 18 },
];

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

/**
 * GET   /api/rankings?type=card|dataset  -> cached 10-min popularity + editorial ranking
 * PATCH /api/rankings                    -> admin-only Pin / Editorial Rank / Hide update
 */
export default async function handler(
  req: ServerlessRequest,
  res: ServerResponse
) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  const supabase = {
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
    const url = new URL(req.url || "/api/rankings", "http://localhost");
    const rawType = (url.searchParams.get("type") || "card").toLowerCase();
    const type: "card" | "dataset" = rawType === "dataset" ? "dataset" : "card";
    const includeHidden = url.searchParams.get("includeHidden") === "1" && isAdmin;

    const [dailyRows, overrides, takeLikeSignals] = await Promise.all([
      fetchDailyMetricRows(supabase, type),
      fetchEditorialOverrides(supabase, type),
      type === "card" ? fetchCardTakeLikeSignals(supabase) : Promise.resolve([]),
    ]);

    const entities: EditorialControl[] = [];
    const seen = new Set<string>();

    if (type === "card") {
      for (const preset of DEFAULT_STORY_EDITORIAL) {
        if (preset.hidden && !includeHidden) continue;
        const ov = overrides.get(preset.id);
        entities.push({
          entityId: preset.id,
          editorialRank: ov?.editorialRank ?? preset.order,
          pinned: ov?.pinned ?? false,
          hidden: ov?.hidden ?? Boolean(preset.hidden),
        });
        seen.add(preset.id);
      }

      const dbStories = await listStoriesFromDb(supabase, {
        includeAll: includeHidden,
      });
      let nextRank = DEFAULT_STORY_EDITORIAL.length + 1;
      for (const st of dbStories) {
        if (seen.has(st.id)) continue;
        const ov = overrides.get(st.id);
        entities.push({
          entityId: st.id,
          editorialRank: ov?.editorialRank ?? nextRank++,
          pinned: ov?.pinned ?? st.status === "featured",
          hidden: ov?.hidden ?? st.status === "rejected",
          isNewcomer: true,
        });
        seen.add(st.id);
      }
    } else {
      const { trends } = await listTrendsFromDb(supabase, {
        status: includeHidden ? "all" : "approved",
      });
      trends.forEach((tr, idx) => {
        const ov = overrides.get(tr.id);
        entities.push({
          entityId: tr.id,
          editorialRank: ov?.editorialRank ?? idx + 1,
          pinned: ov?.pinned ?? false,
          hidden: ov?.hidden ?? false,
          isNewcomer: Boolean(tr.isCustom),
        });
      });
    }

    const rankings = computeEntityRankings({
      entities,
      dailyRows,
      takeLikeSignals,
      includeHidden,
    });

    const headlineMetrics = isAdmin
      ? await fetchAdmin14dHeadlineMetrics(supabase, rankings)
      : undefined;

    const payloadRankings = isAdmin
      ? rankings
      : rankings.map(toPublicRankingSummary);

    if (!isAdmin && !includeHidden) {
      res.setHeader(
        "Cache-Control",
        "public, s-maxage=600, stale-while-revalidate=120"
      );
    } else {
      res.setHeader("Cache-Control", "no-store");
    }

    res.statusCode = 200;
    res.end(
      JSON.stringify({
        type,
        rankings: payloadRankings,
        ...(headlineMetrics ? { headlineMetrics } : {}),
        generatedAt: new Date().toISOString(),
      })
    );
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
      const type: "card" | "dataset" =
        body.type === "dataset" ? "dataset" : "card";
      const entityId =
        typeof body.entityId === "string" ? body.entityId.trim() : "";
      if (!entityId) {
        res.statusCode = 400;
        res.end(JSON.stringify({ ok: false, error: "Missing entityId." }));
        return;
      }
      const editorialRank =
        typeof body.editorialRank === "number" && Number.isFinite(body.editorialRank)
          ? Math.max(1, Math.min(9999, Math.round(body.editorialRank)))
          : 100;
      const pinned = Boolean(body.pinned);
      const hidden = Boolean(body.hidden);

      const result = await saveEditorialControl(supabase, type, {
        entityId,
        editorialRank,
        pinned,
        hidden,
      });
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
  res.end(JSON.stringify({ ok: false, error: "Method not allowed" }));
}
