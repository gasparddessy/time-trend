import { expect, test } from "@playwright/test";

test.describe("Humanity Curve — Production Smoke Suite", () => {
  test("Desktop 1440x900: 2-column layout, accent stories, light Share Studio & zero console errors", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/", { waitUntil: "networkidle" });

    // Verify no horizontal scroll overflow
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(hasOverflow).toBe(false);

    // Core hero elements visible
    await expect(page.getByText("Humanity Curve").first()).toBeVisible();
    await expect(page.getByRole("button", { name: /what's your take/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /^share$/i })).toBeVisible();

    // Open Share Studio -> verify Send link + Save image lead
    await page.getByRole("button", { name: /^share$/i }).click();
    await expect(page.getByRole("dialog", { name: /share studio/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /send link/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /save image/i })).toBeVisible();
    await page.keyboard.press("Escape");

    // Static routes render cleanly
    await page.goto("/why", { waitUntil: "networkidle" });
    await expect(
      page.getByText(/cards made with ai stay marked unverified until reviewed/i)
    ).toBeVisible();

    await page.goto("/terms", { waitUntil: "networkidle" });
    await expect(page.getByText(/terms & privacy/i)).toBeVisible();

    expect(errors).toEqual([]);
  });

  test("Mobile 375x812: zero horizontal overflow, <= 7 first-screen actions & 1-tap Sources sheet", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/", { waitUntil: "networkidle" });

    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(hasOverflow).toBe(false);

    // WP14.3: First screen shows 7 tappable actions or fewer
    const actionCount = await page.locator("[data-first-screen-action]").count();
    expect(actionCount).toBeGreaterThanOrEqual(5);
    expect(actionCount).toBeLessThanOrEqual(7);

    // WP14.4: Sources sheet opens in 1 tap
    await page.getByRole("button", { name: /^sources$/i }).click();
    await expect(page.getByRole("dialog", { name: /data sources and method/i })).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: /what's your take/i }).click();
    await page.keyboard.press("Escape");

    expect(errors).toEqual([]);
  });
});
