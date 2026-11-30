import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";

import { useBrowse } from "../../api/browse";
import type { Item } from "../../api/types";
import { useListingPlace } from "../../lib/listing-distance";
import { sizedImage } from "../../media/image-url";
import { rd, rf } from "../../theme/redesign";
import { Divider } from "../Divider";
import { foodAmount, useClosing } from "../market/food";
import { Tappable } from "../Tappable";

/**
 * "Going fast" on Home (design S3 with V1 titles, john, 30 Nov 2026):
 * perishables, closing soonest first. The soonest is one big card with its
 * time left; the next three are a short list. "See all" opens Market on Food.
 * Hidden when nothing perishable is listed.
 */
export function HomeFood() {
  const router = useRouter();
  const food = useBrowse({ perishable: true, sort: "expiring" });
  const items = food.items.filter((i) => i.perishable && !i.perishable.expired).slice(0, 4);
  if (items.length === 0) return null;

  const seeAll = () =>
    router.push({ pathname: "/marketplace", params: { category: "FOOD", applyAt: String(Date.now()) } });
  const open = (it: Item) => router.push({ pathname: "/item", params: { id: it.id } });
  const [first, ...rest] = items;

  return (
    <View style={{ backgroundColor: rd.white }}>
      <View style={s.head}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.h2} accessibilityRole="header">Going fast</Text>
          <Text style={s.h2Sub}>Fresh food that closes soon</Text>
        </View>
        <Tappable onPress={seeAll} accessibilityRole="link" hitSlop={8}>
          <Text style={s.link}>See all</Text>
        </Tappable>
      </View>
      <View style={s.body}>
        <BigPick item={first!} onPress={() => open(first!)} />
        {rest.map((it) => (
          <FoodRow key={it.id} item={it} onPress={() => open(it)} />
        ))}
      </View>
      <Divider />
    </View>
  );
}

/** The food that closes soonest: a big photo with its time and a dark fade for the words. */
function BigPick({ item, onPress }: { item: Item; onPress: () => void }) {
  const closing = useClosing(item.perishable);
  const amount = item.perishable ? foodAmount(item.perishable) : null;
  const area = useListingPlace(item);
  const cover = item.images[0];
  return (
    <Tappable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${item.title}. ${closing.label}.`} style={s.big} pressedStyle={{ opacity: 0.9 }}>
      {cover ? <Image source={{ uri: sizedImage(cover, "card") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
      <LinearGradient colors={["transparent", "rgba(0,0,0,0.62)"]} style={s.bigFade} pointerEvents="none" />
      {!closing.ended ? (
        <View style={[s.badge, closing.urgent && { backgroundColor: rd.red }]}>
          <Text style={s.badgeText}>{closing.label}</Text>
        </View>
      ) : null}
      <View style={s.bigText}>
        <Text style={s.bigTitle} numberOfLines={1}>{item.title}</Text>
        <Text style={s.bigMeta} numberOfLines={1}>{[item.owner.name, amount, area].filter(Boolean).join(" · ")}</Text>
      </View>
    </Tappable>
  );
}

/** One of the next three: a thumbnail, the title, and a yellow time tag. */
function FoodRow({ item, onPress }: { item: Item; onPress: () => void }) {
  const closing = useClosing(item.perishable);
  const amount = item.perishable ? foodAmount(item.perishable) : null;
  const area = useListingPlace(item);
  const left = closing.label.replace(/^Closes in /, "").replace(/ h$/, "h") + " left";
  const cover = item.images[0];
  return (
    <Tappable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${item.title}. ${closing.label}.`} style={s.row} pressedStyle={{ opacity: 0.7 }}>
      <View style={s.thumb}>
        {cover ? <Image source={{ uri: sizedImage(cover, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.title} numberOfLines={1}>{item.title}</Text>
        <Text style={s.meta} numberOfLines={1}>{[amount, area].filter(Boolean).join(" · ")}</Text>
      </View>
      {!closing.ended ? (
        <View style={[s.tag, closing.urgent && { backgroundColor: "#fde3dd" }]}>
          <Text style={[s.tagText, closing.urgent && { color: rd.red }]}>{left}</Text>
        </View>
      ) : null}
    </Tappable>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "flex-end", gap: 10, paddingTop: 14, paddingHorizontal: 14 },
  h2: { fontFamily: rf.display, fontSize: 21, lineHeight: 25, color: rd.ink },
  h2Sub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted, marginTop: 1 },
  link: { fontFamily: rf.semi, fontSize: 14, color: rd.green, paddingBottom: 2 },
  body: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10 },
  big: { height: 170, borderRadius: 16, overflow: "hidden", backgroundColor: rd.control },
  bigFade: { position: "absolute", left: 0, right: 0, bottom: 0, height: 90 },
  bigText: { position: "absolute", left: 12, right: 12, bottom: 10 },
  bigTitle: { fontFamily: rf.bold, fontSize: 17, color: rd.white },
  bigMeta: { fontFamily: rf.regular, fontSize: 12.5, color: "rgba(255,255,255,0.9)", marginTop: 1 },
  badge: { position: "absolute", left: 10, top: 10, backgroundColor: rd.ink, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { fontFamily: rf.bold, fontSize: 11.5, color: rd.white },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: rd.lineSoft },
  thumb: { width: 46, height: 46, borderRadius: 10, overflow: "hidden", backgroundColor: rd.control },
  title: { fontFamily: rf.semi, fontSize: 14, color: rd.ink },
  meta: { fontFamily: rf.regular, fontSize: 12, color: rd.muted },
  tag: { backgroundColor: "#fff1c2", borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  tagText: { fontFamily: rf.bold, fontSize: 11.5, color: rd.ink },
});
