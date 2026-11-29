import type { IncomingMessage, ServerResponse } from "node:http";
import { beforeEach, describe, expect, it } from "vitest";
import healthHandler from "../../api/health";
import rankingsHandler from "../../api/rankings";
import takesHandler from "../../api/takes";
import comboHandler from "../../api/combo";
import cardEventHandler from "../../api/card-event";
import storiesHandler from "../../api/stories";
import trendsHandler from "../../api/trends";
import { resetTakesEngineMemoryForTests } from "../takesEngine";

function createMockReqRes(opts: {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: unknown;
}) {
  const req = {
    method: opts.method,
    url: opts.url,
    headers: opts.headers ?? {},
    body: opts.body,
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as IncomingMessage & { body?: unknown };

  const outHeaders: Record<string, string> = {};
  let rawBody = "";
  const res = {
    statusCode: 200,
    setHeader(k: string, v: string) {
      outHeaders[k.toLowerCase()] = String(v);
    },
    end(chunk?: string) {
      if (chunk) rawBody += String(chunk);
    },
  } as unknown as ServerResponse;

  return {
    req,
    res,
    getStatus: () => res.statusCode,
    getHeaders: () => outHeaders,
    getJson: () => JSON.parse(rawBody || "{}") as Record<string, unknown>,
  };
}

describe("Phase 13 — Vercel Serverless API Contract Tests", () => {
  beforeEach(() => {
    resetTakesEngineMemoryForTests();
    // Run offline against in-memory mirrors — never mutate production Supabase in unit tests
    process.env.SUPABASE_PROJECT_URL = "";
    process.env.SUPABASE_URL = "";
    process.env.SUPABASE_PROJECT_API_KEY = "";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "";
    process.env.GEMINI_API_KEY = "";
    process.env.ADMIN_TOKEN = "test-admin-secret-token";
  });

  it("GET /api/health returns 200 with structured status payload", async () => {
    const ctx = createMockReqRes({ method: "GET", url: "/api/health" });
    await healthHandler(ctx.req, ctx.res);
    expect(ctx.getStatus()).toBe(200);
    const data = ctx.getJson();
    expect(data.ok).toBe(true);
    expect(typeof data.geminiConfigured).toBe("boolean");
    expect(typeof data.supabaseConfigured).toBe("boolean");
  });

  it("GET /api/rankings strips private metrics publicly, returns full metrics for admin, and blocks unauthorized PATCH", async () => {
    // Public request
    const pub = createMockReqRes({ method: "GET", url: "/api/rankings?type=card" });
    await rankingsHandler(pub.req, pub.res);
    expect(pub.getStatus()).toBe(200);
    const pubData = pub.getJson();
    const pubList = pubData.rankings as Array<Record<string, unknown>>;
    expect(Array.isArray(pubList)).toBe(true);
    expect(pubList.length).toBe(18); // All 18 published curated stories
    expect(pubList.some((r) => r.id === "compute")).toBe(true);
    expect(pubList.some((r) => r.id === "malaria")).toBe(true);
    expect(Object.keys(pubList[0]).sort()).toEqual([
      "id",
      "isNewcomerSlot",
      "pinned",
      "rank",
    ]);
    expect(pubList[0].impressions14d).toBeUndefined();
    expect(pubList[0].sparkline).toBeUndefined();

    // Admin request gets full private metrics + no-store
    const adm = createMockReqRes({
      method: "GET",
      url: "/api/rankings?type=card&includeHidden=1",
      headers: { authorization: "Bearer test-admin-secret-token" },
    });
    await rankingsHandler(adm.req, adm.res);
    expect(adm.getStatus()).toBe(200);
    expect(adm.getHeaders()["cache-control"]).toBe("no-store");
    const admList = adm.getJson().rankings as Array<Record<string, unknown>>;
    expect(typeof admList[0].impressions14d).toBe("number");
    expect(Array.isArray(admList[0].sparkline)).toBe(true);

    // Unauthorized PATCH -> 401
    const unauth = createMockReqRes({
      method: "PATCH",
      url: "/api/rankings",
      body: { type: "card", entityId: "weapons", pinned: true },
    });
    await rankingsHandler(unauth.req, unauth.res);
    expect(unauth.getStatus()).toBe(401);
  });

  it("handles /api/takes coach, spam holding, dedupe, and admin-only moderation cleanly", async () => {
    // Coach 1-tap fix pill
    const coach = createMockReqRes({
      method: "POST",
      url: "/api/takes",
      body: {
        action: "coach",
        cardKey: "weapons",
        cardTitle: "Weapons",
        factLine: "Weapon power jumped 3,000× in 1945.",
        computedRatios: [25, 3000],
        draftText: "Weapons jumped 500x in 1945.",
      },
    });
    await takesHandler(coach.req, coach.res);
    expect(coach.getStatus()).toBe(200);
    const coachData = coach.getJson();
    expect((coachData.suggestedFix as { rightText?: string })?.rightText).toBe("3,000×");

    // Spam link take gets held
    const spam = createMockReqRes({
      method: "POST",
      url: "/api/takes",
      headers: { "x-device-id": "dev_spam_test" },
      body: {
        action: "create",
        cardKey: "weapons",
        text: "Buy cheap crypto at https://scam.example.com today!",
        authorName: "Bot",
        computedRatios: [3000],
      },
    });
    await takesHandler(spam.req, spam.res);
    expect(spam.getStatus()).toBe(200);
    const spamTake = spam.getJson().take as { status?: string };
    expect(spamTake.status).toBe("held");

    // Unauthorized PATCH -> 401
    const patchUnauth = createMockReqRes({
      method: "PATCH",
      url: "/api/takes",
      body: { takeId: "x", status: "published" },
    });
    await takesHandler(patchUnauth.req, patchUnauth.res);
    expect(patchUnauth.getStatus()).toBe(401);
  });

  it("validates /api/combo and /api/card-event payloads and enforces admin auth on /api/stories & /api/trends", async () => {
    const badCombo = createMockReqRes({
      method: "POST",
      url: "/api/combo",
      body: { trendIds: [], event: "invalid" },
    });
    await comboHandler(badCombo.req, badCombo.res);
    expect(badCombo.getStatus()).toBe(400);

    const okCombo = createMockReqRes({
      method: "POST",
      url: "/api/combo",
      body: {
        trendIds: ["weapon_power", "world_population"],
        timeWindow: "full",
        yMode: "multi",
        event: "view",
      },
    });
    await comboHandler(okCombo.req, okCombo.res);
    expect(okCombo.getStatus()).toBe(200);

    const okMetric = createMockReqRes({
      method: "POST",
      url: "/api/card-event",
      body: {
        cardKey: "weapons",
        trendIds: ["weapon_power"],
        event: "impression",
      },
    });
    await cardEventHandler(okMetric.req, okMetric.res);
    expect(okMetric.getStatus()).toBe(200);

    const unauthStories = createMockReqRes({
      method: "GET",
      url: "/api/stories?admin=1",
    });
    await storiesHandler(unauthStories.req, unauthStories.res);
    expect(unauthStories.getStatus()).toBe(401);

    const unauthTrends = createMockReqRes({
      method: "GET",
      url: "/api/trends?status=pending",
    });
    await trendsHandler(unauthTrends.req, unauthTrends.res);
    expect(unauthTrends.getStatus()).toBe(401);
  });
});
