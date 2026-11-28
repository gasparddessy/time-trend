import type { IncomingMessage, ServerResponse } from "node:http";
import { isSupabaseConfigured } from "../server/supabaseTrends.js";

/**
 * Production serverless health route (Vercel / Node HTTP compatible).
 */
export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== "GET") {
    res.statusCode = 405;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY || "";
  const model = process.env.GEMINI_MODEL || "gemini-3-flash-preview";
  const supabaseConfigured = isSupabaseConfigured({
    url: process.env.SUPABASE_PROJECT_URL || process.env.SUPABASE_URL || "",
    apiKey:
      process.env.SUPABASE_PROJECT_API_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      "",
  });

  res.statusCode = 200;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(
    JSON.stringify({
      ok: true,
      geminiConfigured: Boolean(apiKey.trim()),
      supabaseConfigured,
      model,
    })
  );
}
