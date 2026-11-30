import { View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";

import { G } from "../market/glyphs";

/**
 * Icons from the profile and settings boards (phase 5), path for path.
 * Same rules as market/glyphs: `w` is the board's stroke width in a 24 box.
 */
type P = { size?: number; color?: string; w?: number };

/** The curved "share" arrow on the profile bar. */
export const RdForward = (p: P) => (
  <G {...p}>
    <Path d="M14 4l7 7-7 7M21 11H10a7 7 0 0 0-7 7" />
  </G>
);
export const RdGear = (p: P) => (
  <G w={2} {...p}>
    <Circle cx="12" cy="12" r="3" />
    <Path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" />
  </G>
);
export const RdCamera = (p: P) => (
  <G w={2.2} {...p}>
    <Path d="M4 8h3l2-3h6l2 3h3v11H4z" />
    <Circle cx="12" cy="13" r="3.5" />
  </G>
);
export const RdChevron = (p: P) => (
  <G w={2.2} {...p}>
    <Path d="M9 5l7 7-7 7" />
  </G>
);
export const RdTarget = (p: P) => (
  <G w={2} {...p}>
    <Circle cx="12" cy="12" r="8" />
    <Circle cx="12" cy="12" r="3.5" />
  </G>
);
export const RdStarLine = (p: P) => (
  <G w={2} {...p}>
    <Path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z" />
  </G>
);
export const RdTrophy = (p: P) => (
  <G w={2} {...p}>
    <Path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z" />
  </G>
);
export const RdSwap = (p: P) => (
  <G w={2} {...p}>
    <Path d="M4 8h14l-3-3M20 16H6l3 3" />
  </G>
);
export const RdLogout = (p: P) => (
  <G w={2} {...p}>
    <Path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10" />
  </G>
);
export const RdHeart = ({ filled, ...p }: P & { filled?: boolean }) => (
  <G w={2} {...p} fill={filled ? (p.color ?? "#c8361d") : "none"}>
    <Path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
  </G>
);
export const RdComment = (p: P) => (
  <G w={2} {...p}>
    <Path d="M12 4c4.4 0 8 3 8 6.8s-3.6 6.8-8 6.8c-.9 0-1.7-.1-2.5-.3L5 19l1-3.4C4.8 14.4 4 12.7 4 10.8 4 7 7.6 4 12 4z" />
  </G>
);
export const RdPerson = (p: P) => (
  <G w={2} {...p}>
    <Circle cx="12" cy="8" r="4" />
    <Path d="M4 21c1-4 4-6 8-6s7 2 8 6" />
  </G>
);
export const RdPadlock = (p: P) => (
  <G w={2} {...p}>
    <Rect x="5" y="10" width="14" height="10" rx="2" />
    <Path d="M8 10V7a4 4 0 0 1 8 0v3" />
  </G>
);
export const RdIdCard = (p: P) => (
  <G w={2} {...p}>
    <Rect x="3" y="5" width="18" height="14" rx="2" />
    <Circle cx="9" cy="11" r="2" />
    <Path d="M14 10h4M14 14h4" />
  </G>
);
export const RdShop = (p: P) => (
  <G w={2} {...p}>
    <Path d="M3 21V9l9-6 9 6v12" />
    <Path d="M9 21v-6h6v6" />
  </G>
);
export const RdPencil = (p: P) => (
  <G w={2.2} {...p}>
    <Path d="M4 20h4L19 9l-4-4L4 16z" />
  </G>
);
export const RdEye = (p: P) => (
  <G w={2} {...p}>
    <Path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
    <Circle cx="12" cy="12" r="3" />
  </G>
);
export const RdPhone = (p: P) => (
  <G w={2} {...p}>
    <Rect x="7" y="2.5" width="10" height="19" rx="2.5" />
    <Path d="M11 18.5h2" />
  </G>
);
export const RdLeaf = (p: P) => (
  <G w={2} {...p}>
    <Path d="M5 19c8 0 14-6 14-14C11 5 5 11 5 19z" />
  </G>
);
export const RdSquare = (p: P) => (
  <G w={2} {...p}>
    <Rect x="4" y="4" width="16" height="16" rx="3" />
  </G>
);

/** A filled rating star: gold when on, #d5dbd0 when off (board 7c). */
export function RdStar({ size = 14, on = true }: { size?: number; on?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" pointerEvents="none">
      <Path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" fill={on ? "#e2a91b" : "#d5dbd0"} />
    </Svg>
  );
}

/** Five stars for a rating, rounded to the nearest whole star. */
export function RdStars({ rating, size = 14 }: { rating: number; size?: number }) {
  const n = Math.round(rating);
  return (
    <View style={{ flexDirection: "row", gap: 1 }} accessible accessibilityRole="image" accessibilityLabel={`${n} out of 5 stars`}>
      {[0, 1, 2, 3, 4].map((i) => <RdStar key={i} size={size} on={i < n} />)}
    </View>
  );
}

/** The Google "G", for the sign-in row (board A3). */
export function RdGoogle({ size = 18 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" pointerEvents="none">
      <Path fill="#4285F4" d="M22 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.6a4.8 4.8 0 0 1-2.1 3.1v2.6h3.4c2-1.8 3.1-4.5 3.1-7.5z" />
      <Path fill="#34A853" d="M12 22c2.8 0 5.2-.9 6.9-2.5l-3.4-2.6c-.9.6-2.1 1-3.5 1-2.7 0-5-1.8-5.8-4.3H2.7v2.7A10 10 0 0 0 12 22z" />
      <Path fill="#FBBC05" d="M6.2 13.6a6 6 0 0 1 0-3.8V7.1H2.7a10 10 0 0 0 0 9z" />
      <Path fill="#EA4335" d="M12 6c1.5 0 2.9.5 4 1.5l3-3A10 10 0 0 0 2.7 7.1l3.5 2.7C7 7.8 9.3 6 12 6z" />
    </Svg>
  );
}
