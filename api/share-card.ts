import { createClient } from "@supabase/supabase-js";
import type { IncomingMessage, ServerResponse } from "node:http";
import { SlidingWindowRateLimiter } from "../server/rateLimiter.js";

type ServerlessRequest = IncomingMessage & { body?: unknown };

const uploadLimiter = new SlidingWindowRateLimiter(12, 60_000);
const MAX_PNG_BYTES = 450_000;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function getClientIp(req: IncomingMessage): string {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) {
    return fwd.split(",")[0].trim();
  }
  return req.socket?.remoteAddress || "unknown";
}

async function readBody(req: ServerlessRequest): Promise<Record<string, unknown>> {
  if (req.body !== undefined) {
    if (typeof req.body === "string") {
      return req.body.trim() ? (JSON.parse(req.body) as Record<string, unknown>) : {};
    }
    return (req.body as Record<string, unknown>) ?? {};
  }
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk: Buffer) => {
      raw += chunk.toString("utf8");
      if (raw.length > 700_000) {
        reject(new Error("Image payload too large"));
      }
    });
    req.on("end", () => {
      try {
        resolve(raw.trim() ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

/**
 * Rate-limited server upload for browser-rendered 1200x630 custom OG preview PNGs
 * into Supabase Storage (`share-cards` public bucket) with strict size & PNG checks.
 */
export default async function handler(
  req: ServerlessRequest,
  res: ServerResponse
) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  if (req.method !== "POST") {
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, error: "Method not allowed" }));
    return;
  }

  const limit = uploadLimiter.check(getClientIp(req));
  if (!limit.allowed) {
    res.statusCode = 429;
    res.end(JSON.stringify({ ok: false, error: "Too many uploads" }));
    return;
  }

  const supabaseUrl = (
    process.env.SUPABASE_PROJECT_URL ||
    process.env.SUPABASE_URL ||
    ""
  ).trim();
  const apiKey = (
    process.env.SUPABASE_PROJECT_API_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ""
  ).trim();

  if (!supabaseUrl || !apiKey) {
    res.statusCode = 200;
    res.end(JSON.stringify({ ok: false, skipped: true }));
    return;
  }

  try {
    const body = await readBody(req);
    const hash = typeof body.hash === "string" ? body.hash.trim().toLowerCase() : "";
    const pngBase64 = typeof body.pngBase64 === "string" ? body.pngBase64.trim() : "";

    if (!/^[a-z0-9_-]{4,48}$/.test(hash)) {
      res.statusCode = 400;
      res.end(JSON.stringify({ ok: false, error: "Invalid story hash" }));
      return;
    }

    const buffer = Buffer.from(pngBase64, "base64");
    if (buffer.length < 64 || buffer.length > MAX_PNG_BYTES) {
      res.statusCode = 400;
      res.end(JSON.stringify({ ok: false, error: "PNG size out of bounds" }));
      return;
    }

    for (let i = 0; i < PNG_MAGIC.length; i++) {
      if (buffer[i] !== PNG_MAGIC[i]) {
        res.statusCode = 400;
        res.end(JSON.stringify({ ok: false, error: "Payload is not a valid PNG" }));
        return;
      }
    }

    const client = createClient(supabaseUrl, apiKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Ensure public bucket exists (ignore already-exists error)
    await client.storage.createBucket("share-cards", {
      public: true,
      fileSizeLimit: MAX_PNG_BYTES,
      allowedMimeTypes: ["image/png"],
    }).catch(() => {});

    const { error } = await client.storage
      .from("share-cards")
      .upload(`${hash}.png`, buffer, {
        contentType: "image/png",
        cacheControl: "86400",
        upsert: true,
      });

    if (error) {
      res.statusCode = 200;
      res.end(JSON.stringify({ ok: false, error: error.message }));
      return;
    }

    const publicUrl = `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/share-cards/${hash}.png`;
    res.statusCode = 200;
    res.end(JSON.stringify({ ok: true, url: publicUrl }));
  } catch (err) {
    res.statusCode = 400;
    res.end(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : "Upload failed",
      })
    );
  }
}
