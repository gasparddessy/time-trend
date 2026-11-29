import type { IncomingMessage, ServerResponse } from "node:http";
import { recordComboEvent } from "../server/comboStats.js";
import { recordCardMetric } from "../server/rankingEngine.js";
import { incrementStoryShareCount } from "../server/supabaseStories.js";
import { getTakeById } from "../server/takesEngine.js";
import { buildShareOgMetadata, PRESET_OG_SPECS } from "../server/takeOgCard.js";

const PUBLIC_ORIGIN = "https://www.hucurve.com";

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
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
 * Per-story & per-take crawler route (`/s/<preset>`, `/s/<preset>?take=<id>`, or `/s/<hash>?...`).
 * Serves exact OpenGraph & Twitter Card metadata for WhatsApp, LinkedIn, and X crawlers,
 * then redirects human browsers cleanly into the live interactive app.
 */
export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
) {
  const url = new URL(req.url || "/s", PUBLIC_ORIGIN);
  const slug = (url.searchParams.get("slug") || "").trim().toLowerCase();
  const takeId = (url.searchParams.get("take") || "").trim();
  const preset = PRESET_OG_SPECS[slug] ?? null;

  const supabaseCfg = {
    url: process.env.SUPABASE_PROJECT_URL || process.env.SUPABASE_URL || "",
    apiKey:
      process.env.SUPABASE_PROJECT_API_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      "",
  };

  // Build destination SPA URL preserving query parameters (including ?take=<id>, excluding internal 'slug')
  const forwardParams = new URLSearchParams(url.searchParams);
  forwardParams.delete("slug");
  if (preset && !forwardParams.has("s")) {
    forwardParams.set("s", slug);
  }
  const destQuery = forwardParams.toString();
  const destinationPath = `/${destQuery ? `?${destQuery}` : ""}`;

  // P0: Resolve published take if `?take=<id>` is present so WhatsApp/LinkedIn/X show the take's quote + curve
  const take = takeId ? await getTakeById(supabaseCfg, takeId, false) : null;
  const resolvedPreset = preset ?? (take?.cardKey ? PRESET_OG_SPECS[take.cardKey] ?? null : null);

  let takeImageUrl: string | null = null;
  if (take) {
    takeImageUrl = await resolveUploadedCardPng(take.id);
  }

  let customOgImage: string | undefined;
  if (!take && !resolvedPreset && slug) {
    customOgImage = (await resolveUploadedCardPng(slug)) ?? `${PUBLIC_ORIGIN}/og-default.png`;
  }

  const meta = buildShareOgMetadata({
    slug: slug || resolvedPreset?.slug || "weapons",
    preset: resolvedPreset,
    take,
    takeImageUrl,
    customHook: url.searchParams.get("h")?.trim().slice(0, 110),
    customHeadline: url.searchParams.get("hl")?.trim().slice(0, 140),
    customOgImage,
  });

  const twitterCreatorTag = meta.includeOwnerTwitterCreator
    ? `\n  <meta name="twitter:creator" content="@GaspardBelgium" />`
    : "";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(meta.ogTitle)}</title>
  <meta name="description" content="${escapeHtml(meta.ogDesc)}" />
  <link rel="canonical" href="${escapeHtml(meta.canonicalUrl)}" />
  <meta property="og:site_name" content="Humanity Curve" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${escapeHtml(meta.canonicalUrl)}" />
  <meta property="og:title" content="${escapeHtml(meta.ogTitle)}" />
  <meta property="og:description" content="${escapeHtml(meta.ogDesc)}" />
  <meta property="og:image" content="${escapeHtml(meta.ogImage)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />${twitterCreatorTag}
  <meta name="twitter:title" content="${escapeHtml(meta.ogTitle)}" />
  <meta name="twitter:description" content="${escapeHtml(meta.ogDesc)}" />
  <meta name="twitter:image" content="${escapeHtml(meta.ogImage)}" />
  <meta http-equiv="refresh" content="0;url=${escapeHtml(destinationPath)}" />
  <style>
    body { margin: 0; background: #FFFFFF; color: #14161A; font-family: Inter, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; }
    a { color: #C2410C; font-weight: 600; }
  </style>
  <script>window.location.replace(${JSON.stringify(destinationPath)});</script>
</head>
<body>
  <p>Opening <a href="${escapeHtml(destinationPath)}">Humanity Curve</a>…</p>
</body>
</html>`;

  if (slug) {
    const fwd = req.headers["x-forwarded-for"];
    const ip =
      typeof fwd === "string" && fwd.trim()
        ? fwd.split(",")[0].trim()
        : req.socket?.remoteAddress || "unknown";

    // Non-blocking best-effort share & link_open counters
    void incrementStoryShareCount(supabaseCfg, slug);
    const linkTrendIds = resolvedPreset
      ? resolvedPreset.trendIds
      : (url.searchParams.get("t") || "")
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
  res.end(html);
}
