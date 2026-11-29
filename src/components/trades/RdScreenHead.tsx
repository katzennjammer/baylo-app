import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { rd, rf } from "../../theme/redesign";
import { RdBack } from "../market/glyphs";
import { Tappable } from "../Tappable";

/** Boards C5 and C6: back, a title, and a line under it. */
export function RdScreenHead({ title, sub, onBack }: { title: string; sub?: string | null; onBack: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.head, { paddingTop: insets.top + 8 }]}>
      <Tappable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" style={s.back}>
        <RdBack size={22} color={rd.ink} />
      </Tappable>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.h1} accessibilityRole="header" numberOfLines={1}>{title}</Text>
        {sub ? <Text style={s.sub} numberOfLines={1}>{sub}</Text> : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 4, paddingBottom: 8, paddingLeft: 4, paddingRight: 12, borderBottomWidth: 1, borderBottomColor: rd.line, backgroundColor: rd.white },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  h1: { fontFamily: rf.bold, fontSize: 18, color: rd.ink },
  sub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
});
