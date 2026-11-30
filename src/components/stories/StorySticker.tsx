import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import type { Item } from "../../api/types";
import { bracketLabel, bracketOf } from "../../lib/brackets";
import { rd, rf } from "../../theme/redesign";

/** The ten little bars beside "Bracket N": the first N lit. */
function BracketBars({ bracket }: { bracket: number }) {
  return (
    <View style={s.bars}>
      {Array.from({ length: 10 }, (_, i) => (
        <View key={i} style={[s.bar, { height: 4 + Math.round(i * 1.3), backgroundColor: i < bracket ? rd.yellow : "rgba(255,255,255,0.35)" }]} />
      ))}
    </View>
  );
}

/**
 * Boards H1 and H2: the listing as a white sticker on the story photo.
 * "UP FOR TRADE", the title, the bracket chip and what the owner wants.
 */
export function StorySticker({ item, tilt = -4, style }: { item: Item; tilt?: number; style?: StyleProp<ViewStyle> }) {
  const bracket = item.valueLeaves !== null ? bracketOf(item.valueLeaves) : null;
  const wants = item.wanted?.trim() || (item.lookingForLabels.length ? item.lookingForLabels.slice(0, 3).join(", ").toLowerCase() : "");
  return (
    <View style={[s.card, { transform: [{ rotate: `${tilt}deg` }] }, style]}>
      <Text style={s.eyebrow}>{item.perishable ? "FRESH, CLOSES SOON" : "UP FOR TRADE"}</Text>
      <Text style={s.title} numberOfLines={2}>{item.title}</Text>
      {bracket !== null ? (
        <View style={s.chip}>
          <Text style={s.chipText}>{bracketLabel(bracket)}</Text>
          <BracketBars bracket={bracket} />
        </View>
      ) : null}
      {wants ? <Text style={s.wants} numberOfLines={1}>{`Wants: ${wants}`}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    width: 210,
    backgroundColor: rd.white,
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 4,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  eyebrow: { fontFamily: rf.bold, fontSize: 10.5, letterSpacing: 0.8, color: rd.green },
  title: { fontFamily: rf.bold, fontSize: 17, lineHeight: 20, color: rd.ink },
  chip: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: rd.ink, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  chipText: { fontFamily: rf.bold, fontSize: 12, color: rd.white },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 2 },
  bar: { width: 4, borderRadius: 1 },
  wants: { fontFamily: rf.regular, fontSize: 12, color: rd.muted },
});
