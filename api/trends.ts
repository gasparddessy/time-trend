import type { IncomingMessage, ServerResponse } from "node:http";
import { verifyAdminToken } from "../server/adminAuth.js";
import {
  deleteCustomTrendFromDb,
  listTrendsFromDb,
  updateTrendStatusInDb,
} from "../server/supabaseTrends.js";
import type { TrendStatus } from "../src/types/trend";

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
      if (raw.length > 64_000) {
        reject(new Error("Payload too large"));
      }
    });
    req.on("end", () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw) as Record<string, unknown>);
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

/**
 * Production serverless route for shared Supabase trend library.
 * GET    /api/trends                     -> list approved built-in + AI datasets
 * GET    /api/trends?status=pending|all  -> admin-only moderation queue
 * PATCH  /api/trends                     -> admin-only status update { id, status }
 * DELETE /api/trends?id=<id>             -> admin-only delete custom dataset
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
  const adminToken = process.env.ADMIN_TOKEN;
  const isAdmin = verifyAdminToken(req.headers.authorization, adminToken);

  if (req.method === "GET") {
    const url = new URL(req.url || "/", "http://localhost");
    const requestedStatus = url.searchParams.get("status");

    if (requestedStatus && requestedStatus !== "approved") {
      if (!isAdmin) {
        res.statusCode = 401;
        res.end(JSON.stringify({ error: "Admin authentication required." }));
        return;
      }
      const allowedFilter =
        requestedStatus === "pending" ||
        requestedStatus === "rejected" ||
        requestedStatus === "all"
          ? requestedStatus
          : "approved";
      const result = await listTrendsFromDb(config, { status: allowedFilter });
      res.statusCode = 200;
      res.end(JSON.stringify(result));
      return;
    }

    const result = await listTrendsFromDb(config, { status: "approved" });
    res.statusCode = 200;
    res.end(JSON.stringify(result));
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
      const status = body.status as TrendStatus;
      if (status !== "approved" && status !== "pending" && status !== "rejected") {
        res.statusCode = 400;
        res.end(JSON.stringify({ ok: false, error: "Invalid status value." }));
        return;
      }
      const result = await updateTrendStatusInDb(config, id, status);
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

  if (req.method === "DELETE") {
    if (!isAdmin) {
      res.statusCode = 401;
      res.end(JSON.stringify({ error: "Admin authentication required." }));
      return;
    }
    const url = new URL(req.url || "/", "http://localhost");
    const id = url.searchParams.get("id") || "";
    const result = await deleteCustomTrendFromDb(config, id);
    res.statusCode = result.ok ? 200 : 400;
    res.end(JSON.stringify(result));
    return;
  }

  res.statusCode = 405;
  res.end(JSON.stringify({ error: "Method not allowed" }));
}
