import { Image } from "expo-image";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { ActiveTrade } from "../../api/types";
import { sizedImage } from "../../media/image-url";
import { rd, rf } from "../../theme/redesign";
import { SwapIcon } from "../icons";
import { Tappable } from "../Tappable";

/**
 * Boards C5 and C6: one trade as a row. Both photos, a line, a sub line, an
 * optional thing on the right, the four step bars (Offer, Accepted, Meetup
 * set, Swapped) and up to two buttons.
 */
export function DealRow({
  give,
  get,
  title,
  sub,
  right,
  done,
  ended = false,
  primary,
  secondary,
  onPress,
}: {
  give: string | null | undefined;
  get: string | null | undefined;
  title: string;
  sub: string;
  right?: ReactNode;
  /** How many of the four steps are done. The next one shows as "now". */
  done: number;
  /** Called off or declined: no bars, the row greyed. */
  ended?: boolean;
  primary?: { label: string; onPress: () => void };
  secondary?: { label: string; onPress: () => void };
  onPress: () => void;
}) {
  return (
    <Tappable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${sub}`}
      style={s.row}
      pressedStyle={{ backgroundColor: rd.lineSoft }}
    >
      <View style={[s.top, ended && { opacity: 0.6 }]}>
        <Thumb uri={give} />
        <SwapIcon size={16} stroke={2} color={rd.muted} />
        <Thumb uri={get} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.title} numberOfLines={1}>{title}</Text>
          <Text style={s.sub} numberOfLines={1}>{sub}</Text>
        </View>
        {right}
      </View>
      {ended ? null : (
        <View style={{ flexDirection: "row", gap: 6 }} accessible={false}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={[s.bar, { backgroundColor: i < done ? rd.green : i === done ? "#9fc796" : "#dfe4da" }]} />
          ))}
        </View>
      )}
      {primary || secondary ? (
        <View style={{ flexDirection: "row", gap: 8 }}>
          {primary ? (
            <Tappable onPress={primary.onPress} accessibilityRole="button" style={[s.btn, { backgroundColor: rd.green }]} pressedStyle={{ opacity: 0.85 }}>
              <Text style={[s.btnText, { color: rd.white }]} numberOfLines={1}>{primary.label}</Text>
            </Tappable>
          ) : null}
          {secondary ? (
            <Tappable onPress={secondary.onPress} accessibilityRole="button" style={[s.btn, { backgroundColor: rd.control }]} pressedStyle={{ opacity: 0.85 }}>
              <Text style={s.btnText} numberOfLines={1}>{secondary.label}</Text>
            </Tappable>
          ) : null}
        </View>
      ) : null}
    </Tappable>
  );
}

function Thumb({ uri }: { uri: string | null | undefined }) {
  return (
    <View style={s.thumb}>
      {uri ? <Image source={{ uri: sizedImage(uri, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
    </View>
  );
}

/** Steps done on the four bars, for a trade. */
export function stepsDone(trade: ActiveTrade): number {
  if (trade.status === "COMPLETED") return 4;
  if (trade.status === "PENDING") return 0;
  if (trade.status === "CONFIRMING" || trade.meetup?.agreedAt) return 2;
  return 1;
}

/** Your item and theirs, as photos and titles. */
export function dealSides(trade: ActiveTrade) {
  const give = trade.direction === "sent" ? trade.offeredItem : trade.requestedItem;
  const get = trade.direction === "sent" ? trade.requestedItem : trade.offeredItem;
  return { give, get };
}

export const shortTitle = (t: string | null | undefined) => (t ?? "").split(/[,(]/)[0]!.trim();

const s = StyleSheet.create({
  row: { gap: 8, paddingVertical: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: rd.lineSoft },
  top: { flexDirection: "row", alignItems: "center", gap: 10 },
  thumb: { width: 44, height: 44, borderRadius: 8, overflow: "hidden", backgroundColor: rd.field },
  title: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  sub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  bar: { flex: 1, height: 4, borderRadius: 2 },
  btn: { flex: 1, borderRadius: 10, paddingVertical: 9, paddingHorizontal: 8, alignItems: "center" },
  btnText: { fontFamily: rf.bold, fontSize: 13.5, color: rd.ink },
});
