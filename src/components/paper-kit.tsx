import { Image } from "expo-image";
import type { ReactNode } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
  type ImageSourcePropType,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import Svg, { Circle, Defs, G, Path, Pattern, Rect } from "react-native-svg";

import { rd, rf } from "../theme/redesign";
import { Tappable } from "./Tappable";

/**
 * STYLE C, THE STICKER BADGE (john, 2 Dec 2026).
 *
 * The pieces the intro, sign-in and sign-up screens share with the rest of the
 * app once "the inside matches C": a scalloped sticker badge with Chiggy on it,
 * yellow ticket buttons with cut-out notches and a dashed perforated line,
 * dashed fields, and small rubber stamps. Drawn for the scrapbook's dotted
 * paper (`PAPER`), which is what the notches are cut out of.
 */

/** The scrapbook's paper. Same as Home's (`Scrapbook.tsx`). */
export const PAPER = "#fbf7ee";

/** The dotted journal paper, behind a whole screen. */
export function PaperDots() {
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: PAPER }]} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id="paperDots" width={18} height={18} patternUnits="userSpaceOnUse">
            <Circle cx={9} cy={9} r={1.2} fill="#e3dccb" />
          </Pattern>
        </Defs>
        <Rect x={0} y={0} width="100%" height="100%" fill="url(#paperDots)" />
      </Svg>
    </View>
  );
}
export const PAPER_INK2 = "#5a5f55";
export const DASH = "#e0d3b8";
export const FIELD = "#fffdf6";
export const MINT = "#9fd3a8";
export const MINT_INK = "#0B2A15";
export const PURPLE = "#7a3fb0";
export const PURPLE_WASH = "#f4ecfb";
export const NOTE = "#fff3c4";

/** The other Chiggy poses the boards use. Tour art, already in the bundle. */
export const CHIGGY = {
  wave: require("../../assets/mascots/Tour_duck_waving.webp"),
  point: require("../../assets/mascots/Tour_duck_pointing_up.webp"),
  cheer: require("../../assets/mascots/Tour_duck_cheering.webp"),
} as const;

/* ─────────────────────────────── the badge ──────────────────────────────── */

const SCALLOP = Array.from({ length: 24 }, (_, a) => ({
  cx: 100 + 92 * Math.cos((a * Math.PI) / 12),
  cy: 100 + 92 * Math.sin((a * Math.PI) / 12),
}));

/** The scalloped sticker shape alone: 24 bumps, a stitched ring, a small tilt. */
export function Scallop({ size, color = rd.yellow, ring = "#7a5a00", rotate = -6 }: { size: number; color?: string; ring?: string; rotate?: number }) {
  return (
    <View style={{ position: "absolute", width: size, height: size, transform: [{ rotate: `${rotate}deg` }] }} pointerEvents="none">
      <Svg width={size} height={size} viewBox="0 0 200 200">
        <G fill={color}>
          {SCALLOP.map((p, i) => (
            <Circle key={i} cx={p.cx} cy={p.cy} r={12} />
          ))}
          <Circle cx={100} cy={100} r={92} />
        </G>
        <Circle cx={100} cy={100} r={78} fill="none" stroke={ring} strokeWidth={1.6} strokeDasharray="5 5" />
      </Svg>
    </View>
  );
}

/** Chiggy on the yellow scalloped badge. `extra` rides on top (a stamp, an envelope). */
export function StickerBadge({
  source,
  size = 150,
  color = rd.yellow,
  extra,
  style,
}: {
  source: ImageSourcePropType;
  size?: number;
  color?: string;
  extra?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ width: size, height: size, alignSelf: "center" }, style]} accessible={false}>
      <View style={[StyleSheet.absoluteFill, styles.badgeShadow]}>
        <Scallop size={size} color={color} />
      </View>
      <Image
        source={source}
        contentFit="contain"
        style={{ position: "absolute", left: size * 0.12, top: size * 0.04, width: size * 0.76, height: size * 0.84 }}
        accessible={false}
      />
      {extra}
    </View>
  );
}

/** A small scalloped tag with words on it: "B2" on a listing, a hub's count on the map. */
export function ScallopTag({
  label,
  size = 40,
  color = MINT,
  ink = MINT_INK,
  rotate = -8,
  style,
}: {
  label: string;
  size?: number;
  color?: string;
  ink?: string;
  rotate?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ width: size, height: size, alignItems: "center", justifyContent: "center" }, styles.tagShadow, style]} pointerEvents="none">
      <Scallop size={size} color={color} ring="rgba(0,0,0,0.3)" rotate={rotate} />
      <Text style={{ fontFamily: rf.display, fontSize: size * 0.32, color: ink }} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/* ─────────────────────────────── tickets ────────────────────────────────── */

type TicketProps = {
  label: string;
  onPress?: () => void;
  busy?: boolean;
  disabled?: boolean;
  /** Yellow is the one thing the screen wants; white is the second way forward. */
  tone?: "yellow" | "white" | "red" | "green";
  /** Drawn before the label: Google's G, a camera. */
  icon?: ReactNode;
  /** 56 by default; 48 for the second button under a first. */
  height?: number;
  /** What the notches are cut out of. The paper, unless the ticket sits on a card. */
  cutFrom?: string;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  accessibilityLabel?: string;
};

const TICKET = {
  yellow: { fill: rd.yellow, ink: rd.ink, dash: "rgba(122,90,0,0.5)" },
  white: { fill: "#ffffff", ink: rd.ink, dash: "#d9cfb8" },
  red: { fill: rd.red, ink: "#ffffff", dash: "rgba(255,255,255,0.6)" },
  green: { fill: rd.green, ink: "#ffffff", dash: "rgba(255,255,255,0.55)" },
} as const;

/**
 * The ticket button: a rounded stub with a half-circle notch cut from each end
 * and a dashed perforation inside. React Native has no masks, so each notch is
 * a circle of the paper colour laid over the edge.
 */
export function Ticket({
  label,
  onPress,
  busy,
  disabled,
  tone = "yellow",
  icon,
  height = 56,
  cutFrom = PAPER,
  style,
  textStyle,
  accessibilityLabel,
}: TicketProps) {
  const off = disabled || busy;
  const t = TICKET[tone];
  const notch = Math.round(height * 0.22);
  return (
    <Tappable
      onPress={off ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      style={[
        {
          height,
          borderRadius: 10,
          backgroundColor: t.fill,
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "row",
          gap: 8,
          opacity: disabled && !busy ? 0.45 : 1,
          overflow: "hidden",
        },
        tone === "white" ? styles.whiteShadow : styles.yellowShadow,
        style,
      ]}
      pressedStyle={{ opacity: 0.85 }}
    >
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: notch + 10,
          right: notch + 10,
          top: 8,
          bottom: 8,
          borderWidth: 2,
          borderStyle: "dashed",
          borderColor: t.dash,
          borderRadius: 6,
        }}
      />
      <View pointerEvents="none" style={[styles.notch, { width: notch * 2, height: notch * 2, borderRadius: notch, left: -notch, top: height / 2 - notch, backgroundColor: cutFrom }]} />
      <View pointerEvents="none" style={[styles.notch, { width: notch * 2, height: notch * 2, borderRadius: notch, right: -notch, top: height / 2 - notch, backgroundColor: cutFrom }]} />
      {busy ? (
        <ActivityIndicator color={t.ink} />
      ) : (
        <>
          {icon}
          <Text style={[{ fontFamily: rf.display, fontSize: height >= 54 ? 18 : 16, color: t.ink }, textStyle]} numberOfLines={1}>
            {label}
          </Text>
        </>
      )}
    </Tappable>
  );
}

/* ─────────────────────────────── the rest ───────────────────────────────── */

/** "‹ Back", top-left on the paper. */
export function PaperBack({ onPress, label = "Back" }: { onPress: () => void; label?: string }) {
  return (
    <Tappable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={{ flexDirection: "row", alignItems: "center", gap: 2, paddingVertical: 4, paddingHorizontal: 8, alignSelf: "flex-start" }}
    >
      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
        <Path d="M15 5l-7 7 7 7" stroke={PAPER_INK2} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
      <Text style={{ fontFamily: rf.bold, fontSize: 14, color: PAPER_INK2 }}>Back</Text>
    </Tappable>
  );
}

/** A rubber stamp: outlined capitals, a little crooked. */
export function Stamp({ label, color = rd.green, rotate = -6, size = 11, style }: { label: string; color?: string; rotate?: number; size?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View
      style={[
        { alignSelf: "flex-start", borderWidth: 2, borderColor: color, borderRadius: 5, paddingHorizontal: 6, paddingVertical: 1, transform: [{ rotate: `${rotate}deg` }], backgroundColor: "rgba(255,255,255,0.85)" },
        style,
      ]}
    >
      <Text style={{ fontFamily: rf.display, fontSize: size, letterSpacing: 0.6, color }}>{label}</Text>
    </View>
  );
}

/** The purple tag that marks what Baylo's AI did: "Photo check", "AI price check". */
export function AiTag({ label }: { label: string }) {
  return (
    <View style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: PURPLE_WASH, borderRadius: 999, paddingLeft: 7, paddingRight: 9, paddingVertical: 3 }}>
      <Svg width={13} height={13} viewBox="0 0 24 24" fill="none">
        <Path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" stroke={PURPLE} strokeWidth={2} strokeLinejoin="round" />
      </Svg>
      <Text style={{ fontFamily: rf.bold, fontSize: 11, letterSpacing: 0.3, color: PURPLE }}>{label}</Text>
    </View>
  );
}

/** The card the AI's work sits in: white, with a lilac edge. */
export const aiCard: ViewStyle = {
  backgroundColor: "#fff",
  borderRadius: 14,
  borderWidth: 2,
  borderColor: "#e9d9f7",
  padding: 10,
};

/** A yellow sticky note, slightly tilted. */
export function PaperNote({ children, style, color = NOTE }: { children: ReactNode; style?: StyleProp<ViewStyle>; color?: string }) {
  return <View style={[styles.note, { backgroundColor: color }, style]}>{children}</View>;
}

/** The white card fields sit in. */
export function PaperCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

/** The dashed box a field's text sits in. Spread into a View or a TextInput's style. */
export const dashedField: ViewStyle = {
  borderWidth: 2,
  borderStyle: "dashed",
  borderColor: DASH,
  borderRadius: 10,
  backgroundColor: FIELD,
};

/** A yellow highlighter stroke under a word, for headings ("Picked for you"). */
export function Highlight({ children, style }: { children: string; style?: StyleProp<TextStyle> }) {
  return (
    <View style={{ alignSelf: "flex-start" }}>
      <View style={{ position: "absolute", left: -2, right: -2, bottom: 2, height: "42%", backgroundColor: "#ffe27a" }} />
      <Text style={style}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badgeShadow: {
    shadowColor: "#7a5a00",
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 4 },
  },
  tagShadow: {
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  yellowShadow: {
    shadowColor: "#7a5a00",
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  whiteShadow: {
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  notch: { position: "absolute" },
  note: {
    borderRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 12,
    transform: [{ rotate: "-0.8deg" }],
    shadowColor: "#7a5a00",
    shadowOpacity: 0.1,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 10,
    shadowColor: "#503c14",
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
});
