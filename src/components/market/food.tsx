import { Image } from "expo-image";
import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { Item } from "../../api/types";
import { bracketOf } from "../../lib/brackets";
import { useListingPlace } from "../../lib/listing-distance";
import { useLiveDerived } from "../../lib/live-clock";
import { secondsLeft } from "../../lib/perishable";
import { sizedImage } from "../../media/image-url";
import { unitLabel } from "../../post/state";
import { rd, rf } from "../../theme/redesign";
import { Tappable } from "../Tappable";
import { RdClock } from "./glyphs";

type Perishable = NonNullable<Item["perishable"]>;

/** "12 pieces", "2 kg", "1.5 L", or null when the owner gave no amount. */
export function foodAmount(p: Perishable): string | null {
  if (p.quantity == null || !p.quantityUnit) return null;
  const u = p.quantityUnit;
  if (u === "PCS") return `${p.quantity} ${p.quantity === 1 ? "piece" : "pieces"}`;
  const unit = u === "KG" || u === "LITERS" ? unitLabel(u) : u.toLowerCase();
  return `${p.quantity} ${unit}`;
}

/**
 * "Closes in 48 min" / "Closes in 4 h" and how much of the window is left
 * (0..1), re-rendered once a minute. Red in the last hour, as the boards draw it.
 */
export function useClosing(p: Perishable | null): { label: string; fraction: number; urgent: boolean; ended: boolean } {
  const left = useLiveDerived(
    (now) => (p ? (p.expired ? 0 : Math.ceil(secondsLeft(p.expiresAt, now) / 60)) : 0),
    p !== null && !p.expired,
  );
  if (!p) return { label: "", fraction: 0, urgent: false, ended: true };
  const minutes = left;
  const total = Math.max(1, p.tradeWithinHours * 60);
  const fraction = Math.max(0, Math.min(1, minutes / total));
  if (minutes <= 0) return { label: "Ended", fraction: 0, urgent: true, ended: true };
  const label = minutes < 60 ? `Closes in ${minutes} min` : `Closes in ${Math.floor(minutes / 60)} h`;
  return { label, fraction, urgent: minutes < 60, ended: false };
}

/** "Nicole R." from "Nicole Ramos". A shop keeps its whole name. */
function shortName(item: Item): string {
  if (item.owner.org) return item.owner.org.name;
  const parts = item.owner.name.trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1].charAt(0)}.` : parts[0] ?? "";
}

/** One row of board 2e, "Fresh food nearby". */
export const FoodRow = memo(function FoodRow({ item, onPress }: { item: Item; onPress: (item: Item) => void }) {
  const p = item.perishable;
  const closing = useClosing(p);
  const amount = p ? foodAmount(p) : null;
  const area = useListingPlace(item);
  const bracket = item.valueLeaves !== null ? bracketOf(item.valueLeaves) : null;
  const cover = item.images[0];
  return (
    <Tappable
      onPress={() => onPress(item)}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}. ${amount ?? ""}. ${closing.label}.`}
      style={s.row}
      pressedStyle={{ backgroundColor: rd.canvas }}
    >
      <View style={s.photoBox}>
        {cover ? <Image source={{ uri: sizedImage(cover, "card") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
        {bracket !== null ? (
          <View style={s.badge}>
            <Text style={s.badgeText}>{`B${bracket}`}</Text>
          </View>
        ) : null}
      </View>
      <View style={s.text}>
        <Text style={s.title} numberOfLines={2}>
          {item.title}
        </Text>
        {amount ? <Text style={s.amount}>{amount}</Text> : null}
        <Text style={s.meta} numberOfLines={1}>
          {[shortName(item), area].filter(Boolean).join(" · ")}
        </Text>
        <View style={s.closing}>
          <Text style={[s.closingText, { color: closing.urgent ? rd.red : rd.ink }]}>{closing.label}</Text>
          <View style={s.track}>
            <View
              style={[s.fill, { width: `${Math.round(closing.fraction * 100)}%`, backgroundColor: closing.urgent ? rd.red : rd.green }]}
            />
          </View>
        </View>
      </View>
    </Tappable>
  );
});

/** The note under the "Fresh food nearby" title. */
export function FoodNote() {
  return (
    <View style={s.note}>
      <RdClock size={20} color={rd.ink} />
      <Text style={s.noteText}>Food closes by itself 6 or 24 h after posting, so all of it is fresh.</Text>
    </View>
  );
}

export const BadgeB = StyleSheet.create({
  box: {
    position: "absolute",
    left: 6,
    bottom: 6,
    backgroundColor: rd.scrimBadge,
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  text: { fontFamily: rf.bold, fontSize: 11, color: rd.white },
});

const s = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: rd.lineSoft,
  },
  photoBox: { width: 104, height: 104, borderRadius: 10, overflow: "hidden", backgroundColor: rd.control },
  badge: BadgeB.box,
  badgeText: BadgeB.text,
  text: { flex: 1, minWidth: 0, gap: 3 },
  title: { fontFamily: rf.bold, fontSize: 15, lineHeight: 19, color: rd.ink },
  amount: { fontFamily: rf.regular, fontSize: 13, color: rd.ink2 },
  meta: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  closing: { marginTop: "auto", gap: 4 },
  closingText: { fontFamily: rf.bold, fontSize: 12.5 },
  track: { height: 4, borderRadius: 2, backgroundColor: rd.track, overflow: "hidden" },
  fill: { height: "100%" },
  note: {
    marginHorizontal: 16,
    marginBottom: 6,
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    borderWidth: 1,
    borderColor: rd.line,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  noteText: { flex: 1, fontFamily: rf.regular, fontSize: 13, lineHeight: 18, color: rd.ink2 },
});
