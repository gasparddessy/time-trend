/**
 * Single explicit SEO do-not-index policy for Humanity Curve.
 *
 * Stories listed in `NOINDEX_STORY_SLUGS` remain live at `/s/<slug>` (HTTP 200)
 * with their normal title, description, canonical, and share tags, but MUST:
 *   1. Be excluded from `public/sitemap.xml` (read by `scripts/generate-sitemap.mjs`).
 *   2. Emit `<meta name="robots" content="noindex, follow">` in the document `<head>`.
 *   3. Emit the HTTP header `X-Robots-Tag: noindex, follow` on `/s/<slug>` responses.
 *
 * Using one explicit slug allow-list for noindex prevents future stories from being
 * accidentally excluded and prevents Compute from slipping back into the sitemap if
 * only one file is edited.
 *
 * `compute` is on the marketing Do-Not-Publish list (series not ready as a public,
 * indexable story).
 */
export const NOINDEX_STORY_SLUGS = ["compute"] as const;

export const NOINDEX_ROBOTS_DIRECTIVE = "noindex, follow";

const NOINDEX_SLUG_SET = new Set<string>(NOINDEX_STORY_SLUGS);

export function isNoIndexStorySlug(slug: string | null | undefined): boolean {
  if (!slug) return false;
  return NOINDEX_SLUG_SET.has(slug.trim().toLowerCase());
}
