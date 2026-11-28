import type { SavedCard, Story } from "../types/trend";

export const SAVED_CARDS_STORAGE_KEY = "hucurve_saved_cards_v1";
const MAX_SAVED_CARDS = 25;

export function loadSavedCards(): SavedCard[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SAVED_CARDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedCard =>
        Boolean(
          item &&
            typeof item === "object" &&
            typeof item.id === "string" &&
            item.story &&
            Array.isArray(item.story.trendIds)
        )
    );
  } catch {
    return [];
  }
}

export function persistSavedCards(cards: SavedCard[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      SAVED_CARDS_STORAGE_KEY,
      JSON.stringify(cards.slice(0, MAX_SAVED_CARDS))
    );
  } catch {
    // Ignore quota or private-mode errors
  }
}

export function saveCardDraft(
  story: Story,
  existing: SavedCard[] = loadSavedCards()
): SavedCard[] {
  const draftId = `card_${story.id}_${story.hook.slice(0, 18).replace(/\W+/g, "")}`;
  const entry: SavedCard = {
    id: draftId,
    savedAt: new Date().toISOString(),
    story: {
      ...story,
      presetId: undefined,
    },
  };
  const next = [entry, ...existing.filter((c) => c.id !== draftId)].slice(
    0,
    MAX_SAVED_CARDS
  );
  persistSavedCards(next);
  return next;
}

export function deleteSavedCard(
  id: string,
  existing: SavedCard[] = loadSavedCards()
): SavedCard[] {
  const next = existing.filter((c) => c.id !== id);
  persistSavedCards(next);
  return next;
}
