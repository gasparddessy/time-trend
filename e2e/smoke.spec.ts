import { expect, test } from "@playwright/test";

const FORBIDDEN_JARGON = [
  /Log scale/i,
  /Orders of Magnitude/i,
  /Log time/i,
  /Linear years/i,
  /\bMAIN\b/,
];

test.describe("Humanity Curve — Phase 17 Smoke Suite", () => {
  test("Mobile 375x812: <= 4 first-screen controls, no counter, no jargon, zero console errors", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.route("**/api/**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ rankings: [], stories: [], takes: [], featuredTakes: [] }),
      })
    );

    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/", { waitUntil: "networkidle" });

    // Zero horizontal overflow
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(hasOverflow).toBe(false);

    // At most 4 tappable controls in card area: Edit with AI, Share, Next, Sources
    const cardArea = page.getByTestId("card-area");
    const buttonCount = await cardArea.locator("button").count();
    expect(buttonCount).toBeLessThanOrEqual(4);
    await expect(cardArea.getByRole("button", { name: /edit with ai/i })).toBeVisible();
    await expect(cardArea.getByRole("button", { name: /^share$/i })).toBeVisible();
    await expect(cardArea.getByRole("button", { name: /next/i })).toBeVisible();
    await expect(cardArea.getByRole("button", { name: /^sources$/i })).toBeVisible();

    // No counter (e.g. "1/20", "1/23") visible anywhere
    const bodyText = (await page.locator("body").textContent()) ?? "";
    expect(bodyText).not.toMatch(/\b\d+\s*\/\s*\d+\b/);

    // No jargon on card screen
    const cardText = (await cardArea.textContent()) ?? "";
    for (const re of FORBIDDEN_JARGON) {
      expect(cardText).not.toMatch(re);
    }

    // Sources sheet opens in 1 tap
    await cardArea.getByRole("button", { name: /^sources$/i }).click();
    const sourcesDialog = page.getByRole("dialog", { name: /data sources and method/i });
    await expect(sourcesDialog).toBeVisible();
    await sourcesDialog.getByRole("button", { name: /close/i }).click();
    await expect(sourcesDialog).toBeHidden();

    expect(errors).toEqual([]);
  });

  test("Desktop 1440x900: chart >= 60% height, /s/weapons keeps URL, free-text AI edit succeeds, Share exports MP4", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.route("**/api/research-trend", async (route) => {
      const reqBody = route.request().postDataJSON() as { prompt?: string } | null;
      const prompt = reqBody?.prompt ?? "";
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          replyText: `Removed Global Population from this card (${prompt}).`,
          patchSummary: "Removed Global Population",
          cardPatch: {
            removeTrendIds: ["global_population"],
            heroTrendId: "weapon_power",
            autoFit: true,
            isVisitorVersion: true,
          },
        }),
      });
    });
    await page.route("**/api/rankings**", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ rankings: [] }) })
    );
    await page.route("**/api/stories**", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ stories: [] }) })
    );
    await page.route("**/api/takes**", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ takes: [], featuredTakes: [] }) })
    );
    await page.route("**/api/trends**", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ trends: [], source: "fallback" }) })
    );
    await page.route("**/api/combo**", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) })
    );
    await page.route("**/api/card-event**", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) })
    );

    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1440, height: 900 });

    // /s/weapons keeps its URL
    await page.goto("/s/weapons", { waitUntil: "networkidle" });
    expect(new URL(page.url()).pathname).toBe("/s/weapons");

    // Chart fills >= 60% of 900px window height (>= 540px) with zero horizontal overflow
    const layoutMetrics = await page.evaluate(() => {
      const svg = document.querySelector("svg.chart-svg");
      const r = svg?.getBoundingClientRect();
      return {
        svgH: r ? r.height : 0,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
      };
    });
    expect(layoutMetrics.overflow).toBe(false);
    expect(layoutMetrics.svgH).toBeGreaterThanOrEqual(540);

    // Free-text AI edit succeeds and creates visitor /s/<id> URL
    await page.getByRole("button", { name: /edit with ai/i }).click();
    const editor = page.getByRole("dialog", { name: /edit card with ai/i });
    await expect(editor).toBeVisible();
    await editor.getByRole("textbox").fill("remove population");
    await editor.getByRole("button", { name: /^send$/i }).click();
    await expect(editor.getByText(/removed global population/i).first()).toBeVisible();
    expect(new URL(page.url()).pathname).not.toBe("/s/weapons");
    expect(new URL(page.url()).pathname).toMatch(/^\/s\/[a-z0-9_-]+$/i);
    await editor.getByRole("button", { name: /close/i }).click();
    await expect(editor).toBeHidden();

    // Share sheet opens animated by default and Post video produces an MP4 download
    await page.getByTestId("card-area").getByRole("button", { name: /^share$/i }).click();
    const shareDialog = page.getByRole("dialog", { name: /^share$/i });
    await expect(shareDialog).toBeVisible();
    await expect(shareDialog.getByTestId("share-animated-preview")).toBeVisible();
    await expect(shareDialog.getByRole("button", { name: /post video/i })).toBeVisible();
    await expect(shareDialog.getByRole("button", { name: /send link/i })).toBeVisible();
    await expect(shareDialog.getByRole("button", { name: /save gif/i })).toBeVisible();

    const downloadPromise = page.waitForEvent("download", { timeout: 25_000 });
    await shareDialog.getByRole("button", { name: /post video/i }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.mp4$/);

    await shareDialog.getByRole("button", { name: /close/i }).click();
    await expect(shareDialog).toBeHidden();

    // Static routes render cleanly
    await page.goto("/why", { waitUntil: "networkidle" });
    await expect(page.getByText(/multiplies by 10/i)).toBeVisible();

    await page.goto("/terms", { waitUntil: "networkidle" });
    await expect(page.getByText(/terms & privacy/i)).toBeVisible();

    expect(errors).toEqual([]);
  });
});
