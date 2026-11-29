import type { IncomingMessage, ServerResponse } from "node:http";
import {
  generateTakeStoryboard,
  type StoryboardLibraryTrend,
} from "../server/takeStoryboard.js";

function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const preParsed = (req as unknown as { body?: unknown }).body;
    if (preParsed && typeof preParsed === "object") {
      resolve(preParsed as Record<string, unknown>);
      return;
    }
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > 64 * 1024) {
        reject(new Error("Payload too large"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  if (req.method !== "POST") {
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, error: "Method not allowed" }));
    return;
  }

  try {
    const body = await readBody(req);
    const takeText = typeof body.takeText === "string" ? body.takeText.trim().slice(0, 280) : "";
    const cardKey = typeof body.cardKey === "string" ? body.cardKey.trim().slice(0, 120) : "weapons";
    const storyTitle = typeof body.storyTitle === "string" ? body.storyTitle.trim().slice(0, 100) : cardKey;
    const currentTrendIds = Array.isArray(body.currentTrendIds)
      ? body.currentTrendIds.filter((id): id is string => typeof id === "string").slice(0, 2)
      : [];
    const libraryTrends: StoryboardLibraryTrend[] = Array.isArray(body.libraryTrends)
      ? (body.libraryTrends as StoryboardLibraryTrend[]).slice(0, 30)
      : [];
    const defaultKeyYear =
      typeof body.defaultKeyYear === "number" && Number.isFinite(body.defaultKeyYear)
        ? body.defaultKeyYear
        : null;
    const factLine = typeof body.factLine === "string" ? body.factLine.slice(0, 240) : undefined;
    const birthYear =
      typeof body.birthYear === "number" && Number.isFinite(body.birthYear)
        ? body.birthYear
        : null;
    const hasGuess = Boolean(body.hasGuess);

    if (!takeText && !birthYear && !hasGuess) {
      res.statusCode = 400;
      res.end(JSON.stringify({ ok: false, error: "takeText is required." }));
      return;
    }

    const plan = await generateTakeStoryboard(
      {
        takeText,
        cardKey,
        storyTitle,
        currentTrendIds,
        libraryTrends,
        defaultKeyYear,
        factLine,
        birthYear,
        hasGuess,
      },
      process.env.GEMINI_API_KEY
    );

    res.statusCode = 200;
    res.end(JSON.stringify({ ok: true, plan }));
  } catch (err) {
    res.statusCode = 500;
    res.end(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : "Could not generate storyboard.",
      })
    );
  }
}
