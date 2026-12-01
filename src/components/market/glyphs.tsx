import Svg, { Circle, Path, Rect } from "react-native-svg";

/**
 * The redesign boards' own icons (phase 2), path for path. `w` is the
 * board's stroke-width in viewBox units (a 24 box), so the strokes come out
 * exactly as drawn at any size.
 */
type P = { size?: number; color?: string; w?: number };

export function G({
  size = 20,
  color = "#12140f",
  w = 2.2,
  fill = "none",
  children,
}: P & { fill?: string; children: React.ReactNode }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill}
      stroke={color}
      strokeWidth={w}
      strokeLinecap="round"
      strokeLinejoin="round"
      pointerEvents="none"
    >
      {children}
    </Svg>
  );
}

export const RdSearch = (p: P) => (
  <G {...p}>
    <Circle cx="11" cy="11" r="7" />
    <Path d="M20 20l-3.5-3.5" />
  </G>
);
export const RdFilterLines = (p: P) => (
  <G {...p}>
    <Path d="M4 6h16M7 12h10M10 18h4" />
  </G>
);
export const RdGrid = (p: P) => (
  <G {...p}>
    <Rect x="4" y="4" width="7" height="7" rx="1.5" />
    <Rect x="13" y="4" width="7" height="7" rx="1.5" />
    <Rect x="4" y="13" width="7" height="7" rx="1.5" />
    <Rect x="13" y="13" width="7" height="7" rx="1.5" />
  </G>
);
export const RdMap = (p: P) => (
  <G {...p}>
    <Path d="M9 4l-5 2v14l5-2 6 2 5-2V4l-5 2z" />
    <Path d="M9 4v14M15 6v14" />
  </G>
);
export const RdPin = (p: P) => (
  <G {...p}>
    <Path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z" />
    <Circle cx="12" cy="10" r="2.5" />
  </G>
);
export const RdBack = (p: P) => (
  <G w={2.4} {...p}>
    <Path d="M15 5l-7 7 7 7" />
  </G>
);
/** A small forward chevron, for rows that open something. */
export const RdChevron = (p: P) => (
  <G w={2.2} {...p}>
    <Path d="M9 6l6 6-6 6" />
  </G>
);
/** A full back arrow, shaft and head (john, 30 Nov 2026: "a proper arrow"). */
export const RdArrowBack = (p: P) => (
  <G w={2.3} {...p}>
    <Path d="M19 12H5M11 5l-7 7 7 7" />
  </G>
);
export const RdShare = (p: P) => (
  <G {...p}>
    <Path d="M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
  </G>
);
export const RdBookmark = ({ filled, ...p }: P & { filled?: boolean }) => (
  <G {...p} fill={filled ? (p.color ?? "#12140f") : "none"}>
    <Path d="M6 3h12v18l-6-4-6 4z" />
  </G>
);
export const RdClock = (p: P) => (
  <G w={2} {...p}>
    <Circle cx="12" cy="12" r="8.5" />
    <Path d="M12 7.5V12l3 2" />
  </G>
);
export const RdLock = (p: P) => (
  <G {...p}>
    <Rect x="5" y="11" width="14" height="10" rx="2" />
    <Path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </G>
);
export const RdClose = (p: P) => (
  <G w={2.4} {...p}>
    <Path d="M6 6l12 12M18 6L6 18" />
  </G>
);
export const RdArrowRight = (p: P) => (
  <G w={2.4} {...p}>
    <Path d="M5 12h14M13 6l6 6-6 6" />
  </G>
);
/** A suggestion row's "fill this in" arrow. */
export const RdFillIn = (p: P) => (
  <G {...p}>
    <Path d="M7 17L17 7M9 7h8v8" />
  </G>
);
/** The one blue check, on every verified badge (#1d6fd6). */
export const RdCheckBadge = ({ size = 14 }: { size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" pointerEvents="none">
    <Circle cx="12" cy="12" r="11" fill="#1d6fd6" />
    <Path d="M7 12.5l3.2 3L17 9" fill="none" stroke="#fff" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);
