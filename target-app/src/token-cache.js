export const DEFAULT_SKEW_MS = 250;

export function isEntryValid(entry, nowMs, skewMs = DEFAULT_SKEW_MS) {
  if (!entry || typeof entry.expiresAt !== 'number') {
    return false;
  }
  return nowMs <= entry.expiresAt + skewMs;
}
