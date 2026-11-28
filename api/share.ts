import type { IncomingMessage, ServerResponse } from "node:http";
import { incrementStoryShareCount } from "../server/supabaseStories.js";

const PUBLIC_ORIGIN = "https://www.hucurve.com";

const PRESET_OG_META: Record<
  string,
  { hook: string; headline: string; image: string }
> = {
  weapons: {
    hook: "Weapons got 25× stronger in 2 million years. Then 3,000× in one summer.",
    headline:
      "1945: from the biggest conventional bomb to the atomic bomb in five months.",
    image: `${PUBLIC_ORIGIN}/og/weapons.png`,
  },
  information: {
    hook: "Population grew. Knowledge exploded.",
    headline:
      "Stored information grew 21 orders of magnitude, far outpacing people.",
    image: `${PUBLIC_ORIGIN}/og/information.png`,
  },
  great_acceleration: {
    hook: "Almost everything on this chart happened in the last 0.01% of human history.",
    headline:
      "Since 1800, world GDP grew 145× while livestock reached 36 billion.",
    image: `${PUBLIC_ORIGIN}/og/great_acceleration.png`,
  },
  energy: {
    hook: "From campfires to LEDs, your hour of work buys 80 million× more light.",
    headline:
      "Artificial light became 80 million× cheaper per hour of labour since 40,000 years ago.",
    image: `${PUBLIC_ORIGIN}/og/energy.png`,
  },
};

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function resolveCustomOgImage(slug: string): Promise<string> {
  const supabaseUrl = (
    process.env.SUPABASE_PROJECT_URL ||
    process.env.SUPABASE_URL ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");

  if (!supabaseUrl || !/^[a-z0-9_-]{4,32}$/i.test(slug)) {
    return `${PUBLIC_ORIGIN}/og-default.png`;
  }

  const candidate = `${supabaseUrl}/storage/v1/object/public/share-cards/${encodeURIComponent(slug)}.png`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    const res = await fetch(candidate, {
      method: "HEAD",
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.ok) return candidate;
  } catch {
    // Fall back cleanly to default OG card
  }
  return `${PUBLIC_ORIGIN}/og-default.png`;
}

/**
 * Per-story crawler route (/s/<preset> or /s/<hash>?...)
 * Serves exact OpenGraph & Twitter Card metadata for social crawlers,
 * then redirects human browsers cleanly into the live interactive app.
 */
export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
) {
  const url = new URL(req.url || "/s", PUBLIC_ORIGIN);
  const slug = (url.searchParams.get("slug") || "").trim().toLowerCase();
  const preset = PRESET_OG_META[slug];

  // Build destination SPA URL preserving query parameters (except internal 'slug')
  const forwardParams = new URLSearchParams(url.searchParams);
  forwardParams.delete("slug");
  if (preset && !forwardParams.has("s")) {
    forwardParams.set("s", slug);
  }
  const destQuery = forwardParams.toString();
  const destinationPath = `/${destQuery ? `?${destQuery}` : ""}`;
  const canonicalShareUrl = `${PUBLIC_ORIGIN}/s/${encodeURIComponent(slug || "weapons")}`;

  let ogTitle = "Humanity Curve — 2 million years of human progress";
  let ogDesc =
    "Compare exponential human, evolutionary, and technological trends on one fair log scale.";
  let ogImage = `${PUBLIC_ORIGIN}/og-default.png`;

  if (preset) {
    ogTitle = `${preset.hook} — Humanity Curve`;
    ogDesc = `${preset.headline} 2 million years of human history on one fair log scale.`;
    ogImage = preset.image;
  } else {
    const customHook = url.searchParams.get("h")?.trim().slice(0, 110);
    const customHl = url.searchParams.get("hl")?.trim().slice(0, 140);
    if (customHook) ogTitle = `${customHook} — Humanity Curve`;
    if (customHl) ogDesc = customHl;
    if (slug) {
      ogImage = await resolveCustomOgImage(slug);
    }
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(ogTitle)}</title>
  <meta name="description" content="${escapeHtml(ogDesc)}" />
  <link rel="canonical" href="${escapeHtml(canonicalShareUrl)}" />
  <meta property="og:site_name" content="Humanity Curve" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${escapeHtml(canonicalShareUrl)}" />
  <meta property="og:title" content="${escapeHtml(ogTitle)}" />
  <meta property="og:description" content="${escapeHtml(ogDesc)}" />
  <meta property="og:image" content="${escapeHtml(ogImage)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:creator" content="@GaspardBelgium" />
  <meta name="twitter:title" content="${escapeHtml(ogTitle)}" />
  <meta name="twitter:description" content="${escapeHtml(ogDesc)}" />
  <meta name="twitter:image" content="${escapeHtml(ogImage)}" />
  <meta http-equiv="refresh" content="0;url=${escapeHtml(destinationPath)}" />
  <style>
    body { margin: 0; background: #070C18; color: #F8FAFC; font-family: Inter, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; }
    a { color: #38BDF8; }
  </style>
  <script>window.location.replace(${JSON.stringify(destinationPath)});</script>
</head>
<body>
  <p>Opening <a href="${escapeHtml(destinationPath)}">Humanity Curve</a>…</p>
</body>
</html>`;

  if (slug) {
    // Non-blocking best-effort share counter for gallery ranking
    void incrementStoryShareCount(
      {
        url: process.env.SUPABASE_PROJECT_URL || process.env.SUPABASE_URL || "",
        apiKey:
          process.env.SUPABASE_PROJECT_API_KEY ||
          process.env.SUPABASE_SERVICE_ROLE_KEY ||
          "",
      },
      slug
    );
  }

  res.statusCode = 200;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
  res.end(html);
}
