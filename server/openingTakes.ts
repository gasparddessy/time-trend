import type { CommunityTake } from "./takesEngine.js";

export interface OpeningTakeSeed {
  id: string;
  cardKey: string;
  text: string;
  authorName: string;
  authorHandle: string;
  stance: "optimistic" | "worried" | "contrarian" | "neutral";
  dataChecked: boolean;
  featuredInCarousel: boolean;
}

/**
 * Approved opening takes seeded across all 8 curated Humanity Curve stories.
 * Weapons uses Gaspard's exact mockup wording from docs/design/v2-story.png.
 */
export const OPENING_TAKES: readonly OpeningTakeSeed[] = [
  {
    id: "opening_weapons",
    cardKey: "weapons",
    text: "For 2 million years our weapons barely changed. One summer changed everything.",
    authorName: "Gaspard Dessy",
    authorHandle: "GaspardBelgium",
    stance: "worried",
    dataChecked: true,
    featuredInCarousel: true,
  },
  {
    id: "opening_information",
    cardKey: "information",
    text: "Population grew steadily, then stored knowledge went vertical. Scarcity moved from facts to attention.",
    authorName: "Gaspard Dessy",
    authorHandle: "GaspardBelgium",
    stance: "optimistic",
    dataChecked: false,
    featuredInCarousel: true,
  },
  {
    id: "opening_reach",
    cardKey: "reach",
    text: "For 2 million years our reach was a thrown stone. Now a human-made probe is 25 billion km out in interstellar space.",
    authorName: "Gaspard Dessy",
    authorHandle: "GaspardBelgium",
    stance: "optimistic",
    dataChecked: true,
    featuredInCarousel: true,
  },
  {
    id: "opening_energy",
    cardKey: "energy",
    text: "Your hour of work buys 80 million× more light than a stone-age campfire. Few charts show rising living standards this clearly.",
    authorName: "Gaspard Dessy",
    authorHandle: "GaspardBelgium",
    stance: "optimistic",
    dataChecked: true,
    featuredInCarousel: true,
  },
  {
    id: "opening_great_acceleration",
    cardKey: "great_acceleration",
    text: "Almost every material gain we take for granted arrived in the last 0.01% of human history.",
    authorName: "Gaspard Dessy",
    authorHandle: "GaspardBelgium",
    stance: "contrarian",
    dataChecked: true,
    featuredInCarousel: false,
  },
  {
    id: "opening_livestock_people",
    cardKey: "livestock_people",
    text: "Four farm animals for every human on Earth — the quietest revolution in how we reshape the biosphere.",
    authorName: "Gaspard Dessy",
    authorHandle: "GaspardBelgium",
    stance: "worried",
    dataChecked: false,
    featuredInCarousel: false,
  },
  {
    id: "opening_speed",
    cardKey: "speed",
    text: "We spent almost all of history at walking pace, then jumped 8,000× in a single century.",
    authorName: "Gaspard Dessy",
    authorHandle: "GaspardBelgium",
    stance: "optimistic",
    dataChecked: true,
    featuredInCarousel: false,
  },
  {
    id: "opening_compute",
    cardKey: "compute",
    text: "A dollar buys about 10²² times more computing than in 1890. No human tool has ever compounded this fast.",
    authorName: "Gaspard Dessy",
    authorHandle: "GaspardBelgium",
    stance: "optimistic",
    dataChecked: true,
    featuredInCarousel: true,
  },
];

export function toCommunityTake(seed: OpeningTakeSeed): CommunityTake {
  return {
    id: seed.id,
    cardKey: seed.cardKey,
    text: seed.text,
    authorName: seed.authorName,
    authorHandle: seed.authorHandle,
    stance: seed.stance,
    dataChecked: seed.dataChecked,
    likes: 0,
    status: "published",
    featuredInCarousel: seed.featuredInCarousel,
    createdAt: "2026-11-29T00:00:00.000Z",
  };
}
