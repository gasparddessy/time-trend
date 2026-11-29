import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const API_DIR = path.join(ROOT, "api");
const SERVER_DIR = path.join(ROOT, "server");

/**
 * Extracts runtime relative imports (excluding `import type ...`) from a TS file.
 */
function extractRuntimeRelativeImports(filePath: string): string[] {
  const src = fs.readFileSync(filePath, "utf8");
  const results: string[] = [];
  // Match `import ... from "./..."` and `export ... from "./..."`, skipping `import type` / `export type`
  const re =
    /^\s*(?:import|export)\s+(?!type\b)(?:[^'";]*?\s+from\s+)?["'](\.[^"']+)["']/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    results.push(m[1]);
  }
  return results;
}

function resolveTsFile(fromFile: string, specifier: string): string | null {
  const dir = path.dirname(fromFile);
  const withoutExt = specifier.replace(/\.js$/, "");
  const candidates = [
    path.resolve(dir, `${withoutExt}.ts`),
    path.resolve(dir, `${withoutExt}.tsx`),
    path.resolve(dir, specifier),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  return null;
}

describe("Phase 13 — Vercel Node ESM Import Guardrail", () => {
  it("enforces explicit .js extensions on every runtime relative import reachable from api/*.ts and server/*.ts", () => {
    const entryFiles: string[] = [];
    for (const dir of [API_DIR, SERVER_DIR]) {
      for (const f of fs.readdirSync(dir)) {
        if (f.endsWith(".ts") && !f.endsWith(".test.ts")) {
          entryFiles.push(path.join(dir, f));
        }
      }
    }

    expect(entryFiles.length).toBeGreaterThanOrEqual(15);

    const visited = new Set<string>();
    const violations: string[] = [];

    const walk = (filePath: string) => {
      if (visited.has(filePath)) return;
      visited.add(filePath);

      const relFromRoot = path.relative(ROOT, filePath);
      const imports = extractRuntimeRelativeImports(filePath);
      for (const spec of imports) {
        if (!spec.endsWith(".js") && !spec.endsWith(".json")) {
          violations.push(
            `${relFromRoot} has extensionless runtime import "${spec}" (will crash Vercel Node ESM with HTTP 500)`
          );
        }
        const resolved = resolveTsFile(filePath, spec);
        if (!resolved) {
          violations.push(
            `${relFromRoot} imports missing target "${spec}"`
          );
          continue;
        }
        walk(resolved);
      }
    };

    for (const entry of entryFiles) {
      walk(entry);
    }

    expect(violations).toEqual([]);
  });

  it("keeps Serverless Function count in api/ at or below Vercel Hobby limit (12)", () => {
    const apiFiles = fs
      .readdirSync(API_DIR)
      .filter((f) => /\.(ts|js|mjs)$/.test(f) && !f.endsWith(".test.ts"));
    expect(apiFiles.length).toBeLessThanOrEqual(12);
  });
});
