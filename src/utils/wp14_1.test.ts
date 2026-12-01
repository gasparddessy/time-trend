import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { describe, expect, it } from "vitest";
import storyPageHandler from "../../api/story-page";
import { isNoIndexStorySlug, NOINDEX_ROBOTS_DIRECTIVE } from "../../server/seoPolicy";
import { injectStoryMetaIntoHtml } from "../../server/storyPageHtml";
import { buildShareOgMetadata, PRESET_OG_SPECS } from "../../server/takeOgCard";
import { ALL_STORY_PRESETS, STORY_PRESETS } from "../data/stories";
import {
  buildStoryShareUrl,
  encodeStoryPath,
  rewriteLegacyStoryQuery,
} from "./urlState";

function createMockRes() {
  const headers: Record<string, string> = {};
  let body = "";
  const res = {
    statusCode: 200,
    setHeader(name: string, val: string) {
      headers[name.toLowerCase()] = String(val);
    },
    end(chunk?: string) {
      if (chunk) body += chunk;
    },
  } as unknown as ServerResponse;
  return { res, getHeaders: () => headers, getBody: () => body };
}

describe("WP14.1 — Every Story Is a Real Page (/s/<slug>)", () => {
  it("injects story & take metadata into SPA index.html with strict attribution guardrails", () => {
    const baseHtml = fs.readFileSync(path.resolve("index.html"), "utf8");

    const storyMeta = buildShareOgMetadata({
      slug: "weapons",
      preset: PRESET_OG_SPECS.weapons,
    });
    const storyHtml = injectStoryMetaIntoHtml(baseHtml, storyMeta);
    expect(storyHtml).toContain("<title>Weapons got 25× stronger in 2 million years.");
    expect(storyHtml).toContain('rel="canonical" href="https://www.hucurve.com/s/weapons"');
    expect(storyHtml).toContain('property="og:image" content="https://www.hucurve.com/og/weapons.png"');
    expect(storyHtml).toContain('name="twitter:creator" content="@GaspardBelgium"');
    expect(storyHtml).not.toContain("http-equiv=\"refresh\"");

    // Community take MUST NOT include @GaspardBelgium twitter:creator
    const communityMeta = buildShareOgMetadata({
      slug: "weapons",
      preset: PRESET_OG_SPECS.weapons,
      take: {
        id: "take_comm_1",
        cardKey: "weapons",
        text: "History moves slowly until a single invention breaks the scale.",
        authorName: "Claire",
        stance: "worried",
        dataChecked: false,
        likes: 0,
        status: "published",
        createdAt: "2026-11-29T00:00:00.000Z",
      },
    });
    const takeHtml = injectStoryMetaIntoHtml(baseHtml, communityMeta);
    expect(takeHtml).toContain("History moves slowly until a single invention breaks the scale.");
    expect(takeHtml).toContain('rel="canonical" href="https://www.hucurve.com/s/weapons?take=take_comm_1"');
    expect(takeHtml).not.toContain("@GaspardBelgium");
  });

  it("encodes story paths as /s/<slug> and rewrites legacy /?s=<slug> links cleanly", () => {
    const weapons = STORY_PRESETS[0];
    expect(encodeStoryPath(weapons)).toBe("/s/weapons");
    expect(encodeStoryPath(weapons, { preserveTakeId: "opening_weapons" })).toBe(
      "/s/weapons?take=opening_weapons"
    );
    expect(buildStoryShareUrl(weapons, { includeUtm: false })).toBe(
      "https://www.hucurve.com/s/weapons"
    );

    // Legacy `/?s=weapons` -> `/s/weapons` (preserving extra params)
    expect(rewriteLegacyStoryQuery("/", "?s=weapons")).toBe("/s/weapons");
    expect(rewriteLegacyStoryQuery("/", "?s=weapons&take=opening_weapons")).toBe(
      "/s/weapons?take=opening_weapons"
    );
    expect(rewriteLegacyStoryQuery("/s/weapons", "")).toBeNull();
    expect(rewriteLegacyStoryQuery("/", "?s=nonexistent")).toBeNull();
  });

  it("serves HTTP 200 app HTML for /s/weapons and 302 redirect to / for unknown slugs", async () => {
    const okMock = createMockRes();
    await storyPageHandler(
      {
        method: "GET",
        url: "/api/story-page?slug=weapons",
        headers: { host: "localhost:3000" },
        socket: { remoteAddress: "127.0.0.1" },
      } as unknown as IncomingMessage,
      okMock.res
    );
    expect(okMock.res.statusCode).toBe(200);
    expect(okMock.getBody()).toContain('rel="canonical" href="https://www.hucurve.com/s/weapons"');
    expect(okMock.getBody()).not.toContain("window.location.replace");

    const unknownMock = createMockRes();
    await storyPageHandler(
      {
        method: "GET",
        url: "/api/story-page?slug=does-not-exist-xyz",
        headers: { host: "localhost:3000" },
        socket: { remoteAddress: "127.0.0.1" },
      } as unknown as IncomingMessage,
      unknownMock.res
    );
    expect(unknownMock.res.statusCode).toBe(302);
    expect(unknownMock.getHeaders().location).toBe("/");
  });

  it("generates public/sitemap.xml listing indexable stories (excluding hidden and noindex slugs like compute) plus public/robots.txt", () => {
    const sitemap = fs.readFileSync(path.resolve("public/sitemap.xml"), "utf8");
    const robots = fs.readFileSync(path.resolve("public/robots.txt"), "utf8");

    for (const preset of STORY_PRESETS) {
      if (isNoIndexStorySlug(preset.id)) {
        expect(sitemap).not.toContain(`https://www.hucurve.com/s/${preset.id}`);
      } else {
        expect(sitemap).toContain(`https://www.hucurve.com/s/${preset.id}`);
      }
    }
    for (const hidden of ALL_STORY_PRESETS.filter((s) => s.hidden)) {
      expect(sitemap).not.toContain(`https://www.hucurve.com/s/${hidden.id}`);
    }
    // Explicit Search Console readiness guardrails
    expect(sitemap).not.toContain("/s/compute");
    expect(sitemap).toContain("https://www.hucurve.com/s/information");
    expect(robots).toContain("Allow: /");
    expect(robots).toContain("Sitemap: https://www.hucurve.com/sitemap.xml");
    expect(robots).not.toMatch(/Disallow:\s*\/(?:s\/)?compute/i);
  });

  it("keeps /s/compute HTTP 200 with noindex meta & X-Robots-Tag header while leaving non-Compute stories indexable", async () => {
    // 1. GET /s/compute -> HTTP 200, X-Robots-Tag: noindex, follow, <meta name="robots" content="noindex, follow">, normal metadata
    const computeGet = createMockRes();
    await storyPageHandler(
      {
        method: "GET",
        url: "/api/story-page?slug=compute",
        headers: { host: "localhost:3000" },
        socket: { remoteAddress: "127.0.0.1" },
      } as unknown as IncomingMessage,
      computeGet.res
    );
    expect(computeGet.res.statusCode).toBe(200);
    expect(computeGet.getHeaders()["x-robots-tag"]).toBe(NOINDEX_ROBOTS_DIRECTIVE);
    const computeHtml = computeGet.getBody();
    expect(computeHtml).toContain('<meta name="robots" content="noindex, follow">');
    expect(computeHtml).toContain("A dollar buys about 10²² times more computing than in 1890.");
    expect(computeHtml).toContain('rel="canonical" href="https://www.hucurve.com/s/compute"');
    expect(computeHtml).toContain('property="og:title"');
    expect(computeHtml).toContain('name="twitter:card"');

    // 2. HEAD /s/compute (curl -sI) -> HTTP 200 with X-Robots-Tag: noindex, follow
    const computeHead = createMockRes();
    await storyPageHandler(
      {
        method: "HEAD",
        url: "/api/story-page?slug=compute",
        headers: { host: "localhost:3000" },
        socket: { remoteAddress: "127.0.0.1" },
      } as unknown as IncomingMessage,
      computeHead.res
    );
    expect(computeHead.res.statusCode).toBe(200);
    expect(computeHead.getHeaders()["x-robots-tag"]).toBe(NOINDEX_ROBOTS_DIRECTIVE);
    expect(computeHead.getBody()).toBe("");

    // 3. Non-Compute story (/s/information) -> HTTP 200, NO X-Robots-Tag, NO noindex meta
    const infoGet = createMockRes();
    await storyPageHandler(
      {
        method: "GET",
        url: "/api/story-page?slug=information",
        headers: { host: "localhost:3000" },
        socket: { remoteAddress: "127.0.0.1" },
      } as unknown as IncomingMessage,
      infoGet.res
    );
    expect(infoGet.res.statusCode).toBe(200);
    expect(infoGet.getHeaders()["x-robots-tag"]).toBeUndefined();
    expect(infoGet.getBody()).not.toMatch(/noindex/i);
    expect(infoGet.getBody()).toContain('rel="canonical" href="https://www.hucurve.com/s/information"');
  });
});
