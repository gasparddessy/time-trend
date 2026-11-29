#!/usr/bin/env node
/**
 * Renders looping 4:5 animated Scale Shock GIFs (< 8 MB, 540x675) for Humanity Curve
 * using the live Vite dev server + headless Chrome + recordRevealGif (gifenc).
 *
 * Usage: node scripts/render-marketing-gifs.mjs [storyId ...]
 * Default: renders ai_math_proofs and cyber_vulnerabilities into marketing/assets/gifs/
 */
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createServer } from "vite";

const execFileAsync = promisify(execFile);
const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "marketing/assets/gifs");
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

fs.mkdirSync(OUT_DIR, { recursive: true });

const requested = process.argv.slice(2);
const JOBS =
  requested.length > 0
    ? requested.map((id) => ({ storyId: id, file: `${id}_scale_shock_4x5.gif` }))
    : [
        { storyId: "ai_math_proofs", file: "ai_math_proofs_scale_shock_4x5.gif" },
        { storyId: "cyber_vulnerabilities", file: "cyber_vulnerabilities_scale_shock_4x5.gif" },
      ];

async function main() {
  let receivedGif = null;

  const vite = await createServer({
    root: ROOT,
    server: { port: 4188, strictPort: false },
    logLevel: "error",
    plugins: [
      {
        name: "gif-capture-endpoint",
        configureServer(server) {
          server.middlewares.use("/__render_gif__", (_req, res) => {
            res.setHeader("Content-Type", "text/html; charset=utf-8");
            res.end(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&family=Newsreader:ital,opsz,wght@0,6..72,400..700;1,6..72,400..600&display=swap" rel="stylesheet">
</head>
<body style="margin:0;background:#0D1017;color:#fff;font-family:Inter,sans-serif">
  <div id="status">init</div>
  <script type="module">
    import { BUILTIN_TRENDS } from "/src/data/builtinTrends.ts";
    import { STORY_PRESETS } from "/src/data/stories.ts";
    import { recordRevealGif } from "/src/utils/videoExporter.ts";

    const params = new URLSearchParams(location.search);
    const storyId = params.get("storyId");
    const preset = STORY_PRESETS.find((s) => s.id === storyId);
    if (!preset) {
      document.getElementById("status").textContent = "ERROR: unknown story " + storyId;
    } else {
      await document.fonts.ready;
      const result = await recordRevealGif({
        story: preset,
        trends: BUILTIN_TRENDS,
        platform: "x",
        animationStyle: "scale_shock",
      });
      const buf = await result.blob.arrayBuffer();
      const resp = await fetch("/__upload_gif__?storyId=" + encodeURIComponent(storyId), {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: buf,
      });
      document.getElementById("status").textContent = resp.ok ? "DONE:" + buf.byteLength : "UPLOAD_ERR";
    }
  </script>
</body>
</html>`);
          });

          server.middlewares.use("/__upload_gif__", (req, res) => {
            const chunks = [];
            req.on("data", (c) => chunks.push(c));
            req.on("end", () => {
              receivedGif = Buffer.concat(chunks);
              res.statusCode = 200;
              res.end("ok");
            });
          });
        },
      },
    ],
  });

  await vite.listen();
  const port = vite.config.server.port;

  try {
    for (const job of JOBS) {
      receivedGif = null;
      const url = `http://localhost:${port}/__render_gif__?storyId=${encodeURIComponent(job.storyId)}`;
      await execFileAsync(
        CHROME,
        [
          "--headless=new",
          "--disable-gpu",
          "--no-sandbox",
          "--virtual-time-budget=25000",
          "--dump-dom",
          url,
        ],
        { maxBuffer: 8 * 1024 * 1024 }
      );
      if (!receivedGif || receivedGif.length < 1000) {
        throw new Error(`GIF capture failed for ${job.storyId}`);
      }
      const outPath = path.join(OUT_DIR, job.file);
      fs.writeFileSync(outPath, receivedGif);
      console.log(
        `Rendered ${job.file} (${(receivedGif.length / 1024).toFixed(1)} KB)`
      );
    }
  } finally {
    await vite.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
