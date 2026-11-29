import fs from "node:fs";
import path from "node:path";

const ORIGIN = "https://www.hucurve.com";
const storiesSrc = fs.readFileSync(path.resolve("src/data/stories.ts"), "utf8");

// Parse ALL_STORY_PRESETS entries cleanly so hidden stories are excluded from sitemap.xml
const arrayStart = storiesSrc.indexOf("export const ALL_STORY_PRESETS");
const arrayEnd = storiesSrc.indexOf("];", arrayStart);
const block = storiesSrc.slice(arrayStart, arrayEnd);

// Split into top-level story object literals by `presetId:`
const visibleSlugs = [];
const chunks = block.split(/(?=\bid:\s*")/);
for (const chunk of chunks) {
  const idMatch = chunk.match(/^\bid:\s*"([a-z0-9_-]+)"/);
  if (!idMatch) continue;
  const isHidden = /\bhidden:\s*true\b/.test(chunk);
  if (!isHidden) {
    visibleSlugs.push(idMatch[1]);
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
