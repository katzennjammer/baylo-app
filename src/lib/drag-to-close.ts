import { useEffect, useMemo, useRef } from "react";
import { Animated, PanResponder, type GestureResponderHandlers } from "react-native";

/**
 * Drag a bottom sheet down by its handle to close it (john, 30 Nov 2026: "the
 * line at the top does not do anything").
 *
 * Spread `panHandlers` on the handle area (the grey line, and the title row
 * where there is one) and put `style` on the sheet, which must be an
 * Animated.View. The sheet follows the finger down (never up). Let go past
 * 110 points, or flick down, and it slides off and `onClose` runs; otherwise
 * it springs back.
 *
 * PanResponder rather than gesture-handler, like Movable: the app has no
 * gesture root, and a Modal is its own window anyway.
 */
export function useDragToClose(
  onClose: () => void,
  /** Whether the sheet is showing. Each time it opens it starts at rest. */
  open = true,
): {
  panHandlers: GestureResponderHandlers;
  style: { transform: { translateY: Animated.Value }[] };
} {
  const y = useRef(new Animated.Value(0)).current;
  const close = useRef(onClose);
  close.current = onClose;

  // Back at rest only when the sheet opens again. Resetting right after the
  // close (as this did at first) drew the sheet back up for a frame before
  // it went (john, 30 Nov 2026: "it gets back up for 1 second").
  useEffect(() => {
    if (open) y.setValue(0);
  }, [open, y]);

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 4,
        onPanResponderMove: (_e, g) => y.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_e, g) => {
          if (g.dy > 110 || g.vy > 0.8) {
            Animated.timing(y, { toValue: 1200, duration: 200, useNativeDriver: true }).start(() => close.current());
          } else {
            Animated.spring(y, { toValue: 0, damping: 20, stiffness: 220, useNativeDriver: true }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(y, { toValue: 0, damping: 20, stiffness: 220, useNativeDriver: true }).start();
        },
      }),
    [y],
  );

  return { panHandlers: responder.panHandlers, style: { transform: [{ translateY: y }] } };
}
