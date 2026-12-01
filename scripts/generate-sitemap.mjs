import fs from "node:fs";
import path from "node:path";

const ORIGIN = "https://www.hucurve.com";
const storiesSrc = fs.readFileSync(path.resolve("src/data/stories.ts"), "utf8");
const seoPolicySrc = fs.readFileSync(path.resolve("server/seoPolicy.ts"), "utf8");

// Read the single explicit do-not-index slug list from server/seoPolicy.ts so sitemap
// exclusion and /s/:slug noindex headers/meta cannot drift out of sync.
const noIndexMatch = seoPolicySrc.match(
  /export\s+const\s+NOINDEX_STORY_SLUGS\s*=\s*\[([\s\S]*?)\]/
);
if (!noIndexMatch) {
  throw new Error("Could not parse NOINDEX_STORY_SLUGS from server/seoPolicy.ts");
}
const noIndexSlugs = new Set(
  Array.from(noIndexMatch[1].matchAll(/["']([a-z0-9_-]+)["']/gi), (m) =>
    m[1].toLowerCase()
  )
);

// Parse ALL_STORY_PRESETS entries cleanly so hidden and do-not-index stories are excluded from sitemap.xml
const arrayStart = storiesSrc.indexOf("export const ALL_STORY_PRESETS");
const arrayEnd = storiesSrc.indexOf("];", arrayStart);
const block = storiesSrc.slice(arrayStart, arrayEnd);

// Split into top-level story object literals by `id:`
const visibleSlugs = [];
const chunks = block.split(/(?=\bid:\s*")/);
for (const chunk of chunks) {
  const idMatch = chunk.match(/^\bid:\s*"([a-z0-9_-]+)"/);
  if (!idMatch) continue;
  const slug = idMatch[1];
  const isHidden = /\bhidden:\s*true\b/.test(chunk);
  if (!isHidden && !noIndexSlugs.has(slug.toLowerCase())) {
    visibleSlugs.push(slug);
  }
}

const today = new Date().toISOString().slice(0, 10);
const urls = [
  { loc: `${ORIGIN}/`, priority: "1.0", changefreq: "daily" },
  ...visibleSlugs.map((slug) => ({
    loc: `${ORIGIN}/s/${slug}`,
    priority: "0.9",
    changefreq: "weekly",
  })),
  { loc: `${ORIGIN}/stories`, priority: "0.8", changefreq: "weekly" },
  { loc: `${ORIGIN}/scroll`, priority: "0.7", changefreq: "monthly" },
  { loc: `${ORIGIN}/why`, priority: "0.6", changefreq: "monthly" },
  { loc: `${ORIGIN}/terms`, priority: "0.4", changefreq: "monthly" },
];

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join("\n")}
</urlset>
`;

fs.mkdirSync(path.resolve("public"), { recursive: true });
fs.writeFileSync(path.resolve("public/sitemap.xml"), xml, "utf8");
fs.writeFileSync(
  path.resolve("public/robots.txt"),
  `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`,
  "utf8"
);

console.log(`Generated public/sitemap.xml (${visibleSlugs.length} stories) and public/robots.txt`);
