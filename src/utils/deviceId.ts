const DEVICE_ID_STORAGE_KEY = "hc_device_id_v1";
let memoryDeviceId: string | null = null;

function generateDeviceId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `hc_${ts}_${rand}`;
}

/**
 * Returns a stable anonymous device identifier for rate-limiting & dedupe
 * (likes, reactions, reports) without storing personal data.
 */
export function getClientDeviceId(): string {
  if (typeof window === "undefined") {
    if (!memoryDeviceId) memoryDeviceId = generateDeviceId();
    return memoryDeviceId;
  }
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.length >= 6 && existing.length <= 64) {
      return existing;
    }
    const created = generateDeviceId();
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    if (!memoryDeviceId) memoryDeviceId = generateDeviceId();
    return memoryDeviceId;
  }
}
