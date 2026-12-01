import { useSyncExternalStore } from "react";

import type { HelperMatch } from "./match";

/**
 * The search helper's conversation, shared by every screen that shows the
 * button (Home and Marketplace).
 *
 * A chat, not one question at a time (john, 30 Nov 2026: picking a new
 * suggestion replaced the one before, so it didn't feel like a chat). Each
 * turn keeps what was typed and what the helper made of it (after any chips
 * the person removed), oldest first, the last MAX_TURNS of them. Reopening the
 * sheet on either screen shows the whole thread again.
 *
 * Module state, not React context: mounting a provider would mean editing the
 * (app) layout, and this is small enough not to need one. In memory only --
 * gone on a restart, which is the right lifetime for a search. `owner` stops
 * one account's chat from greeting the next person to sign in on the same
 * phone.
 */

export interface HelperTurn {
  id: number;
  text: string;
  match: HelperMatch;
}

export interface HelperState {
  owner: string | null;
  turns: HelperTurn[];
}

export const MAX_TURNS = 12;

const EMPTY: HelperState = { owner: null, turns: [] };

let state: HelperState = EMPTY;
let nextId = 1;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

/** Adds a turn to the chat (starting a new chat if the owner changed). */
export function addHelperTurn(owner: string | null, text: string, match: HelperMatch) {
  const turns = state.owner === owner ? state.turns : [];
  state = { owner, turns: [...turns, { id: nextId++, text, match }].slice(-MAX_TURNS) };
  emit();
}

/** Replaces one turn's match, after a chip was removed from it. */
export function updateHelperTurn(id: number, match: HelperMatch) {
  state = { ...state, turns: state.turns.map((t) => (t.id === id ? { ...t, match } : t)) };
  emit();
}

/** Empties the chat. */
export function clearHelperChat(owner: string | null) {
  state = { owner, turns: [] };
  emit();
}

/** The chat, or an empty one if it belonged to somebody else. */
export function useHelperState(viewerId: string | null): HelperState {
  const current = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
  return current.owner === viewerId ? current : { ...EMPTY, owner: viewerId };
}
