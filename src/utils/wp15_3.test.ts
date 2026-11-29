import { describe, expect, it } from "vitest";
import {
  buildFallbackEditorialHook,
  isHookTooLong,
  normalizeEditorialHook,
  retryShorterEditorialHook,
} from "../../server/geminiResearcher";

describe("WP15.3 — AI hooks are never cut mid-sentence", () => {
  const LONG_HOOKS = [
    {
      raw: "Portable power density has increased 300-fold since the first voltaic pile in 1800",
      name: "Battery Energy Density",
      mult: "×300",
    },
    {
      raw: "Global solar photovoltaic electricity prices dropped dramatically across every single decade since Bell Labs",
      name: "Solar PV Price",
      mult: "×400",
    },
    {
      raw: "Humanity went from hand-copied papyrus scrolls to hundreds of zettabytes stored across silicon servers worldwide",
      name: "Stored Information",
      mult: "×10²¹",
    },
    {
      raw: "Commercial passenger aircraft speed rose rapidly during the twentieth century before plateauing near Mach one",
      name: "Flight Speed",
      mult: "×20",
    },
    {
      raw: "The cost of sequencing a full human genome collapsed faster than Moore's Law after the year 2001",
      name: "Genome Sequencing",
      mult: "×100,000",
    },
  ];

  it("never slices any of 5 long hooks into an incomplete phrase", () => {
    for (const item of LONG_HOOKS) {
      expect(isHookTooLong(item.raw)).toBe(true);
      const result = normalizeEditorialHook(item.raw, item.name, item.mult);
      // Must be the complete canonical template, NEVER a truncated fragment like "...since the first"
      expect(result).toBe(buildFallbackEditorialHook(item.name, item.mult));
      expect(result).not.toMatch(/\b(the|a|an|first|of|to|in|on|for|with|and|since)$/i);
      expect(result.split(/\s+/).length).toBeLessThanOrEqual(9);
    }
  });

  it("retries once with the model when a hook is too long, falling back cleanly if retry is still too long", async () => {
    let calls = 0;
    const shortened = await retryShorterEditorialHook({
      rawHook: LONG_HOOKS[0].raw,
      fallbackName: LONG_HOOKS[0].name,
      canonicalMult: LONG_HOOKS[0].mult,
      askShorten: async () => {
        calls += 1;
        return "Batteries pack 300× more energy today.";
      },
    });
    expect(calls).toBe(1);
    expect(shortened).toBe("Batteries pack 300× more energy today");

    const stillTooLong = await retryShorterEditorialHook({
      rawHook: LONG_HOOKS[0].raw,
      fallbackName: LONG_HOOKS[0].name,
      canonicalMult: LONG_HOOKS[0].mult,
      askShorten: async () =>
        "Portable battery energy density still increased by a factor of three hundred since Alessandro Volta",
    });
    expect(stillTooLong).toBe("Battery Energy Density grew ×300 across history");
  });
});
