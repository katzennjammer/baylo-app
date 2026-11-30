import { useMemo, useRef } from "react";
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
export function useDragToClose(onClose: () => void): {
  panHandlers: GestureResponderHandlers;
  style: { transform: { translateY: Animated.Value }[] };
} {
  const y = useRef(new Animated.Value(0)).current;
  const close = useRef(onClose);
  close.current = onClose;

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 4,
        onPanResponderMove: (_e, g) => y.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_e, g) => {
          if (g.dy > 110 || g.vy > 0.8) {
            Animated.timing(y, { toValue: 900, duration: 180, useNativeDriver: true }).start(() => {
              close.current();
              // The sheet usually unmounts; if it stays (a sheet that hides
              // itself with `visible`), it must come back at rest.
              y.setValue(0);
            });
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
