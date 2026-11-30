import { useEffect, useRef, type ReactNode } from "react";
import { Animated, PanResponder, type GestureResponderEvent, type StyleProp, type ViewStyle } from "react-native";

import type { StoryPlacement } from "../../api/stories";
export type { StoryLayout, StoryPlacement } from "../../api/stories";

const MIN_SCALE = 0.5;
const MAX_SCALE = 2.4;

function spread(e: GestureResponderEvent): number | null {
  const t = e.nativeEvent.touches;
  if (t.length < 2) return null;
  return Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);
}

/**
 * Drag with one finger, pinch with two (share-to-story, phone test 30 Nov).
 * PanResponder rather than gesture-handler: the app has no gesture root, and
 * this is the same tool SwipeToReply uses. A touch that barely moves is a tap.
 */
export function Movable({
  place,
  screen,
  onChange,
  onTap,
  style,
  children,
}: {
  place: StoryPlacement;
  screen: { width: number; height: number };
  onChange: (p: StoryPlacement) => void;
  onTap?: () => void;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const pos = useRef(new Animated.ValueXY({ x: place.x * screen.width, y: place.y * screen.height })).current;
  const scale = useRef(new Animated.Value(place.scale)).current;
  const now = useRef({ x: place.x * screen.width, y: place.y * screen.height, scale: place.scale });
  const start = useRef({ x: 0, y: 0, scale: 1, dx: 0, dy: 0, spread: 0, fingers: 1, pinched: false });
  const latest = useRef({ onChange, onTap, screen });
  latest.current = { onChange, onTap, screen };

  // A new listing chosen resets the place from outside.
  useEffect(() => {
    const x = place.x * screen.width;
    const y = place.y * screen.height;
    if (Math.abs(x - now.current.x) > 0.5 || Math.abs(y - now.current.y) > 0.5 || place.scale !== now.current.scale) {
      now.current = { x, y, scale: place.scale };
      pos.setValue({ x, y });
      scale.setValue(place.scale);
    }
  }, [place.x, place.y, place.scale, screen.width, screen.height, pos, scale]);

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        start.current = { ...now.current, dx: 0, dy: 0, spread: spread(e) ?? 0, fingers: e.nativeEvent.touches.length, pinched: false };
      },
      onPanResponderMove: (e, g) => {
        const st = start.current;
        const fingers = e.nativeEvent.touches.length;
        // A finger added or lifted: carry on from where it is now, no jump.
        if (fingers !== st.fingers) {
          st.x = now.current.x;
          st.y = now.current.y;
          st.scale = now.current.scale;
          st.dx = g.dx;
          st.dy = g.dy;
          st.spread = spread(e) ?? 0;
          st.fingers = fingers;
        }
        const d = spread(e);
        let k = now.current.scale;
        if (d !== null && st.spread > 0) {
          k = Math.min(MAX_SCALE, Math.max(MIN_SCALE, (st.scale * d) / st.spread));
          st.pinched = true;
        }
        const { width, height } = latest.current.screen;
        const x = Math.min(width - 40, Math.max(-width * 0.4, st.x + g.dx - st.dx));
        const y = Math.min(height - 60, Math.max(0, st.y + g.dy - st.dy));
        now.current = { x, y, scale: k };
        pos.setValue({ x, y });
        scale.setValue(k);
      },
      onPanResponderRelease: (_e, g) => {
        const st = start.current;
        if (!st.pinched && Math.abs(g.dx) < 5 && Math.abs(g.dy) < 5) {
          latest.current.onTap?.();
          return;
        }
        const { width, height } = latest.current.screen;
        latest.current.onChange({ x: now.current.x / width, y: now.current.y / height, scale: now.current.scale });
      },
    }),
  ).current;

  return (
    <Animated.View
      {...responder.panHandlers}
      style={[{ position: "absolute", left: 0, top: 0, transform: [{ translateX: pos.x }, { translateY: pos.y }, { scale }] }, style]}
    >
      {children}
    </Animated.View>
  );
}

/** A saved place, checked: anything malformed from the server is ignored. */
export function readPlacement(v: unknown): StoryPlacement | null {
  if (!v || typeof v !== "object") return null;
  const { x, y, scale } = v as Record<string, unknown>;
  if (typeof x !== "number" || typeof y !== "number" || typeof scale !== "number") return null;
  if (![x, y, scale].every(Number.isFinite)) return null;
  return { x: Math.min(1, Math.max(-0.5, x)), y: Math.min(1, Math.max(0, y)), scale: Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale)) };
}
