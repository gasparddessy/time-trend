import type { IncomingMessage, ServerResponse } from "node:http";
import { recordComboEvent } from "../server/comboStats.js";
import { recordCardMetric } from "../server/rankingEngine.js";
import { isNoIndexStorySlug, NOINDEX_ROBOTS_DIRECTIVE } from "../server/seoPolicy.js";
import { injectStoryMetaIntoHtml } from "../server/storyPageHtml.js";
import { incrementStoryShareCount } from "../server/supabaseStories.js";
import { getTakeById } from "../server/takesEngine.js";
import { buildShareOgMetadata, PRESET_OG_SPECS } from "../server/takeOgCard.js";

const PUBLIC_ORIGIN = "https://www.hucurve.com";
const INDEX_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

let cachedIndexHtml: { html: string; expiresAt: number } | null = null;

async function fetchIndexHtml(req: IncomingMessage): Promise<string> {
  const now = Date.now();
  if (cachedIndexHtml && cachedIndexHtml.expiresAt > now) {
    return cachedIndexHtml.html;
  }

  const host =
    typeof req.headers["x-forwarded-host"] === "string"
      ? req.headers["x-forwarded-host"].split(",")[0].trim()
      : typeof req.headers.host === "string"
        ? req.headers.host.trim()
        : "";
  const proto =
    typeof req.headers["x-forwarded-proto"] === "string"
      ? req.headers["x-forwarded-proto"].split(",")[0].trim()
      : "https";

  const urlsToTry = [
    ...(host && !/^localhost(?::|$)/i.test(host) ? [`${proto}://${host}/index.html`] : []),
    `${PUBLIC_ORIGIN}/index.html`,
  ];

  for (const target of urlsToTry) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const resp = await fetch(target, { signal: controller.signal });
      clearTimeout(timer);
      if (resp.ok) {
        const text = await resp.text();
        if (text.includes("<div id=\"root\"") || text.includes("</html>")) {
          cachedIndexHtml = { html: text, expiresAt: now + INDEX_CACHE_TTL_MS };
          return text;
        }
      }
    } catch {
      // Try next candidate
    }
  }

  // Minimal fallback shell if fetch is unavailable (e.g., offline unit tests)
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Humanity Curve</title>
    <meta name="description" content="2 million years of human progress on one fair log scale." />
    <link rel="canonical" href="${PUBLIC_ORIGIN}/" />
    <meta property="og:site_name" content="Humanity Curve" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${PUBLIC_ORIGIN}/" />
    <meta property="og:title" content="Humanity Curve" />
    <meta property="og:description" content="2 million years of human progress on one fair log scale." />
    <meta property="og:image" content="${PUBLIC_ORIGIN}/og-default.png" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="Humanity Curve" />
    <meta name="twitter:description" content="2 million years of human progress on one fair log scale." />
    <meta name="twitter:image" content="${PUBLIC_ORIGIN}/og-default.png" />
  </head>
  <body><div id="root"></div></body>
</html>`;
}

async function resolveUploadedCardPng(hash: string): Promise<string | null> {
  const supabaseUrl = (
    process.env.SUPABASE_PROJECT_URL ||
    process.env.SUPABASE_URL ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");

  if (!supabaseUrl || !/^[a-z0-9_-]{4,48}$/i.test(hash)) {
    return null;
  }

  const candidate = `${supabaseUrl}/storage/v1/object/public/share-cards/${encodeURIComponent(hash)}.png`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    const res = await fetch(candidate, {
      method: "HEAD",
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.ok) return candidate;
  } catch {
    // Fall back cleanly
  }
  return null;
}

/**
 * WP14.1: Serves the real SPA directly at `/s/<slug>` (and `/s/<slug>?take=<id>`) with HTTP 200
 * and zero redirect, injecting story/take-specific `<title>`, canonical, OpenGraph, and Twitter tags.
 * Unknown slugs without custom trend params redirect 302 to `/`.
 */
export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
) {
  const url = new URL(req.url || "/s", PUBLIC_ORIGIN);
  const slug = (url.searchParams.get("slug") || "").trim().toLowerCase();
  const takeId = (url.searchParams.get("take") || "").trim();
  const customTrendsParam = (url.searchParams.get("t") || "").trim();
  const preset = PRESET_OG_SPECS[slug] ?? null;

  const supabaseCfg = {
    url: process.env.SUPABASE_PROJECT_URL || process.env.SUPABASE_URL || "",
    apiKey:
      process.env.SUPABASE_PROJECT_API_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      "",
  };

  const take = takeId ? await getTakeById(supabaseCfg, takeId, false) : null;
  const resolvedPreset = preset ?? (take?.cardKey ? PRESET_OG_SPECS[take.cardKey] ?? null : null);

  let customOgImage: string | undefined;
  if (!take && !resolvedPreset && slug && !customTrendsParam) {
    const uploaded = await resolveUploadedCardPng(slug);
    if (!uploaded) {
      // Unknown slug with no custom params, take, or uploaded card -> 302 to `/`
      res.statusCode = 302;
      res.setHeader("Location", "/");
      res.end();
      return;
    }
    customOgImage = uploaded;
  }

  let takeImageUrl: string | null = null;
  if (take) {
    takeImageUrl = await resolveUploadedCardPng(take.id);
  } else if (!resolvedPreset && slug && !customOgImage) {
    customOgImage =
      (await resolveUploadedCardPng(slug)) ?? `${PUBLIC_ORIGIN}/og-default.png`;
  }

  const resolvedSlug = slug || resolvedPreset?.slug || "weapons";
  const isNoIndex =
    isNoIndexStorySlug(slug) || isNoIndexStorySlug(resolvedPreset?.slug);

  const meta = buildShareOgMetadata({
    slug: resolvedSlug,
    preset: resolvedPreset,
    take,
    takeImageUrl,
    customHook: url.searchParams.get("h")?.trim().slice(0, 110),
    customHeadline: url.searchParams.get("hl")?.trim().slice(0, 140),
    customOgImage,
  });

  const baseHtml = await fetchIndexHtml(req);
  const html = injectStoryMetaIntoHtml(baseHtml, meta, {
    robotsDirective: isNoIndex ? NOINDEX_ROBOTS_DIRECTIVE : undefined,
  });

  if (slug) {
    const fwd = req.headers["x-forwarded-for"];
    const ip =
      typeof fwd === "string" && fwd.trim()
        ? fwd.split(",")[0].trim()
        : req.socket?.remoteAddress || "unknown";

    void incrementStoryShareCount(supabaseCfg, slug);
    const linkTrendIds = resolvedPreset
      ? resolvedPreset.trendIds
      : customTrendsParam
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
    if (linkTrendIds.length > 0) {
      void recordComboEvent(supabaseCfg, {
        trendIds: linkTrendIds,
        timeWindow: resolvedPreset?.timeWindow || url.searchParams.get("w") || "full",
        yMode: resolvedPreset?.yMode || url.searchParams.get("m") || "multi",
        event: "link_open",
        storyId: slug,
        ip,
      });
      void recordCardMetric({
        supabase: supabaseCfg,
        ip,
        cardKey: slug,
        trendIds: linkTrendIds,
        event: "link_open",
      });
    }
  }

  res.statusCode = 200;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
  if (isNoIndex) {
    res.setHeader("X-Robots-Tag", NOINDEX_ROBOTS_DIRECTIVE);
  }
  res.end(req.method === "HEAD" ? undefined : html);
}
