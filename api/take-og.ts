import type { IncomingMessage, ServerResponse } from "node:http";
import { getTakeById } from "../server/takesEngine.js";
import { renderTakeOgPngBuffer } from "../server/takeOgCard.js";

const PUBLIC_ORIGIN = "https://www.hucurve.com";

/**
 * Dynamic 1200×630 PNG OG preview generator for shared takes (`/api/take-og?slug=<slug>&take=<id>`)
 * and preset stories. Renders both the take's quote + attribution and the real log-scale curve.
 */
export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
) {
  try {
    const url = new URL(req.url || "/api/take-og", PUBLIC_ORIGIN);
    const slug = (url.searchParams.get("slug") || "weapons").trim().toLowerCase();
    const takeId = (url.searchParams.get("take") || "").trim();

    const supabaseCfg = {
      url: process.env.SUPABASE_PROJECT_URL || process.env.SUPABASE_URL || "",
      apiKey:
        process.env.SUPABASE_PROJECT_API_KEY ||
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        "",
    };

    const take = takeId ? await getTakeById(supabaseCfg, takeId, false) : null;
    const effectiveSlug = take?.cardKey || slug || "weapons";

    const buf = renderTakeOgPngBuffer({
      slug: effectiveSlug,
      take,
    });

    res.statusCode = 200;
    res.setHeader("Content-Type", "image/png");
    res.setHeader(
      "Cache-Control",
      "public, s-maxage=3600, stale-while-revalidate=86400"
    );
    res.end(buf);
  } catch (err) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : "Could not render OG image",
      })
    );
  }
}
