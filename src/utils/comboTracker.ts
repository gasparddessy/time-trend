import type { AxisMode, TimeWindowId } from "../types/trend";
import { trackEvent } from "./analytics";

export type ClientComboEvent = "view" | "explore" | "studio" | "share";

const sentSessionEvents = new Set<string>();

export function buildClientComboKey(
  trendIds: readonly string[],
  timeWindow: TimeWindowId,
  yMode: AxisMode
): string {
  const sorted = [...new Set(trendIds.map((s) => s.trim()).filter(Boolean))].sort();
  return `${sorted.join("+")}|${timeWindow}|${yMode}`;
}

/**
 * Sends at most one event per (comboKey, eventType) per browser session to POST /api/combo.
 */
export function recordComboClientEvent(params: {
  trendIds: readonly string[];
  timeWindow: TimeWindowId;
  yMode: AxisMode;
  event: ClientComboEvent;
  storyId?: string;
}): boolean {
  if (typeof window === "undefined" || params.trendIds.length === 0) {
    return false;
  }
  const comboKey = buildClientComboKey(
    params.trendIds,
    params.timeWindow,
    params.yMode
  );
  const dedupeKey = `${comboKey}::${params.event}`;
  if (sentSessionEvents.has(dedupeKey)) {
    return false;
  }
  sentSessionEvents.add(dedupeKey);

  trackEvent("combo_recorded", {
    event: params.event,
    comboKey,
    storyId: params.storyId || comboKey,
  });

  fetch("/api/combo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    keepalive: true,
    body: JSON.stringify({
      trendIds: params.trendIds,
      timeWindow: params.timeWindow,
      yMode: params.yMode,
      event: params.event,
      storyId: params.storyId,
    }),
  }).catch(() => {
    // Non-blocking telemetry
  });

  return true;
}

/** Reset session cache (used by unit tests) */
export function resetComboSessionCache() {
  sentSessionEvents.clear();
}
