import type { IncomingMessage, ServerResponse } from "node:http";
import { recordComboEvent } from "../server/comboStats.js";
import { recordCardMetric } from "../server/rankingEngine.js";
import { incrementStoryShareCount } from "../server/supabaseStories.js";

const PUBLIC_ORIGIN = "https://www.hucurve.com";

const PRESET_OG_META: Record<
  string,
  {
    hook: string;
    headline: string;
    image: string;
    trendIds: string[];
    timeWindow: string;
    yMode: string;
  }
> = {
  speed: {
    hook: "For almost all of history we moved at walking pace. Today, 8,000× faster.",
    headline: "From 5 km/h walking to Apollo 10's 39,897 km/h return speed.",
    image: `${PUBLIC_ORIGIN}/og/speed.png`,
    trendIds: ["travel_speed"],
    timeWindow: "full",
    yMode: "multi",
  },
  livestock_people: {
    hook: "There are now 4 farm animals for every human on Earth.",
    headline: "36 billion domesticated farm animals vs. 8.2 billion people today.",
    image: `${PUBLIC_ORIGIN}/og/livestock_people.png`,
    trendIds: ["livestock_population", "global_population"],
    timeWindow: "holocene",
    yMode: "multi",
  },
  weapons: {
    hook: "Weapons got 25× stronger in 2 million years. Then 3,000× in one summer.",
    headline:
      "1945: from the biggest conventional bomb to the atomic bomb in five months.",
    image: `${PUBLIC_ORIGIN}/og/weapons.png`,
    trendIds: ["weapon_power", "global_population"],
    timeWindow: "full",
    yMode: "multi",
  },
  reach: {
    hook: "From a 2-metre throw to 25 billion km away.",
    headline: "From surface vantage points to Voyager 1 in interstellar space.",
    image: `${PUBLIC_ORIGIN}/og/reach.png`,
    trendIds: ["farthest_reach"],
    timeWindow: "full",
    yMode: "multi",
  },
  energy: {
    hook: "Your hour of work buys 80 million× more light.",
    headline:
      "Artificial light became 80 million× cheaper per hour of labour since 40,000 years ago.",
    image: `${PUBLIC_ORIGIN}/og/energy.png`,
    trendIds: ["global_energy", "artificial_light"],
    timeWindow: "full",
    yMode: "multi",
  },
  great_acceleration: {
    hook: "Almost everything here happened in the last 0.01% of history.",
    headline:
      "Since 1800, world GDP grew 145× while livestock reached 36 billion.",
    image: `${PUBLIC_ORIGIN}/og/great_acceleration.png`,
    trendIds: ["global_gdp", "livestock_population", "global_energy"],
    timeWindow: "modern",
    yMode: "relative",
  },
  information: {
    hook: "Population grew. Knowledge exploded.",
    headline:
      "Stored information grew 21 orders of magnitude, far outpacing people.",
    image: `${PUBLIC_ORIGIN}/og/information.png`,
    trendIds: ["stored_information", "global_population"],
    timeWindow: "holocene",
    yMode: "relative",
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
    const supabaseCfg = {
      url: process.env.SUPABASE_PROJECT_URL || process.env.SUPABASE_URL || "",
      apiKey:
        process.env.SUPABASE_PROJECT_API_KEY ||
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        "",
    };
    const fwd = req.headers["x-forwarded-for"];
    const ip =
      typeof fwd === "string" && fwd.trim()
        ? fwd.split(",")[0].trim()
        : req.socket?.remoteAddress || "unknown";

    // Non-blocking best-effort share & link_open counters
    void incrementStoryShareCount(supabaseCfg, slug);
    const linkTrendIds = preset
      ? preset.trendIds
      : (url.searchParams.get("t") || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
    if (linkTrendIds.length > 0) {
      void recordComboEvent(supabaseCfg, {
        trendIds: linkTrendIds,
        timeWindow: preset?.timeWindow || url.searchParams.get("w") || "full",
        yMode: preset?.yMode || url.searchParams.get("m") || "multi",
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
