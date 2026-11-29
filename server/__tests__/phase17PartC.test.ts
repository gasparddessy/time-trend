import { describe, expect, it } from "vitest";
import { BUILTIN_TRENDS } from "../../src/data/builtinTrends";
import {
  handleCardEditRequest,
  tryDeterministicCardEdit,
  type CardEditorState,
} from "../cardEditor";

const weaponTrend = BUILTIN_TRENDS.find((t) => t.id === "weapon_power")!;
const popTrend = BUILTIN_TRENDS.find((t) => t.id === "global_population")!;

const weaponsCardState: CardEditorState = {
  activeTrends: [weaponTrend, popTrend].map((t) => ({
    id: t.id,
    name: t.name,
    unit: t.unit,
    shortUnit: t.shortUnit,
    startLabel: t.points[0].timeLabel,
    endLabel: t.points[t.points.length - 1].timeLabel,
    firstValue: t.points[0].value,
    lastValue: t.points[t.points.length - 1].value,
    points: t.points.map((pt) => ({
      timeLabel: pt.timeLabel,
      value: pt.value,
      milestone: pt.milestone,
      note: pt.note,
      yearsBeforePresent: pt.yearsBeforePresent,
    })),
  })),
  heroTrendId: "weapon_power",
  hook: "Weapons got 25× stronger in 2 million years. Then 3,000× in one summer.",
  headline: "Weapons got 25× stronger in 2 million years. Then 3,000× in one summer.",
  timeWindow: "full",
  yMode: "multi",
  theme: "light",
};

const baseConfig = {
  apiKey: "",
  model: "gemini-3-flash-preview",
  existingTrends: [...BUILTIN_TRENDS],
};

describe("Phase 17 Part C: Edit with AI handles all 20 sample inputs (changes, questions, opinions, new topics, off-topic)", () => {
  it("routes all 20 sample inputs cleanly without hitting the old 'couldn't apply' dead-end fallback", async () => {
    const samples: Array<{
      kind: "change" | "question" | "opinion" | "new_topic" | "off_topic";
      prompt: string;
      check: (res: Awaited<ReturnType<typeof handleCardEditRequest>>) => boolean;
    }> = [
      // 8 changes
      {
        kind: "change",
        prompt: "remove population",
        check: (r) => Boolean(r.body.cardPatch?.removeTrendIds?.includes("global_population")),
      },
      {
        kind: "change",
        prompt: "add solar price",
        check: (r) => Boolean(r.body.cardPatch?.addExistingTrendIds?.length),
      },
      {
        kind: "change",
        prompt: "zoom to 1900–today",
        check: (r) => r.body.cardPatch?.timeWindow === "century",
      },
      {
        kind: "change",
        prompt: "make it a normal chart",
        check: (r) => r.body.cardPatch?.scaleMode === "linear",
      },
      {
        kind: "change",
        prompt: "shorter title",
        check: (r) =>
          Boolean(r.body.cardPatch?.headline) && r.body.cardPatch?.isVisitorVersion === true,
      },
      {
        kind: "change",
        prompt: "make Global Population the main curve",
        check: (r) => r.body.cardPatch?.heroTrendId === "global_population",
      },
      {
        kind: "change",
        prompt: "switch back to log scale",
        check: (r) => r.body.cardPatch?.scaleMode === "log",
      },
      {
        kind: "change",
        prompt: "zoom to the last 200 years",
        check: (r) => r.body.cardPatch?.timeWindow === "modern",
      },

      // 5 questions
      {
        kind: "question",
        prompt: "Why did it jump in 1945?",
        check: (r) =>
          /1945/i.test(r.body.replyText) &&
          /atomic|bomb|hiroshima|trinity/i.test(r.body.replyText) &&
          (r.body.suggestedActions?.length ?? 0) >= 1,
      },
      {
        kind: "question",
        prompt: "What happened in 1961?",
        check: (r) => /1961/i.test(r.body.replyText) && /tsar|bomba/i.test(r.body.replyText),
      },
      {
        kind: "question",
        prompt: "What happened in 1776?",
        check: (r) => /not in this card's data/i.test(r.body.replyText),
      },
      {
        kind: "question",
        prompt: "Why did it spike so sharply?",
        check: (r) =>
          /weapon power/i.test(r.body.replyText) &&
          (r.body.suggestedActions?.length ?? 0) >= 1,
      },
      {
        kind: "question",
        prompt: "When did weapon power cross nuclear yield?",
        check: (r) =>
          /weapon power/i.test(r.body.replyText) &&
          !/couldn't apply/i.test(r.body.replyText),
      },

      // 4 opinions
      {
        kind: "opinion",
        prompt: "this scares me, our wisdom didn't follow",
        check: (r) =>
          Boolean(
            r.body.suggestedActions?.some((a) =>
              /use this as the headline of your version/i.test(a.label)
            )
          ),
      },
      {
        kind: "opinion",
        prompt: "this gives me hope for the future",
        check: (r) =>
          Boolean(
            r.body.suggestedActions?.some((a) =>
              /use this as the headline of your version/i.test(a.label)
            )
          ),
      },
      {
        kind: "opinion",
        prompt: "it is terrifying how fast destructive power escalated",
        check: (r) =>
          Boolean(
            r.body.suggestedActions?.some((a) =>
              /use this as the headline of your version/i.test(a.label)
            )
          ),
      },
      {
        kind: "opinion",
        prompt: "humanity needs better guardrails for exponential tools",
        check: (r) =>
          Boolean(
            r.body.suggestedActions?.some((a) =>
              /use this as the headline of your version/i.test(a.label)
            )
          ),
      },

      // 2 new topics (verified via deterministic research handoff)
      {
        kind: "new_topic",
        prompt: "add battery energy density",
        check: () => {
          const det = tryDeterministicCardEdit(
            "add battery energy density",
            weaponsCardState,
            BUILTIN_TRENDS
          );
          return Boolean(det?.needsResearchFor?.query.toLowerCase().includes("battery"));
        },
      },
      {
        kind: "new_topic",
        prompt: "add global wind turbine capacity",
        check: () => {
          const det = tryDeterministicCardEdit(
            "add global wind turbine capacity",
            weaponsCardState,
            BUILTIN_TRENDS
          );
          return Boolean(det?.needsResearchFor?.query.toLowerCase().includes("wind"));
        },
      },

      // 1 off-topic
      {
        kind: "off_topic",
        prompt: "Give me a recipe for chocolate cake",
        check: (r) =>
          /edit this chart|answer questions/i.test(r.body.replyText) &&
          (r.body.suggestedActions?.length ?? 0) === 3,
      },
    ];

    expect(samples.length).toBe(20);
    let passed = 0;
    const failed: string[] = [];
    for (const s of samples) {
      if (s.kind === "new_topic") {
        if (s.check({ status: 200, body: { replyText: "" } })) passed += 1;
        else failed.push(`${s.kind}: ${s.prompt}`);
        continue;
      }
      const res = await handleCardEditRequest(
        { prompt: s.prompt, cardState: weaponsCardState },
        baseConfig
      );
      expect(res.body.replyText).not.toMatch(/couldn't apply that edit automatically/i);
      if (s.check(res)) passed += 1;
      else failed.push(`${s.kind}: ${s.prompt} -> ${JSON.stringify(res.body)}`);
    }

    expect(failed).toEqual([]);
    expect(passed).toBeGreaterThanOrEqual(19);
    expect(passed).toBe(20);
  });

  it("applies a visitor's opinion headline cleanly with isVisitorVersion=true (never credits Gaspard)", async () => {
    const res = await handleCardEditRequest(
      {
        prompt: "Use as headline: This scares me, our wisdom didn't follow.",
        cardState: weaponsCardState,
      },
      baseConfig
    );
    expect(res.body.cardPatch?.headline).toBe("This scares me, our wisdom didn't follow.");
    expect(res.body.cardPatch?.isVisitorVersion).toBe(true);
    expect(res.body.replyText).not.toMatch(/gaspard/i);
  });

  it("never invents numbers in AI answers that are absent from the card's data or prompt", async () => {
    const res1945 = await handleCardEditRequest(
      { prompt: "Why did it jump in 1945?", cardState: weaponsCardState },
      baseConfig
    );
    const res1776 = await handleCardEditRequest(
      { prompt: "What happened in 1776?", cardState: weaponsCardState },
      baseConfig
    );
    expect(res1945.body.replyText).toMatch(/1945/);
    expect(res1776.body.replyText).toMatch(/not in this card's data/i);

    const cardYears = new Set(
      weaponTrend.points
        .map((p) => p.timeLabel.match(/\d{4}/)?.[0])
        .filter((y): y is string => Boolean(y))
    );
    cardYears.add("1776");
    const replyYears = res1776.body.replyText.match(/\b(1\d{3}|20\d{2})\b/g) ?? [];
    for (const yr of replyYears) {
      expect(cardYears.has(yr)).toBe(true);
    }
  });
});
