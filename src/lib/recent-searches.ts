import { File, Paths } from "expo-file-system";
import { useSyncExternalStore } from "react";

import { currentSession } from "../api/client";

/**
 * The top-bar search's "Recent" list (board 1c): what you searched for, and
 * the people, shops and hubs you opened from a search. On this phone only,
 * one small JSON file, per account (a different account signing in on the
 * same phone sees an empty list, never somebody else's).
 */
export type RecentEntry =
  | { kind: "query"; label: string }
  | { kind: "user"; id: string; label: string; sub: string; avatar: string | null; shop: boolean }
  | { kind: "hub"; id: string; label: string; sub: string };

const FILE_NAME = "recent-searches.v1.json";
const MAX = 12;

interface Stored {
  version: 1;
  userId: string;
  entries: RecentEntry[];
}

let cache: { userId: string; entries: RecentEntry[] } | null = null;
const listeners = new Set<() => void>();

function file(): File {
  return new File(Paths.document, FILE_NAME);
}

function load(userId: string): RecentEntry[] {
  if (cache?.userId === userId) return cache.entries;
  let entries: RecentEntry[] = [];
  try {
    const f = file();
    if (f.exists) {
      const parsed = JSON.parse(f.textSync()) as Partial<Stored>;
      if (parsed.version === 1 && parsed.userId === userId && Array.isArray(parsed.entries)) entries = parsed.entries;
    }
  } catch {
    // Unreadable: start empty. A recent list is a convenience.
  }
  cache = { userId, entries };
  return entries;
}

function save(userId: string, entries: RecentEntry[]) {
  cache = { userId, entries };
  for (const l of listeners) l();
  try {
    const f = file();
    if (!f.exists) f.create({ overwrite: true });
    const stored: Stored = { version: 1, userId, entries };
    f.write(JSON.stringify(stored));
  } catch {
    // Kept in memory for this run; the file catches up on the next write.
  }
}

function keyOf(e: RecentEntry): string {
  return e.kind === "query" ? `q:${e.label.toLowerCase()}` : `${e.kind}:${e.id}`;
}

export function addRecent(entry: RecentEntry) {
  const userId = currentSession()?.user?.id;
  if (!userId) return;
  const k = keyOf(entry);
  save(userId, [entry, ...load(userId).filter((e) => keyOf(e) !== k)].slice(0, MAX));
}

export function removeRecent(entry: RecentEntry) {
  const userId = currentSession()?.user?.id;
  if (!userId) return;
  const k = keyOf(entry);
  save(userId, load(userId).filter((e) => keyOf(e) !== k));
}

export function clearRecent() {
  const userId = currentSession()?.user?.id;
  if (!userId) return;
  save(userId, []);
}

const EMPTY: RecentEntry[] = [];

export function useRecentSearches(): RecentEntry[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => {
      const userId = currentSession()?.user?.id;
      return userId ? load(userId) : EMPTY;
    },
  );
}
