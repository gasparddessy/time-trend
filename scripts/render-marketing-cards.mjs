import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createServer } from "vite";

const execFileAsync = promisify(execFile);

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT_DIR = path.resolve("marketing/assets/cards");
fs.mkdirSync(OUT_DIR, { recursive: true });

const CARD_JOBS = [
  // Pass 1
  {
    file: "8_information_x.png",
    storyId: "information",
    format: "portrait",
    width: 1080,
    height: 1350,
    hook: "Population grew. Knowledge exploded.",
    headline:
      "Stored information grew 21 orders of magnitude, far outpacing people.",
  },
  {
    file: "5_reach_lifetime_x.png",
    storyId: "reach",
    format: "portrait",
    width: 1080,
    height: 1350,
    hook: "From a 2-metre throw to 25 billion km away.",
    headline:
      "After 2 million years on the ground, humanity reached 25 billion km away in a single lifetime.",
    lifetimeBirthYear: 1977,
  },
  {
    file: "5_reach_lifetime_9x16.png",
    storyId: "reach",
    format: "story",
    width: 1080,
    height: 1920,
    hook: "Enter your birth year. See your life on 2 million years.",
    headline:
      "From a 2-metre throw to 25 billion km away — Voyager 1 launched in 1977.",
    lifetimeBirthYear: 1977,
  },
  // Pass 2
  {
    file: "9_solar_x.png",
    storyId: "solar_power_price",
    format: "portrait",
    width: 1080,
    height: 1350,
    hook: "Solar panels got 99.9% cheaper in one lifetime.",
    headline:
      "Solar PV module prices fell ÷1,100 from $132/W in 1975 to $0.12/W in 2025 (constant 2025 USD).",
  },
  {
    file: "9_solar_lifetime_x.png",
    storyId: "solar_power_price",
    format: "portrait",
    width: 1080,
    height: 1350,
    hook: "Solar panels got 99.9% cheaper in one lifetime.",
    headline:
      "Shade your birth year on the solar curve ($132/W in 1975 → $0.12/W in 2025, 2025 USD).",
    lifetimeBirthYear: 1985,
  },
  {
    file: "10_child_survival_x.png",
    storyId: "child_survival",
    format: "portrait",
    width: 1080,
    height: 1350,
    hook: "For most of history, almost half of children died before 15.",
    headline:
      "Global mortality before age 15 fell 10× from 43.3% in 1800 to 4.3% today.",
  },
  {
    file: "11_carbon_x.png",
    storyId: "carbon_emissions",
    format: "portrait",
    width: 1080,
    height: 1350,
    hook: "Fossil CO₂ went from almost nothing to 38.6 billion tonnes a year.",
    headline:
      "Annual fossil & industry CO₂ rose over 4,100× from 0.009 Gt in 1750 to 38.6 Gt in 2024.",
  },
  {
    file: "12_guess_speed_x.png",
    storyId: "speed",
    format: "portrait",
    width: 1080,
    height: 1350,
    hook: "We hide the last 300 years. You draw where the curve goes.",
    headline:
      "Max Human Speed jumped 8,000× from 5 km/h walking to Apollo 10's 39,897 km/h.",
    useSampleSpeedGuess: true,
  },
  {
    file: "12_guess_speed_9x16.png",
    storyId: "speed",
    format: "story",
    width: 1080,
    height: 1920,
    hook: "We hide the last 300 years. You draw where the curve goes.",
    headline:
      "Try Guess the Curve on Max Human Speed (5 km/h → 39,897 km/h) and post your error.",
    useSampleSpeedGuess: true,
  },
];

const RENDER_HTML = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&family=Newsreader:ital,opsz,wght@0,6..72,400..700;1,6..72,400..600&display=swap" rel="stylesheet" />
  <style>
    html, body { margin: 0; padding: 0; overflow: hidden; background: #FAF8F4; }
    canvas { display: block; }
  </style>
</head>
<body>
  <canvas id="c"></canvas>
  <script type="module">
    import { cloneBuiltinTrends } from "/src/data/builtinTrends.ts";
    import { getStoryPresetById, orderTrendsForStory } from "/src/data/stories.ts";
    import { drawStoryCardOnCanvas } from "/src/utils/storyCardRenderer.ts";

    const params = new URLSearchParams(window.location.search);
    const job = JSON.parse(params.get("job") || "{}");

    await document.fonts.ready;
    // Trigger font loading explicitly for Newsreader/Inter/JetBrains Mono
    await Promise.all([
      document.fonts.load('500 54px "Newsreader"'),
      document.fonts.load('600 24px "Inter"'),
      document.fonts.load('500 20px "JetBrains Mono"'),
    ]);

    const allTrends = cloneBuiltinTrends();
    const preset = getStoryPresetById(job.storyId);
    if (!preset) throw new Error("Unknown story preset: " + job.storyId);

    const activeSet = new Set(preset.trendIds);
    const trends = allTrends.map((t) => ({ ...t, active: activeSet.has(t.id) }));
    const activeOrdered = orderTrendsForStory(
      trends.filter((t) => t.active),
      preset
    );

    const story = {
      ...preset,
      presetId: preset.id,
      hook: job.hook || preset.hook,
      headline: job.headline || preset.headline,
      theme: "light",
      showCredit: true,
    };

    const guessOverlay = job.useSampleSpeedGuess
      ? {
          trendId: "travel_speed",
          cutoffYbp: 300,
          guessPoints: [
            { yearsBeforePresent: 300, value: 45 },
            { yearsBeforePresent: 150, value: 70 },
            { yearsBeforePresent: 75, value: 180 },
            { yearsBeforePresent: 30, value: 450 },
            { yearsBeforePresent: 1, value: 900 },
          ],
          errorOom: 1.65,
          direction: "under",
          trueEndValue: 39897,
          guessEndValue: 900,
        }
      : null;

    const canvas = document.getElementById("c");
    canvas.width = job.width;
    canvas.height = job.height;
    canvas.style.width = job.width + "px";
    canvas.style.height = job.height + "px";

    drawStoryCardOnCanvas(canvas, {
      story,
      trends: [...activeOrdered, ...trends.filter((t) => !t.active)],
      format: job.format,
      platform: "x",
      lifetimeBirthYear: job.lifetimeBirthYear ?? null,
      guessOverlay,
      shareUrlLabel: "hucurve.com",
    });

    document.body.dataset.rendered = "1";
  </script>
</body>
</html>`;

async function main() {
  const server = await createServer({
    server: { port: 4179, strictPort: false },
    logLevel: "error",
    plugins: [
      {
        name: "marketing-card-renderer",
        configureServer(srv) {
          srv.middlewares.use("/__render_marketing_card.html", (_req, res) => {
            res.setHeader("Content-Type", "text/html; charset=utf-8");
            res.end(RENDER_HTML);
          });
        },
      },
    ],
  });

  await server.listen();
  const address = server.httpServer?.address();
  const port = typeof address === "object" && address ? address.port : 4179;
  const baseUrl = `http://127.0.0.1:${port}/__render_marketing_card.html`;

  try {
    for (const job of CARD_JOBS) {
      const outPath = path.join(OUT_DIR, job.file);
      const url = `${baseUrl}?job=${encodeURIComponent(JSON.stringify(job))}`;
      await execFileAsync(
        CHROME,
        [
          "--headless=new",
          "--disable-gpu",
          "--no-sandbox",
          "--hide-scrollbars",
          "--force-device-scale-factor=1",
          `--window-size=${job.width},${job.height}`,
          "--virtual-time-budget=4000",
          `--screenshot=${outPath}`,
          url,
        ],
        { timeout: 20_000 }
      );
      console.log(`Rendered ${job.file} (${job.width}x${job.height})`);
    }
  } finally {
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
