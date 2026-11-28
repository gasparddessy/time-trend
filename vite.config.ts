import { defineConfig, loadEnv, type Plugin, type Connect } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import type { IncomingMessage, ServerResponse } from "node:http";
import { handleResearchTrendRequest } from "./server/geminiResearcher";
import { defaultResearchLimiter } from "./server/rateLimiter";
import {
  deleteCustomTrendFromDb,
  isSupabaseConfigured,
  listTrendsFromDb,
  saveAiTrendToDb,
} from "./server/supabaseTrends";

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

function logscaleApiPlugin(mode: string): Plugin {
  const attachMiddleware = (middlewares: Connect.Server) => {
    const getConfig = () => {
      const env = loadEnv(mode, process.cwd(), "");
      return {
        geminiApiKey: env.GEMINI_API_KEY || process.env.GEMINI_API_KEY || "",
        geminiModel:
          env.GEMINI_MODEL || process.env.GEMINI_MODEL || "gemini-3-flash-preview",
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
      if (req.method === "GET") {
        const result = await listTrendsFromDb(cfg.supabase);
        sendJson(res, 200, result);
        return;
      }
      if (req.method === "DELETE") {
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
      const limit = defaultResearchLimiter.check(getClientIp(req));
      if (!limit.allowed) {
        res.setHeader("Retry-After", String(limit.retryAfterSeconds));
        sendJson(res, 429, {
          replyText: "",
          error: `Rate limit exceeded. Try again in ${limit.retryAfterSeconds}s.`,
        });
        return;
      }

      try {
        const body = await readJsonBody(req);
        const cfg = getConfig();
        const existing = await listTrendsFromDb(cfg.supabase);
        const result = await handleResearchTrendRequest(body, {
          apiKey: cfg.geminiApiKey,
          model: cfg.geminiModel,
          existingTrends: existing.trends,
        });

        if (result.status === 200 && result.body.addedTrend) {
          const saved = await saveAiTrendToDb(
            cfg.supabase,
            result.body.addedTrend
          );
          if (saved.duplicateOf) {
            result.body.addedTrend = undefined;
            result.body.existingTrend = saved.duplicateOf;
            result.body.isDuplicate = true;
            result.body.persistedToDb = false;
            result.body.replyText = `A similar dataset (**${saved.duplicateOf.name}**, in \`${saved.duplicateOf.unit}\`) already exists in your library, so I activated it on your chart instead of saving a duplicate.`;
          } else {
            result.body.savedTrend = saved.trend;
            result.body.persistedToDb = saved.persisted;
            if (saved.warning) result.body.dbWarning = saved.warning;
          }
        }

        sendJson(res, result.status, result.body);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Unexpected server error";
        sendJson(res, 400, { replyText: "", error: message });
      }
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
  server: {
    port: 5173,
    host: "127.0.0.1",
  },
}));
