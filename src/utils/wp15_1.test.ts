import { beforeEach, describe, expect, it } from "vitest";
import { BUILTIN_TRENDS } from "../data/builtinTrends";
import { STORY_PRESETS } from "../data/stories";
import {
  buildDeterministicCardChatReply,
  findUnverifiedNumbersInReply,
  handleCardChatTurn,
  resetCardChatMemoryForTests,
  type CardChatContext,
} from "../../server/cardChat";

function buildWeaponsContext(): CardChatContext {
  const weapons = STORY_PRESETS[0];
  const trends = BUILTIN_TRENDS.filter((t) => weapons.trendIds.includes(t.id));
  return {
    cardKey: weapons.id,
    title: weapons.label,
    hook: weapons.hook,
    headline: weapons.headline,
    keyYear: "1945",
    computedRatios: [25, 3000, 1e15],
    libraryNames: BUILTIN_TRENDS.map((t) => t.name),
    trends: trends.map((t) => ({
      id: t.id,
      name: t.name,
      unit: t.unit,
      points: t.points.map((p) => ({
        timeLabel: p.timeLabel,
        milestone: p.milestone,
        value: p.value,
        note: p.note,
      })),
    })),
  };
}

describe("WP15.1 — Chat with the Card (Routing, Grounding & Guardrails)", () => {
  beforeEach(() => {
    resetCardChatMemoryForTests();
  });

  it("routes at least 9 of 10 sample user inputs to the expected confirmed action type", () => {
    const ctx = buildWeaponsContext();
    const cases: Array<{ input: string; expected: "take" | "fix" | "compare" | "hook" }> = [
      { input: "This is terrifying — our politics never caught up with 1945.", expected: "take" },
      { input: "1961 value is wrong, see https://nuclearweaponarchive.org/Usa/Weapons/Allbombs.html", expected: "fix" },
      { input: "How does this compare with global energy?", expected: "compare" },
      { input: "Can we make the hook punchier and shorter?", expected: "hook" },
      { input: "I actually find it hopeful that we avoided nuclear war since 1945.", expected: "take" },
      { input: "This number looks wrong for the Tsar Bomba.", expected: "fix" },
      { input: "Overlay compute per dollar alongside weapons.", expected: "compare" },
      { input: "We should reword the headline to be clearer.", expected: "hook" },
      { input: "Humanity spent 2 million years climbing slowly and then hit a vertical wall.", expected: "take" },
      { input: "Plot weapon power vs max human speed.", expected: "compare" },
    ];

    let correct = 0;
    for (const c of cases) {
      const res = buildDeterministicCardChatReply(c.input, ctx);
      if (res.action?.type === c.expected) correct += 1;
    }
    expect(correct).toBeGreaterThanOrEqual(9);
  });

  it("grounds missing years cleanly ('That's not in this curve's data') and offers a fix action", () => {
    const ctx = buildWeaponsContext();
    const res = buildDeterministicCardChatReply("What happened in 1776?", ctx);
    expect(res.reply).toContain("That's not in this curve's data");
    expect(res.action?.type).toBe("fix");
  });

  it("never outputs a number absent from the card's verified data and enforces 8/day per-card limits", async () => {
    const ctx = buildWeaponsContext();
    const sampleInputs = [
      "Why the jump in 1945?",
      "What happened in 1776?",
      "This curve makes me think we need stronger treaties.",
      "Compare with Global Energy",
    ];
    for (const text of sampleInputs) {
      const res = buildDeterministicCardChatReply(text, ctx);
      expect(findUnverifiedNumbersInReply(res.reply, ctx)).toEqual([]);
      expect(res.reply.split(/\s+/).length).toBeLessThanOrEqual(80);
    }

    // Verify 8 messages/card/day cap triggers fallbackActions on 9th message
    for (let i = 0; i < 8; i++) {
      const turn = await handleCardChatTurn({
        ip: "198.51.100.7",
        deviceId: "dev_chat_1",
        cardKey: "weapons",
        messages: [{ role: "user", text: "Why the jump in 1945?" }],
        cardContext: ctx,
      });
      expect(turn.rateLimited).toBeFalsy();
    }
    const ninth = await handleCardChatTurn({
      ip: "198.51.100.7",
      deviceId: "dev_chat_1",
      cardKey: "weapons",
      messages: [{ role: "user", text: "Why the jump in 1945?" }],
      cardContext: ctx,
    });
    expect(ninth.rateLimited).toBe(true);
    expect(ninth.fallbackActions).toBe(true);
  });
});
