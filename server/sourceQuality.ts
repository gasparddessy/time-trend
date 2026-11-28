import type { SourceCitation } from "../src/types/trend";

/**
 * Phase 10 Part B (Issue #5) — Source credibility allow-list & quiz/listicle block-list.
 * Keeps low-credibility quiz sites, listicles, and user-generated social threads out of AI dataset citations.
 */
const BLOCKED_DOMAIN_PATTERNS: readonly string[] = [
  "quizlet.com",
  "brainly.",
  "chegg.com",
  "coursehero.com",
  "study.com",
  "studocu.com",
  "bartleby.com",
  "buzzfeed.com",
  "listverse.com",
  "ranker.com",
  "boredpanda.com",
  "quora.com",
  "reddit.com",
  "pinterest.",
  "tiktok.com",
  "facebook.com",
  "instagram.com",
  "youtube.com",
  "youtu.be",
  "answers.com",
  "wikihow.com",
  "ask.com",
  "ehow.com",
  "sparknotes.com",
  "litcharts.com",
  "gradesaver.com",
  "slideshare.net",
  "scribd.com",
  "prezi.com",
  "fandom.com",
];

const TRUSTED_DOMAIN_PATTERNS: readonly string[] = [
  "ourworldindata.org",
  "worldbank.org",
  "un.org",
  "who.int",
  "fao.org",
  "unesco.org",
  "imf.org",
  "oecd.org",
  "iea.org",
  "nasa.gov",
  "noaa.gov",
  "usgs.gov",
  "eia.gov",
  "census.gov",
  "bls.gov",
  "cdc.gov",
  "nih.gov",
  "stlouisfed.org",
  "nature.com",
  "science.org",
  "sciencemag.org",
  "pnas.org",
  "arxiv.org",
  "thelancet.com",
  "nejm.org",
  "britannica.com",
  "wikipedia.org",
  "maddisonproject",
  "rug.nl",
  "pewresearch.org",
  "gapminder.org",
  "sipri.org",
  "nuclearweaponarchive.org",
  "epoch.ai",
  "epochai.org",
  "stanford.edu",
  "mit.edu",
  "harvard.edu",
  "ox.ac.uk",
  "cam.ac.uk",
  "statista.com",
];

function extractHostname(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    return u.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function isBlockedSourceDomain(url: string): boolean {
  const host = extractHostname(url);
  if (!host) return true;
  return BLOCKED_DOMAIN_PATTERNS.some(
    (pat) => host === pat || host.endsWith(`.${pat}`) || host.includes(pat)
  );
}

export function isTrustedSourceDomain(url: string): boolean {
  const host = extractHostname(url);
  if (!host || isBlockedSourceDomain(url)) return false;
  if (host.endsWith(".gov") || host.endsWith(".edu") || host.endsWith(".int")) {
    return true;
  }
  return TRUSTED_DOMAIN_PATTERNS.some(
    (pat) => host === pat || host.endsWith(`.${pat}`) || host.includes(pat)
  );
}

/**
 * Filters out blocked quiz/listicle domains and sorts trusted academic/statistical sources first.
 */
export function filterTrustedSources(
  sources: SourceCitation[],
  maxCount = 5
): SourceCitation[] {
  const seen = new Set<string>();
  const clean: Array<{ src: SourceCitation; trusted: boolean }> = [];

  for (const src of sources) {
    if (!src?.url || isBlockedSourceDomain(src.url)) continue;
    const key = src.url.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push({ src, trusted: isTrustedSourceDomain(src.url) });
  }

  clean.sort((a, b) => Number(b.trusted) - Number(a.trusted));
  return clean.slice(0, maxCount).map((c) => c.src);
}
