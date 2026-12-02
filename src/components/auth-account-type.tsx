import { useEffect, useRef } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { Tappable } from "./Tappable";
import { AuthScreen } from "./auth-sheet";
import { BOARD_SHEET, BoardBand, BoardLink, BoardPrimary } from "./auth-board";
import { CHIGGY, PAPER_INK2 } from "./paper-kit";
import { rd, rf } from "../theme/redesign";

/**
 * "What kind of account?", the first screen of sign-up (style C, john,
 * 2 Dec 2026): it is back in front of the form, which lost its Personal / Shop
 * switch. Individual trader is picked unless they choose otherwise.
 */
export type AccountType = "individual" | "organization";

export function AccountTypeStep({
  value,
  onChange,
  onContinue,
  onSkip,
  onBack,
}: {
  value: AccountType | null;
  onChange: (next: AccountType) => void;
  onContinue: () => void;
  /** "Decide later" — goes on to the individual form without claiming to be one. */
  onSkip: () => void;
  /** Back to sign in. This is the first screen of signup. */
  onBack: () => void;
}) {
  return (
    <AuthScreen
      look="board"
      scrim="board"
      band={300}
      padTop={BOARD_SHEET.padTop}
      bandContent={
        <BoardBand
          title="What kind of account?"
          sub="This decides how you appear to other traders. You can change it later."
          onBack={onBack}
          backLabel="Back to sign in"
          mascot={CHIGGY.point}
          layout="center"
        />
      }
    >
      <View style={{ gap: 14 }} accessibilityRole="radiogroup">
        <AccountCard
          selected={value === "individual"}
          onPress={() => onChange("individual")}
          title="Individual trader"
          body="Trade your own things. Most people pick this."
          tone="individual"
        />
        <AccountCard
          selected={value === "organization"}
          onPress={() => onChange("organization")}
          title="Organization / MSME"
          body="A shop or small business. You add DTI details next."
          tone="organization"
        />
      </View>

      <View style={{ flexGrow: 1, minHeight: 24 }} />
      <BoardPrimary label="Continue" onPress={onContinue} disabled={value === null} />
      <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", marginTop: 12, marginBottom: 8 }}>
        <Text style={{ fontFamily: rf.regular, fontSize: 14, color: rd.ink }}>Not sure yet? </Text>
        <BoardLink label="Decide later" onPress={onSkip} />
      </View>
    </AuthScreen>
  );
}

function PersonGlyph() {
  return (
    <Svg width={26} height={26} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={8} r={4} stroke={rd.green} strokeWidth={2.2} />
      <Path d="M4 21c1-4 4.5-6 8-6s7 2 8 6" stroke={rd.green} strokeWidth={2.2} strokeLinecap="round" />
    </Svg>
  );
}

function ShopGlyph() {
  return (
    <Svg width={26} height={26} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3 9l2-5h14l2 5M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM5 13v8h14v-8M10 21v-5h4v5"
        stroke="#7a3fb0"
        strokeWidth={2.2}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function AccountCard({
  selected,
  onPress,
  title,
  body,
  tone,
}: {
  selected: boolean;
  onPress: () => void;
  title: string;
  body: string;
  tone: AccountType;
}) {
  const progress = useRef(new Animated.Value(selected ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(progress, {
      toValue: selected ? 1 : 0,
      useNativeDriver: true,
      speed: 22,
      bounciness: selected ? 8 : 0,
    }).start();
  }, [selected, progress]);

  return (
    <Tappable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected, checked: selected }}
      accessibilityLabel={`${title}. ${body}`}
      style={[s.card, selected ? s.cardSelected : null]}
      pressedStyle={{ opacity: 0.85 }}
    >
      <Animated.View
        style={[
          s.sticker,
          { transform: [{ rotate: "-6deg" }, { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) }] },
        ]}
      >
        <View style={s.stitch} />
        {tone === "organization" ? <ShopGlyph /> : <PersonGlyph />}
      </Animated.View>

      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: rf.bold, fontSize: 15, color: rd.ink }}>{title}</Text>
        <Text style={{ fontFamily: rf.regular, fontSize: 12.5, lineHeight: 17, color: PAPER_INK2, marginTop: 2 }}>{body}</Text>
      </View>

      <View style={[s.radio, selected ? s.radioOn : null]}>
        {selected ? <View style={s.radioDot} /> : null}
      </View>
    </Tappable>
  );
}

const s = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: "#fff",
    shadowColor: "#503c14",
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
    borderWidth: 2.5,
    borderColor: "transparent",
  },
  cardSelected: { borderColor: rd.yellow, backgroundColor: "#fffbea" },
  sticker: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  stitch: {
    position: "absolute",
    left: 5,
    top: 5,
    right: 5,
    bottom: 5,
    borderRadius: 21,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: "#d9cfb8",
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: "#b9ad92",
    alignItems: "center",
    justifyContent: "center",
  },
  radioOn: { borderColor: "#7a5a00", backgroundColor: "#fff" },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: rd.yellow },
});
