import {
  getStoryPresetById,
  OPENING_ROTATION_STORIES,
  type StoryPreset,
  type StoryPresetId,
} from "../data/stories";

export const OPENING_STORY_STORAGE_KEY = "hucurve_opening_story_v1";

export interface OpeningStoryAssignment {
  preset: StoryPreset;
  isNewAssignment: boolean;
}

/**
 * 2-week first-story rotation test:
 * Assigns each new visitor one of the visible stories in positions 1–5 at random
 * and remembers it per browser via localStorage.
 * Shared links without a story id always fall back to Weapons instead of calling this.
 */
export function resolveOpeningRotationStory(options?: {
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
  random?: () => number;
}): OpeningStoryAssignment {
  const storage =
    options?.storage !== undefined
      ? options.storage
      : typeof window !== "undefined"
        ? window.localStorage
        : null;
  const random = options?.random ?? Math.random;

  const pool = OPENING_ROTATION_STORIES;
  const fallback = getStoryPresetById("weapons") ?? pool[0];

  if (pool.length === 0) {
    return { preset: fallback, isNewAssignment: false };
  }

  try {
    const saved = storage?.getItem(OPENING_STORY_STORAGE_KEY);
    if (saved) {
      const existing = pool.find((s) => s.id === (saved as StoryPresetId));
      if (existing) {
        return { preset: existing, isNewAssignment: false };
      }
    }
  } catch {
    // Private browsing or blocked storage
  }

  const idx = Math.min(pool.length - 1, Math.floor(Math.max(0, random()) * pool.length));
  const picked = pool[idx] ?? fallback;

  try {
    storage?.setItem(OPENING_STORY_STORAGE_KEY, picked.id);
  } catch {
    // Ignore storage errors
  }

  return { preset: picked, isNewAssignment: true };
}
