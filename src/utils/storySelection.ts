import {
  getStoryPresetById,
  STORY_PRESETS,
  type StoryPreset,
} from "../data/stories";
import type { PublicRankedItem } from "./cardMetrics";

export const SEEN_STORIES_STORAGE_KEY = "hc_seen_stories_v2";
export const LAST_STORY_STORAGE_KEY = "hc_last_story_v1";
export const NEW_STORY_WINDOW_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
export const SEEN_DWELL_THRESHOLD_MS = 3000; // 3 seconds on screen

/**
 * Deterministic Mulberry32 PRNG so tests and Playwright can fix the seed cleanly.
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function isStoryNew(
  story: Pick<StoryPreset, "addedAt"> | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!story?.addedAt) return false;
  const added = Date.parse(story.addedAt);
  if (!Number.isFinite(added)) return false;
  const age = nowMs - added;
  return age >= -86_400_000 && age <= NEW_STORY_WINDOW_MS;
}

export function readSeenStoryMap(
  storage?: Pick<Storage, "getItem"> | null
): Record<string, number> {
  const s =
    storage !== undefined
      ? storage
      : typeof window !== "undefined"
        ? window.localStorage
        : null;
  if (!s) return {};
  try {
    const raw = s.getItem(SEEN_STORIES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      const out: Record<string, number> = {};
      for (const id of parsed) {
        if (typeof id === "string") out[id] = Date.now();
      }
      return out;
    }
    if (parsed && typeof parsed === "object") {
      const out: Record<string, number> = {};
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
      }
      return out;
    }
  } catch {
    // Ignore storage errors
  }
  return {};
}

export function markStorySeen(
  storyId: string,
  nowMs = Date.now(),
  storage?: Pick<Storage, "getItem" | "setItem"> | null
): Record<string, number> {
  const s =
    storage !== undefined
      ? storage
      : typeof window !== "undefined"
        ? window.localStorage
        : null;
  const map = readSeenStoryMap(s);
  map[storyId] = nowMs;
  try {
    s?.setItem(SEEN_STORIES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore private browsing errors
  }
  return map;
}

export function readLastStoryId(
  storage?: Pick<Storage, "getItem"> | null
): string | null {
  const s =
    storage !== undefined
      ? storage
      : typeof window !== "undefined"
        ? window.localStorage
        : null;
  if (!s) return null;
  try {
    const raw = s.getItem(LAST_STORY_STORAGE_KEY)?.trim();
    return raw || null;
  } catch {
    return null;
  }
}

export function saveLastStoryId(
  storyId: string,
  storage?: Pick<Storage, "setItem"> | null
) {
  const s =
    storage !== undefined
      ? storage
      : typeof window !== "undefined"
        ? window.localStorage
        : null;
  try {
    s?.setItem(LAST_STORY_STORAGE_KEY, storyId);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Finds the admin-picked Curve of the Week (pinned + rank 1, same rule as AdminStoriesModal),
 * falling back to Weapons when none is set.
 */
export function resolveFeaturedStory(
  presets: readonly StoryPreset[],
  rankedCards?: readonly PublicRankedItem[]
): StoryPreset {
  const fallback =
    presets.find((s) => s.id === "weapons") ??
    getStoryPresetById("weapons") ??
    presets[0];

  if (rankedCards && rankedCards.length > 0) {
    const cotw = rankedCards.find((r) => r.pinned && r.rank === 1);
    if (cotw) {
      const matched = presets.find((s) => s.id === cotw.id);
      if (matched) return matched;
    }
  }
  return fallback;
}

function orderByRanking(
  presets: readonly StoryPreset[],
  rankedCards?: readonly PublicRankedItem[]
): StoryPreset[] {
  if (!rankedCards || rankedCards.length === 0) {
    return [...presets].sort((a, b) => a.order - b.order);
  }
  const rankMap = new Map<string, number>();
  rankedCards.forEach((r) => rankMap.set(r.id, r.rank));
  return [...presets].sort((a, b) => {
    const ra = rankMap.get(a.id) ?? 1000 + a.order;
    const rb = rankMap.get(b.id) ?? 1000 + b.order;
    return ra - rb;
  });
}

function pickWeightedByRank(
  candidates: readonly StoryPreset[],
  rng: () => number
): StoryPreset {
  if (candidates.length <= 1) return candidates[0];
  // Higher-ranked stories (earlier index) carry more weight
  const weights = candidates.map((_, idx) => 1 / Math.pow(idx + 1, 0.85));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.max(0, Math.min(0.999999, rng())) * total;
  for (let i = 0; i < candidates.length; i++) {
    r -= weights[i];
    if (r <= 0) return candidates[i];
  }
  return candidates[candidates.length - 1];
}

/**
 * Lightly shuffles a ranking-ordered list by jittering each item's rank slightly
 * so higher-ranked stories stay near the front without feeling robotic.
 */
function lightlyShuffleRanked(
  ordered: readonly StoryPreset[],
  rng: () => number
): StoryPreset[] {
  return ordered
    .map((story, idx) => ({ story, score: idx + (rng() - 0.5) * 2.2 }))
    .sort((a, b) => a.score - b.score)
    .map((x) => x.story);
}

export interface SessionStoryPlan {
  openingStory: StoryPreset;
  carouselOrder: StoryPreset[];
  continueStory: StoryPreset | null;
  situation: "direct_link" | "first_visit" | "returning_unseen" | "returning_all_seen";
}

/**
 * WP14.2: Deterministic story opener + carousel ordering for every visitor situation:
 * - Direct link `/s/<slug>`: opens that story; carousel puts unseen first, then rest.
 * - First visit to `/`: opens featured story (Curve of the Week, or Weapons); carousel in ranking order.
 * - Returning visit with unseen stories: weighted random unseen opener (never jumps back to last story);
 *   carousel puts lightly-shuffled unseen first, then seen.
 * - Returning visitor who has seen everything: featured story if new to them, else weighted random;
 *   lightly-shuffled ranking order.
 */
export function selectSessionStories(params: {
  presets?: readonly StoryPreset[];
  rankedCards?: readonly PublicRankedItem[];
  directSlug?: string | null;
  seenMap?: Record<string, number>;
  lastStoryId?: string | null;
  nowMs?: number;
  seed?: number;
}): SessionStoryPlan {
  const presets = params.presets && params.presets.length > 0 ? params.presets : STORY_PRESETS;
  const nowMs = params.nowMs ?? Date.now();
  const seenMap = params.seenMap ?? {};
  const rng =
    typeof params.seed === "number"
      ? createSeededRng(params.seed)
      : Math.random;

  const ranked = orderByRanking(presets, params.rankedCards);
  const featured = resolveFeaturedStory(ranked, params.rankedCards);

  const isEffectivelySeen = (story: StoryPreset): boolean => {
    const seenAt = seenMap[story.id];
    if (typeof seenAt !== "number") return false;
    // New stories (added within 14 days) count as unseen until seen after addedAt
    if (isStoryNew(story, nowMs) && story.addedAt) {
      const addedMs = Date.parse(story.addedAt);
      if (Number.isFinite(addedMs) && seenAt < addedMs) return false;
    }
    return true;
  };

  const hasVisitedBefore = Object.keys(seenMap).length > 0 || Boolean(params.lastStoryId);
  const unseen = ranked.filter((s) => !isEffectivelySeen(s));
  const seen = ranked.filter((s) => isEffectivelySeen(s));

  const lastStory =
    params.lastStoryId
      ? ranked.find((s) => s.id === params.lastStoryId) ?? null
      : null;

  // 1. Direct story link `/s/<slug>`
  if (params.directSlug) {
    const slugLower = params.directSlug.toLowerCase();
    const direct = ranked.find((s) => s.id === slugLower);
    if (direct) {
      const restUnseen = unseen.filter((s) => s.id !== direct.id);
      const restSeen = seen.filter((s) => s.id !== direct.id);
      return {
        openingStory: direct,
        carouselOrder: [direct, ...restUnseen, ...restSeen],
        continueStory: lastStory && lastStory.id !== direct.id ? lastStory : null,
        situation: "direct_link",
      };
    }
  }

  // 2. First visit to `/`
  if (!hasVisitedBefore) {
    const rest = ranked.filter((s) => s.id !== featured.id);
    return {
      openingStory: featured,
      carouselOrder: [featured, ...rest],
      continueStory: null,
      situation: "first_visit",
    };
  }

  // 3. Returning visit with unseen stories remaining
  if (unseen.length > 0) {
    const pool =
      unseen.length > 1 && lastStory
        ? unseen.filter((s) => s.id !== lastStory.id)
        : unseen;
    const picked = pickWeightedByRank(pool.length > 0 ? pool : unseen, rng);
    const restUnseen = lightlyShuffleRanked(
      unseen.filter((s) => s.id !== picked.id),
      rng
    );
    const restSeen = seen.filter((s) => s.id !== picked.id);
    return {
      openingStory: picked,
      carouselOrder: [picked, ...restUnseen, ...restSeen],
      continueStory: lastStory && lastStory.id !== picked.id ? lastStory : null,
      situation: "returning_unseen",
    };
  }

  // 4. Returning visitor who has seen everything
  const featuredIsNewToThem = !isEffectivelySeen(featured);
  let picked: StoryPreset;
  if (featuredIsNewToThem) {
    picked = featured;
  } else {
    const pool =
      ranked.length > 1 && lastStory
        ? ranked.filter((s) => s.id !== lastStory.id)
        : ranked;
    picked = pickWeightedByRank(pool, rng);
  }
  const rest = lightlyShuffleRanked(
    ranked.filter((s) => s.id !== picked.id),
    rng
  );
  return {
    openingStory: picked,
    carouselOrder: [picked, ...rest],
    continueStory: lastStory && lastStory.id !== picked.id ? lastStory : null,
    situation: "returning_all_seen",
  };
}
