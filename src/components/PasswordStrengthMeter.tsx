import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { passwordStrength, type StrengthLevel } from "../lib/password-strength";
import { color, textStyle, type } from "../theme/tokens";
import { rd, rf } from "../theme/redesign";

const TONE: Record<StrengthLevel, string> = {
  weak: color.urgent,
  fair: color.accentGold,
  strong: color.accentGreen,
};

/** The sign-up board's palette (theme/redesign), for look="board". */
const BOARD_TONE: Record<StrengthLevel, string> = {
  weak: rd.red,
  fair: "#a37b12",
  strong: rd.green,
};

/**
 * Three bars and one line under a new-password field. Hidden while the field
 * is empty, so it never reads as an error before anything is typed. Advice
 * only -- see lib/password-strength for why it never blocks.
 */
export function PasswordStrengthMeter({
  password,
  style,
  look,
}: {
  password: string;
  style?: StyleProp<ViewStyle>;
  look?: "board";
}) {
  if (!password) return null;
  const { level, bars, message } = passwordStrength(password);
  const board = look === "board";
  const tone = (board ? BOARD_TONE : TONE)[level];
  const barTone = board && level === "fair" ? rd.gold : tone;

  return (
    <View
      style={[s.wrap, style]}
      accessible
      accessibilityLabel={`Password strength. ${message}`}
      // Announced as it changes, without stealing focus from the field.
      accessibilityLiveRegion="polite"
    >
      <View style={s.bars}>
        {[1, 2, 3].map((n) => (
          <View key={n} style={[s.bar, { backgroundColor: n <= bars ? barTone : board ? rd.track : color.controlLine }]} />
        ))}
      </View>
      <Text
        style={
          board
            ? { fontFamily: rf.medium, fontSize: 11.5, lineHeight: 15, color: tone }
            : [textStyle(type.metadata), { color: tone }]
        }
      >
        {message}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { marginTop: 8, gap: 6 },
  bars: { flexDirection: "row", gap: 4 },
  bar: { flex: 1, height: 4, borderRadius: 2 },
});
