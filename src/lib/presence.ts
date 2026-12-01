/**
 * Online dots and "Active now" (1 Dec 2026). The server sends `lastSeenAt`,
 * restamped at most once a minute while the person uses the app; the labels
 * are decided here, in one place.
 */

/** Seen within this long reads as online: the green dot and "Active now". */
export const ONLINE_WINDOW_MS = 5 * 60_000;

/** Past this, nothing is said at all: "Active 3 weeks ago" helps nobody. */
const LABEL_LIMIT_MS = 7 * 24 * 60 * 60_000;

export function isOnline(lastSeenAt: string | null | undefined, now = Date.now()): boolean {
  if (!lastSeenAt) return false;
  const t = Date.parse(lastSeenAt);
  return Number.isFinite(t) && now - t <= ONLINE_WINDOW_MS;
}

/** "Active now", "Active 12m ago", "Active 3h ago", "Active yesterday", "Active 4d ago", or null. */
export function activeLabel(lastSeenAt: string | null | undefined, now = Date.now()): string | null {
  if (!lastSeenAt) return null;
  const t = Date.parse(lastSeenAt);
  if (!Number.isFinite(t)) return null;
  const ago = Math.max(0, now - t);
  if (ago <= ONLINE_WINDOW_MS) return "Active now";
  if (ago > LABEL_LIMIT_MS) return null;
  const min = Math.floor(ago / 60_000);
  if (min < 60) return `Active ${min}m ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `Active ${h}h ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? "Active yesterday" : `Active ${d}d ago`;
}
