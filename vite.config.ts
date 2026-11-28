import { defineConfig, loadEnv, type Plugin, type Connect } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import type { IncomingMessage, ServerResponse } from "node:http";
import { handleResearchTrendRequest } from "./server/geminiResearcher";
import { defaultResearchLimiter } from "./server/rateLimiter";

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

function geminiApiPlugin(mode: string): Plugin {
  const attachMiddleware = (middlewares: Connect.Server) => {
    const getConfig = () => {
      const env = loadEnv(mode, process.cwd(), "");
      return {
        apiKey: env.GEMINI_API_KEY || process.env.GEMINI_API_KEY || "",
        model:
          env.GEMINI_MODEL || process.env.GEMINI_MODEL || "gemini-3-flash-preview",
      };
    };

    middlewares.use("/api/health", (req, res, next) => {
      if (req.method !== "GET") return next();
      const { apiKey, model } = getConfig();
      sendJson(res, 200, {
        ok: true,
        geminiConfigured: Boolean(apiKey.trim()),
        model,
      });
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
        const { apiKey, model } = getConfig();
        const result = await handleResearchTrendRequest(body, { apiKey, model });
        sendJson(res, result.status, result.body);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Unexpected server error";
        sendJson(res, 400, { replyText: "", error: message });
      }
    });
  };

  return {
    name: "logscale-gemini-api",
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), geminiApiPlugin(mode)],
  server: {
    port: 5173,
    host: "127.0.0.1",
  },
}));
