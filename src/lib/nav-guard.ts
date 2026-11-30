import { router } from "expo-router";

/**
 * Duplicate-tap guard for navigation (john's phone test, 30 Nov 2026).
 *
 * Tapping a row or button twice before the next screen appears pushed the
 * same screen twice, so Back then seemed to "do nothing" or needed two
 * presses. useRouter() hands every screen the SAME `router` object, so this
 * wraps its push / navigate / replace once, at app start, instead of guarding
 * hundreds of call sites:
 *
 *   - the same destination again within SAME_HREF_MS is dropped;
 *   - Back pressed again within BACK_MS is dropped (one press, one screen).
 *
 * A different destination always goes through, so a flow that closes one
 * screen and opens another in the same tap is unaffected.
 */

const SAME_HREF_MS = 900;
const BACK_MS = 400;

let installed = false;

function keyOf(href: unknown): string {
  try {
    return typeof href === "string" ? href : JSON.stringify(href);
  } catch {
    return String(href);
  }
}

export function installNavGuard(): void {
  if (installed) return;
  installed = true;

  const r = router as unknown as Record<string, (...args: unknown[]) => unknown>;
  let lastKey = "";
  let lastAt = 0;

  for (const name of ["push", "navigate", "replace"] as const) {
    const original = r[name];
    if (typeof original !== "function") continue;
    r[name] = (...args: unknown[]) => {
      const key = `${keyOf(args[0])}`;
      const now = Date.now();
      if (key === lastKey && now - lastAt < SAME_HREF_MS) return undefined;
      lastKey = key;
      lastAt = now;
      return original(...args);
    };
  }

  const back = r.back;
  if (typeof back === "function") {
    let backAt = 0;
    r.back = (...args: unknown[]) => {
      const now = Date.now();
      if (now - backAt < BACK_MS) return undefined;
      backAt = now;
      // Going back is new ground: the same screen may be opened again at once.
      lastKey = "";
      return back(...args);
    };
  }
}
