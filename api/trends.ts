import type { IncomingMessage, ServerResponse } from "node:http";
import {
  deleteCustomTrendFromDb,
  listTrendsFromDb,
} from "../server/supabaseTrends.js";

/**
 * Production serverless route for shared Supabase trend library.
 * GET /api/trends -> list all built-in + AI-researched trends
 * DELETE /api/trends?id=<id> -> delete a custom AI-researched trend
 */
export default async function handler(
  req: IncomingMessage,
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

  if (req.method === "GET") {
    const result = await listTrendsFromDb(config);
    res.statusCode = 200;
    res.end(JSON.stringify(result));
    return;
  }

  if (req.method === "DELETE") {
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
