import { defineConfig, loadEnv, type Plugin, type Connect } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import type { IncomingMessage, ServerResponse } from "node:http";
import { verifyAdminToken } from "./server/adminAuth";
import { handleCardEditRequest, type CardEditorState } from "./server/cardEditor";
import { handleResearchTrendRequest } from "./server/geminiResearcher";
import { checkResearchRateLimit } from "./server/rateLimiter";
import {
  deleteCustomTrendFromDb,
  isSupabaseConfigured,
  listTrendsFromDb,
  saveAiTrendToDb,
  updateTrendStatusInDb,
} from "./server/supabaseTrends";
import {
  buildDeterministicFallbackStory,
  generateAiStoryCopy,
} from "./server/storyGenerator";
import {
  getCachedStoryFromDb,
  listStoriesFromDb,
  saveStoryToDb,
  updateStoryStatusInDb,
  type StoredStoryStatus,
} from "./server/supabaseStories";
import {
  isValidComboEvent,
  listRankedCombos,
  recordComboEvent,
} from "./server/comboStats";
import {
  computeEntityRankings,
  fetchDailyMetricRows,
  fetchEditorialOverrides,
  isValidCardMetricEvent,
  recordCardMetric,
  saveEditorialControl,
  toPublicRankingSummary,
  type EditorialControl,
} from "./server/rankingEngine";
import { ALL_STORY_PRESETS } from "./src/data/stories";
import {
  buildActorKey,
  createCommunityTake,
  createImprovementSuggestion,
  generateAiTakeCoachResponse,
  getCardReactions,
  likeCommunityTake,
  listImprovementSuggestions,
  listTakesForCard,
  moderateCommunityTake,
  moderateImprovementSuggestion,
  recordCardReaction,
  reportCommunityTake,
  type ImprovementKind,
  type ReactionKind,
  type TakeStatus,
} from "./server/takesEngine";
import { maybeGenerateAutoStoryForCombo } from "./server/autoStoryTrigger";
import type { TrendStatus } from "./src/types/trend";
import type { ComputedStoryFacts } from "./src/utils/autoFit";

function readJsonBody(req: IncomingMessage): Promise<unknown> {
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

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

function getClientIp(req: IncomingMessage): string {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) {
    return fwd.split(",")[0].trim();
  }
  return req.socket.remoteAddress || "local";
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

function logscaleApiPlugin(mode: string): Plugin {
  const attachMiddleware = (middlewares: Connect.Server) => {
    const getConfig = () => {
      const env = loadEnv(mode, process.cwd(), "");
      return {
        geminiApiKey: env.GEMINI_API_KEY || process.env.GEMINI_API_KEY || "",
        geminiModel:
          env.GEMINI_MODEL || process.env.GEMINI_MODEL || "gemini-3-flash-preview",
        adminToken: env.ADMIN_TOKEN || process.env.ADMIN_TOKEN || "",
        dailyAiCap: parsePositiveInt(
          env.DAILY_AI_CAP || process.env.DAILY_AI_CAP,
          200
        ),
        supabase: {
          url:
            env.SUPABASE_PROJECT_URL ||
            env.SUPABASE_URL ||
            process.env.SUPABASE_PROJECT_URL ||
            process.env.SUPABASE_URL ||
            "",
          apiKey:
            env.SUPABASE_PROJECT_API_KEY ||
            env.SUPABASE_SERVICE_ROLE_KEY ||
            process.env.SUPABASE_PROJECT_API_KEY ||
            process.env.SUPABASE_SERVICE_ROLE_KEY ||
            "",
        },
      };
    };

    middlewares.use("/api/health", (req, res, next) => {
      if (req.method !== "GET") return next();
      const cfg = getConfig();
      sendJson(res, 200, {
        ok: true,
        geminiConfigured: Boolean(cfg.geminiApiKey.trim()),
        supabaseConfigured: isSupabaseConfigured(cfg.supabase),
        model: cfg.geminiModel,
      });
    });

    middlewares.use("/api/trends", async (req, res, next) => {
      const cfg = getConfig();
      const isAdmin = verifyAdminToken(req.headers.authorization, cfg.adminToken);

      if (req.method === "GET") {
        const url = new URL(req.url || "/", "http://localhost");
        const requestedStatus = url.searchParams.get("status");
        if (requestedStatus && requestedStatus !== "approved") {
          if (!isAdmin) {
            sendJson(res, 401, { error: "Admin authentication required." });
            return;
          }
          const allowedFilter =
            requestedStatus === "pending" ||
            requestedStatus === "rejected" ||
            requestedStatus === "all"
              ? requestedStatus
              : "approved";
          const result = await listTrendsFromDb(cfg.supabase, {
            status: allowedFilter,
          });
          sendJson(res, 200, result);
          return;
        }
        const result = await listTrendsFromDb(cfg.supabase, {
          status: "approved",
        });
        sendJson(res, 200, result);
        return;
      }

      if (req.method === "PATCH") {
        if (!isAdmin) {
          sendJson(res, 401, { error: "Admin authentication required." });
          return;
        }
        try {
          const body = (await readJsonBody(req)) as Record<string, unknown>;
          const id = typeof body.id === "string" ? body.id : "";
          const status = body.status as TrendStatus;
          if (status !== "approved" && status !== "pending" && status !== "rejected") {
            sendJson(res, 400, { ok: false, error: "Invalid status value." });
            return;
          }
          const result = await updateTrendStatusInDb(cfg.supabase, id, status);
          sendJson(res, result.ok ? 200 : 400, result);
        } catch (err) {
          sendJson(res, 400, {
            ok: false,
            error: err instanceof Error ? err.message : "Invalid request",
          });
        }
        return;
      }

      if (req.method === "DELETE") {
        if (!isAdmin) {
          sendJson(res, 401, { error: "Admin authentication required." });
          return;
        }
        const url = new URL(req.url || "/", "http://localhost");
        const id = url.searchParams.get("id") || "";
        const result = await deleteCustomTrendFromDb(cfg.supabase, id);
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }
      return next();
    });

    middlewares.use("/api/research-trend", async (req, res, next) => {
      if (req.method !== "POST") return next();
      const cfg = getConfig();
      const limit = await checkResearchRateLimit({
        supabase: cfg.supabase,
        ip: getClientIp(req),
        perMinute: 5,
        perDay: 30,
        globalDailyCap: cfg.dailyAiCap,
      });

      if (!limit.allowed) {
        res.setHeader("Retry-After", String(limit.retryAfterSeconds));
        sendJson(res, 429, {
          replyText: "",
          code: limit.reason || "rate_limited",
          error:
            limit.errorMessage ||
            `Rate limit exceeded. Try again in ${limit.retryAfterSeconds}s.`,
        });
        return;
      }

      try {
        const body = (await readJsonBody(req)) as Record<string, unknown>;
        const existing = await listTrendsFromDb(cfg.supabase, {
          status: "approved",
        });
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
                apiKey: cfg.geminiApiKey,
                model: cfg.geminiModel,
                existingTrends: existing.trends,
              }
            )
          : await handleResearchTrendRequest(body, {
              apiKey: cfg.geminiApiKey,
              model: cfg.geminiModel,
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
              const saved = await saveAiTrendToDb(cfg.supabase, rawTrend);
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

        sendJson(res, result.status, result.body);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Unexpected server error";
        sendJson(res, 400, { replyText: "", error: message });
      }
    });

    middlewares.use("/api/story", async (req, res, next) => {
      if (req.method !== "POST") return next();
      const cfg = getConfig();
      try {
        const body = (await readJsonBody(req)) as Record<string, unknown>;
        const storyId = typeof body.storyId === "string" ? body.storyId.trim() : "";
        const timeWindow =
          typeof body.timeWindow === "string" ? body.timeWindow.trim() : "full";
        const forceRefresh = Boolean(body.forceRefresh);
        const facts = body.facts as ComputedStoryFacts | undefined;

        if (!facts || !Array.isArray(facts.trends) || facts.trends.length === 0) {
          sendJson(res, 400, { error: "Missing computed story facts." });
          return;
        }

        if (storyId && !forceRefresh) {
          const cached = await getCachedStoryFromDb(cfg.supabase, storyId);
          if (cached) {
            sendJson(res, 200, {
              story: { ...cached.story_json, source: cached.source },
              cached: true,
            });
            return;
          }
        }

        const limit = await checkResearchRateLimit({
          supabase: cfg.supabase,
          ip: getClientIp(req),
          perMinute: 8,
          perDay: 40,
          globalDailyCap: cfg.dailyAiCap,
        });

        if (!limit.allowed) {
          sendJson(res, 200, {
            story: buildDeterministicFallbackStory(facts),
            cached: false,
            rateLimited: true,
          });
          return;
        }

        const env = loadEnv(mode, process.cwd(), "");
        const generated = await generateAiStoryCopy({
          facts,
          apiKey: cfg.geminiApiKey,
          model:
            env.GEMINI_STORY_MODEL ||
            process.env.GEMINI_STORY_MODEL ||
            "gemini-2.5-flash-lite",
        });

        if (storyId && generated.source === "ai") {
          await saveStoryToDb(cfg.supabase, {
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

        sendJson(res, 200, { story: generated, cached: false });
      } catch (err) {
        sendJson(res, 400, {
          error: err instanceof Error ? err.message : "Story generation failed",
        });
      }
    });

    middlewares.use("/api/combo", async (req, res, next) => {
      if (req.method !== "POST") return next();
      const cfg = getConfig();
      try {
        const body = (await readJsonBody(req)) as Record<string, unknown>;
        const trendIds = Array.isArray(body.trendIds)
          ? body.trendIds
              .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
              .slice(0, 8)
          : [];
        const timeWindow =
          typeof body.timeWindow === "string" ? body.timeWindow.trim() : "full";
        const yMode = typeof body.yMode === "string" ? body.yMode.trim() : "multi";
        const storyId =
          typeof body.storyId === "string" && body.storyId.trim()
            ? body.storyId.trim().slice(0, 48)
            : null;
        if (trendIds.length === 0 || !isValidComboEvent(body.event)) {
          sendJson(res, 400, { ok: false, error: "Invalid combination event." });
          return;
        }
        const result = await recordComboEvent(cfg.supabase, {
          trendIds,
          timeWindow,
          yMode,
          event: body.event,
          storyId,
          ip: getClientIp(req),
        });
        if (result.persisted && result.comboKey) {
          const env = loadEnv(mode, process.cwd(), "");
          void maybeGenerateAutoStoryForCombo({
            supabase: cfg.supabase,
            geminiApiKey: cfg.geminiApiKey,
            geminiModel:
              env.GEMINI_STORY_MODEL ||
              process.env.GEMINI_STORY_MODEL ||
              "gemini-2.5-flash-lite",
            comboKey: result.comboKey,
          });
        }
        sendJson(res, result.ok ? 200 : 429, result);
      } catch (err) {
        sendJson(res, 400, {
          ok: false,
          error: err instanceof Error ? err.message : "Invalid request",
        });
      }
    });

    middlewares.use("/api/stories", async (req, res, next) => {
      const cfg = getConfig();
      const isAdmin = verifyAdminToken(req.headers.authorization, cfg.adminToken);

      if (req.method === "GET") {
        const url = new URL(req.url || "/", "http://localhost");
        const wantAdmin = url.searchParams.get("admin") === "1";
        const rawSort = (url.searchParams.get("sort") || "trending").toLowerCase();
        const comboSort: "trending" | "top" | "new" =
          rawSort === "top" || rawSort === "new" ? rawSort : "trending";
        if (wantAdmin && !isAdmin) {
          sendJson(res, 401, { error: "Admin authentication required." });
          return;
        }
        const [stories, combos] = await Promise.all([
          listStoriesFromDb(cfg.supabase, { includeAll: wantAdmin }),
          listRankedCombos(cfg.supabase, comboSort, 24),
        ]);
        sendJson(res, 200, { stories, combos, sort: comboSort });
        return;
      }

      if (req.method === "PATCH") {
        if (!isAdmin) {
          sendJson(res, 401, { error: "Admin authentication required." });
          return;
        }
        try {
          const body = (await readJsonBody(req)) as Record<string, unknown>;
          const id = typeof body.id === "string" ? body.id : "";
          const status = body.status as StoredStoryStatus;
          if (
            status !== "approved" &&
            status !== "featured" &&
            status !== "rejected" &&
            status !== "auto"
          ) {
            sendJson(res, 400, { ok: false, error: "Invalid story status." });
            return;
          }
          const result = await updateStoryStatusInDb(cfg.supabase, id, status);
          sendJson(res, result.ok ? 200 : 400, result);
        } catch (err) {
          sendJson(res, 400, {
            ok: false,
            error: err instanceof Error ? err.message : "Invalid request",
          });
        }
        return;
      }

      return next();
    });

    middlewares.use("/api/card-event", async (req, res, next) => {
      if (req.method !== "POST") return next();
      const cfg = getConfig();
      try {
        const body = (await readJsonBody(req)) as Record<string, unknown>;
        const cardKey = typeof body.cardKey === "string" ? body.cardKey.trim() : "";
        const trendIds = Array.isArray(body.trendIds)
          ? body.trendIds
              .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
              .slice(0, 6)
          : [];
        const dwellSeconds =
          typeof body.dwellSeconds === "number" && Number.isFinite(body.dwellSeconds)
            ? body.dwellSeconds
            : 0;
        if (!cardKey || !isValidCardMetricEvent(body.event)) {
          sendJson(res, 400, { ok: false, error: "Invalid card metric payload." });
          return;
        }
        const result = await recordCardMetric({
          supabase: cfg.supabase,
          ip: getClientIp(req),
          cardKey,
          trendIds,
          event: body.event,
          dwellSeconds,
        });
        sendJson(res, result.rateLimited ? 429 : result.ok ? 200 : 400, result);
      } catch (err) {
        sendJson(res, 400, {
          ok: false,
          error: err instanceof Error ? err.message : "Invalid request",
        });
      }
    });

    middlewares.use("/api/rankings", async (req, res, next) => {
      const cfg = getConfig();
      const isAdmin = verifyAdminToken(req.headers.authorization, cfg.adminToken);

      if (req.method === "GET") {
        const url = new URL(req.url || "/api/rankings", "http://localhost");
        const rawType = (url.searchParams.get("type") || "card").toLowerCase();
        const type: "card" | "dataset" = rawType === "dataset" ? "dataset" : "card";
        const includeHidden = url.searchParams.get("includeHidden") === "1" && isAdmin;

        const [dailyRows, overrides] = await Promise.all([
          fetchDailyMetricRows(cfg.supabase, type),
          fetchEditorialOverrides(cfg.supabase, type),
        ]);

        const entities: EditorialControl[] = [];
        const seen = new Set<string>();

        if (type === "card") {
          for (const preset of ALL_STORY_PRESETS) {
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
          const dbStories = await listStoriesFromDb(cfg.supabase, {
            includeAll: includeHidden,
          });
          let nextRank = ALL_STORY_PRESETS.length + 1;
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
          const { trends } = await listTrendsFromDb(cfg.supabase, {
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
          includeHidden,
        });

        sendJson(res, 200, {
          type,
          rankings: isAdmin ? rankings : rankings.map(toPublicRankingSummary),
          generatedAt: new Date().toISOString(),
        });
        return;
      }

      if (req.method === "PATCH") {
        if (!isAdmin) {
          sendJson(res, 401, { ok: false, error: "Admin authentication required." });
          return;
        }
        try {
          const body = (await readJsonBody(req)) as Record<string, unknown>;
          const type: "card" | "dataset" =
            body.type === "dataset" ? "dataset" : "card";
          const entityId =
            typeof body.entityId === "string" ? body.entityId.trim() : "";
          if (!entityId) {
            sendJson(res, 400, { ok: false, error: "Missing entityId." });
            return;
          }
          const editorialRank =
            typeof body.editorialRank === "number" && Number.isFinite(body.editorialRank)
              ? Math.max(1, Math.min(9999, Math.round(body.editorialRank)))
              : 100;
          const result = await saveEditorialControl(cfg.supabase, type, {
            entityId,
            editorialRank,
            pinned: Boolean(body.pinned),
            hidden: Boolean(body.hidden),
          });
          sendJson(res, result.ok ? 200 : 400, result);
        } catch (err) {
          sendJson(res, 400, {
            ok: false,
            error: err instanceof Error ? err.message : "Invalid request",
          });
        }
        return;
      }

      return next();
    });

    middlewares.use("/api/takes", async (req, res, next) => {
      const cfg = getConfig();
      const isAdmin = verifyAdminToken(req.headers.authorization, cfg.adminToken);

      if (req.method === "GET") {
        const url = new URL(req.url || "/api/takes", "http://localhost");
        const cardKey = (url.searchParams.get("cardKey") || "").trim();
        const wantAdmin = url.searchParams.get("admin") === "1" && isAdmin;
        const [takes, reactions, improvements] = await Promise.all([
          listTakesForCard(cfg.supabase, cardKey, wantAdmin),
          cardKey ? getCardReactions(cfg.supabase, cardKey) : Promise.resolve(null),
          wantAdmin
            ? listImprovementSuggestions(cfg.supabase)
            : Promise.resolve(undefined),
        ]);
        sendJson(res, 200, { takes, reactions, improvements });
        return;
      }

      if (req.method === "POST") {
        try {
          const body = (await readJsonBody(req)) as Record<string, unknown>;
          const action = typeof body.action === "string" ? body.action : "create";
          const cardKey = typeof body.cardKey === "string" ? body.cardKey.trim() : "";

          if (action === "coach") {
            const coach = await generateAiTakeCoachResponse({
              cardKey,
              cardTitle: String(body.cardTitle ?? "this curve"),
              factLine: String(body.factLine ?? ""),
              computedRatios: Array.isArray(body.computedRatios)
                ? body.computedRatios.filter((n): n is number => typeof n === "number")
                : [],
              draftText:
                typeof body.draftText === "string" ? body.draftText : undefined,
              geminiApiKey: cfg.geminiApiKey,
            });
            sendJson(res, 200, coach);
            return;
          }
          const ip = getClientIp(req);
          const rawDev = req.headers["x-device-id"];
          const deviceId =
            typeof rawDev === "string" && rawDev.trim()
              ? rawDev.trim().slice(0, 64)
              : typeof body.deviceId === "string" && body.deviceId.trim()
                ? body.deviceId.trim().slice(0, 64)
                : undefined;
          const actorKey = buildActorKey(ip, deviceId);

          if (action === "react") {
            const reaction: ReactionKind = body.reaction === "worry" ? "worry" : "hope";
            const summary = await recordCardReaction(
              cfg.supabase,
              cardKey,
              reaction,
              actorKey
            );
            sendJson(res, summary.rateLimited ? 429 : 200, {
              ok: !summary.rateLimited,
              reactions: summary,
            });
            return;
          }
          if (action === "like") {
            const r = await likeCommunityTake(
              cfg.supabase,
              String(body.takeId ?? ""),
              actorKey
            );
            sendJson(res, r.rateLimited ? 429 : r.ok ? 200 : 404, r);
            return;
          }
          if (action === "report") {
            const r = await reportCommunityTake(
              cfg.supabase,
              String(body.takeId ?? ""),
              typeof body.reason === "string" ? body.reason : undefined,
              actorKey
            );
            sendJson(res, r.rateLimited ? 429 : r.ok ? 200 : 404, r);
            return;
          }
          if (action === "improve") {
            const r = await createImprovementSuggestion({
              supabase: cfg.supabase,
              cardKey,
              kind: (body.kind as ImprovementKind) || "hook",
              suggestion: String(body.suggestion ?? ""),
              sourceUrl:
                typeof body.sourceUrl === "string" ? body.sourceUrl : undefined,
              contributorName: String(body.contributorName ?? "Reader"),
              actorKey,
            });
            sendJson(res, r.rateLimited ? 429 : r.ok ? 200 : 400, r);
            return;
          }
          const r = await createCommunityTake({
            supabase: cfg.supabase,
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
            geminiApiKey: cfg.geminiApiKey,
          });
          sendJson(res, r.rateLimited ? 429 : r.ok ? 200 : 400, r);
        } catch (err) {
          sendJson(res, 400, {
            ok: false,
            error: err instanceof Error ? err.message : "Invalid request",
          });
        }
        return;
      }

      if (req.method === "PATCH") {
        if (!isAdmin) {
          sendJson(res, 401, { ok: false, error: "Admin authentication required." });
          return;
        }
        const body = (await readJsonBody(req)) as Record<string, unknown>;
        if (typeof body.improvementId === "string" && body.improvementId.trim()) {
          const impStatus =
            body.status === "approved" || body.status === "rejected"
              ? body.status
              : null;
          if (!impStatus) {
            sendJson(res, 400, { ok: false, error: "Invalid improvement status." });
            return;
          }
          const r = await moderateImprovementSuggestion(
            cfg.supabase,
            body.improvementId.trim(),
            impStatus
          );
          sendJson(res, r.ok ? 200 : 404, r);
          return;
        }
        const r = await moderateCommunityTake(
          cfg.supabase,
          String(body.takeId ?? ""),
          typeof body.status === "string" ? (body.status as TakeStatus) : undefined,
          typeof body.featuredInCarousel === "boolean"
            ? body.featuredInCarousel
            : undefined
        );
        sendJson(res, r.ok ? 200 : 404, r);
        return;
      }

      return next();
    });
  };

  return {
    name: "logscale-api",
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), logscaleApiPlugin(mode)],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/react") || id.includes("node_modules/react-dom")) {
            return "react-vendor";
          }
          if (id.includes("storyCardRenderer") || id.includes("videoExporter")) {
            return "card-export";
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    host: "127.0.0.1",
  },
}));
