import { useCallback, useEffect, useState } from "react";
import { Animated, Easing, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * THE FLOATING DOCK'S SHARED STATE (30 Nov 2026, design B2).
 *
 * The dock (src/components/FloatingDock.tsx) floats over the tab screens and
 * hides while the list under it scrolls DOWN, coming back on the first scroll
 * UP. The screens own the lists, the dock is drawn once in (app)/_layout, so
 * the two meet here: a screen reports its scroll with `useDockScroll()`, the
 * dock reads `dockShown` and slides.
 *
 * Module state, not context: there is exactly one dock, and a scroll event
 * should not re-render a provider tree sixty times a second. `dockShown` is an
 * Animated.Value driven on the native thread; `useDockHidden()` is the one
 * React-visible boolean (the dock circle on the left reads it).
 */

/** The dock pill's height (58 since round 2, 30 Nov 2026: 64 read as thick). */
export const DOCK_HEIGHT = 58;
/** Gap between the dock and the bottom of the screen (above the inset). */
export const DOCK_GAP = 14;
/** A scroll step smaller than this is jitter, not a direction. */
const STEP = 6;
/** Within this many points of the top the dock always shows. */
const AT_TOP = 8;

/** 1 when the dock is up, 0 when it has slid away. */
export const dockShown = new Animated.Value(1);

let hidden = false;
let lastY = 0;
const listeners = new Set<(hidden: boolean) => void>();

function setHidden(next: boolean) {
  if (next === hidden) return;
  hidden = next;
  // Away: a quick slide out to the left. Back: a soft spring in from the left,
  // out of the dock circle (john, 30 Nov 2026: "opens side ward").
  if (next) {
    Animated.timing(dockShown, { toValue: 0, duration: 220, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start();
  } else {
    Animated.spring(dockShown, { toValue: 1, damping: 18, stiffness: 170, mass: 0.9, useNativeDriver: true }).start();
  }
  listeners.forEach((l) => l(next));
}

/** Bring the dock back: a tab change, the dock circle, a screen opening. */
export function showDock() {
  lastY = 0;
  setHidden(false);
}

/** Feed one scroll offset in. Down hides, up shows, the top always shows. */
export function reportDockScroll(y: number) {
  const dy = y - lastY;
  lastY = y;
  if (y <= AT_TOP) setHidden(false);
  else if (dy > STEP) setHidden(true);
  else if (dy < -STEP) setHidden(false);
}

/** Whether the dock is currently slid away. */
export function useDockHidden(): boolean {
  const [h, setH] = useState(hidden);
  useEffect(() => {
    listeners.add(setH);
    setH(hidden);
    return () => {
      listeners.delete(setH);
    };
  }, []);
  return h;
}

/**
 * The `onScroll` for a tab screen's main list. Pair it with
 * `scrollEventThrottle={16}`. Composes with an existing handler.
 */
export function useDockScroll(also?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void) {
  return useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      reportDockScroll(e.nativeEvent.contentOffset.y);
      also?.(e);
    },
    [also],
  );
}

/**
 * How much room the dock takes at the bottom of the screen: the space a tab
 * screen's list leaves under its last row so nothing ends up behind the dock,
 * and the height floating buttons sit above.
 */
export function useDockSpace(): number {
  const insets = useSafeAreaInsets();
  return DOCK_HEIGHT + DOCK_GAP + insets.bottom + 12;
}

/* ── re-tapping the open tab ────────────────────────────────────────────────
 * The old tab bar emitted the navigator's `tabPress`, which useTabReselect
 * listens for (scroll to top, or refresh at the top). The dock lives outside
 * the navigator, so it announces the press here instead. */
const reselectListeners = new Set<() => void>();

export function emitDockReselect() {
  reselectListeners.forEach((l) => l());
}

export function onDockReselect(l: () => void): () => void {
  reselectListeners.add(l);
  return () => {
    reselectListeners.delete(l);
  };
}
