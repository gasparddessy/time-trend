import type { Story, Trend } from "../types/trend";
import { formatGrowthMultiplier } from "./storyCardRenderer";

export type HookStyle = "shocking" | "optimistic" | "contrarian";

export interface HookStyleVariants {
  shocking: string;
  optimistic: string;
  contrarian: string;
}

/**
 * Generates three strictly data-grounded hook styles (Shocking, Optimistic, Contrarian)
 * for any active story so users can A/B pick their favorite angle before sharing.
 */
export function buildHookStyleVariants(
  story: Story,
  activeTrends: Trend[]
): HookStyleVariants {
  if (activeTrends.length === 0) {
    return {
      shocking: story.hook,
      optimistic: story.hook,
      contrarian: story.hook,
    };
  }

  // Preset-tuned grounded variants for the curated first set
  switch (story.presetId) {
    case "speed":
      return {
        shocking:
          "We moved at 5 km/h for 2 million years — then jumped to 39,897 km/h in one century.",
        optimistic:
          "For almost all of history we moved at walking pace. Today, 8,000× faster.",
        contrarian:
          "On a normal chart, horses and steam trains look flat. On a fair log scale, 1961 explodes.",
      };
    case "livestock_people":
      return {
        shocking:
          "There are now 4 farm animals for every human on Earth (36 billion vs. 8.2 billion).",
        optimistic:
          "Humanity scaled from 10k herds to 36 billion farm animals alongside 8.2 billion people.",
        contrarian:
          "Most people guess humans dominate land vertebrates — domesticated animals outnumber us 4:1.",
      };
    case "weapons":
      return {
        shocking:
          "Weapons got 25× stronger in 2 million years. Then 3,000× in one summer.",
        optimistic:
          "Single-weapon yield hit its ceiling in 1961 while global population kept climbing to 8.2B.",
        contrarian:
          "Normal timelines hide 2 million years of weapons in a flat line. 1945 changed the scale itself.",
      };
    case "reach":
      return {
        shocking:
          "After 2 million years on the ground, humanity reached 25 billion km away in one lifetime.",
        optimistic:
          "From a 2-metre throw to 25 billion km away.",
        contrarian:
          "The Great Pyramid held humanity's reach record for 3,800 years. Then space broke the chart.",
      };
    case "energy":
      return {
        shocking:
          "Your hour of work buys 80 million× more light than a Paleolithic campfire.",
        optimistic:
          "From campfires to LEDs, artificial light got 80 million× cheaper per hour of work.",
        contrarian:
          "We rarely notice lighting costs — yet light is one of the steepest efficiency leaps in history (×80M).",
      };
    case "great_acceleration":
      return {
        shocking:
          "Almost everything here happened in the last 0.01% of history.",
        optimistic:
          "Since 1800, global GDP expanded 145× while energy reached 20 terawatts.",
        contrarian:
          "We call 1800 'history', yet on a 2-million-year scale it is barely the final pixel.",
      };
  }

  // Deterministic grounded variants for any custom combination
  const primary = activeTrends[0];
  const first = primary.points[0];
  const last = primary.points[primary.points.length - 1];
  const mult = formatGrowthMultiplier(first.value, last.value);

  return {
    shocking: `${primary.name} jumped ${mult} from ${first.timeLabel} to today.`,
    optimistic: `From ${first.timeLabel} to today, ${primary.name} multiplied ${mult} on one fair scale.`,
    contrarian: `Normal charts flatten ${primary.name} — on a fair log scale, every ${mult} leap shows.`,
  };
}
