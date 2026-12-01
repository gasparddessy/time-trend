import type { ShareOgMetadata } from "./takeOgCard.js";

function escapeAttr(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function replaceMetaTag(
  html: string,
  attrName: "name" | "property",
  attrValue: string,
  content: string
): string {
  const escaped = escapeAttr(content);
  const re = new RegExp(
    `<meta\\s+[^>]*${attrName}=["']${attrValue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'][^>]*>`,
    "is"
  );
  const replacement = `<meta ${attrName}="${attrValue}" content="${escaped}" />`;
  if (re.test(html)) {
    return html.replace(re, replacement);
  }
  return html.replace("</head>", `  ${replacement}\n  </head>`);
}

/**
 * WP14.1: Replaces `<title>`, meta description, canonical link, OpenGraph, and Twitter Card
 * tags inside the built SPA `index.html` so `/s/<slug>` (and `/s/<slug>?take=<id>`)
 * serves the real interactive app with exact story/take metadata and zero redirect.
 */
export function injectStoryMetaIntoHtml(
  baseHtml: string,
  meta: ShareOgMetadata,
  options?: { robotsDirective?: string }
): string {
  let html = baseHtml;

  // Title
  const titleTag = `<title>${escapeAttr(meta.ogTitle)}</title>`;
  if (/<title>[\s\S]*?<\/title>/i.test(html)) {
    html = html.replace(/<title>[\s\S]*?<\/title>/i, titleTag);
  } else {
    html = html.replace("</head>", `  ${titleTag}\n  </head>`);
  }

  // Canonical
  const canonicalTag = `<link rel="canonical" href="${escapeAttr(meta.canonicalUrl)}" />`;
  if (/<link\s+[^>]*rel=["']canonical["'][^>]*>/is.test(html)) {
    html = html.replace(/<link\s+[^>]*rel=["']canonical["'][^>]*>/is, canonicalTag);
  } else {
    html = html.replace("</head>", `  ${canonicalTag}\n  </head>`);
  }

  // Description + OG + Twitter
  html = replaceMetaTag(html, "name", "description", meta.ogDesc);
  html = replaceMetaTag(html, "property", "og:url", meta.canonicalUrl);
  html = replaceMetaTag(html, "property", "og:title", meta.ogTitle);
  html = replaceMetaTag(html, "property", "og:description", meta.ogDesc);
  html = replaceMetaTag(html, "property", "og:image", meta.ogImage);
  html = replaceMetaTag(html, "name", "twitter:title", meta.ogTitle);
  html = replaceMetaTag(html, "name", "twitter:description", meta.ogDesc);
  html = replaceMetaTag(html, "name", "twitter:image", meta.ogImage);

  // Strict attribution guardrail: twitter:creator=@GaspardBelgium ONLY on curated stories or Gaspard's own takes
  html = html.replace(
    /\s*<meta\s+[^>]*name=["']twitter:creator["'][^>]*>\s*/gis,
    "\n"
  );
  if (meta.includeOwnerTwitterCreator) {
    html = html.replace(
      "</head>",
      `  <meta name="twitter:creator" content="@GaspardBelgium" />\n  </head>`
    );
  }

  // Strip any existing robots meta tag and inject only when explicitly mandated by server/seoPolicy.ts
  html = html.replace(/\s*<meta\s+[^>]*name=["']robots["'][^>]*>\s*/gis, "\n");
  if (options?.robotsDirective) {
    const escapedRobots = escapeAttr(options.robotsDirective);
    html = html.replace(
      "</head>",
      `  <meta name="robots" content="${escapedRobots}">\n  </head>`
    );
  }

  return html;
}
