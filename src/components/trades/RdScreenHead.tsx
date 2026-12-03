import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { rd, rf } from "../../theme/redesign";
import { RdArrowBack } from "../market/glyphs";
import { Tappable } from "../Tappable";
import { PAPER } from "../paper-kit";

/** Boards C5 and C6: back, a title, and a line under it. */
export function RdScreenHead({
  title,
  sub,
  onBack,
  plain = false,
}: {
  title: string;
  sub?: string | null;
  onBack: () => void;
  /** No rule under the bar, for a page whose own headline follows it. */
  plain?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.head, { paddingTop: insets.top + 8 }, plain && { borderBottomWidth: 0 }]}>
      <Tappable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" style={s.back} pressedStyle={{ opacity: 0.7 }}>
        <View style={s.backCircle}>
          <RdArrowBack size={20} color={rd.ink} />
        </View>
      </Tappable>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.h1} accessibilityRole="header" numberOfLines={1}>{title}</Text>
        {sub ? <Text style={s.sub} numberOfLines={1}>{sub}</Text> : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 4, paddingBottom: 8, paddingLeft: 4, paddingRight: 12, backgroundColor: PAPER },
  back: { width: 48, height: 44, alignItems: "center", justifyContent: "center" },
  backCircle: { width: 36, height: 36, borderRadius: 18, backgroundColor: rd.white, shadowColor: "#503c14", shadowOpacity: 0.1, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1, alignItems: "center", justifyContent: "center" },
  h1: { fontFamily: rf.display, fontSize: 19, color: rd.ink },
  sub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
});
