import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";

import { useBrowse } from "../../api/browse";
import type { Item } from "../../api/types";
import { useListingPlace } from "../../lib/listing-distance";
import { sizedImage } from "../../media/image-url";
import { rd, rf } from "../../theme/redesign";
import { Divider } from "../Divider";
import { foodAmount, useClosing } from "../market/food";
import { RdClock } from "../market/glyphs";
import { Tappable } from "../Tappable";

/**
 * "Going fast" on Home: perishables, closing soonest first. "See all" opens
 * Market on Food. Hidden when nothing perishable is listed.
 *
 * Design H3 (john, 30 Nov 2026): a sideways rail of tall photo cards, each
 * with its time left in a pill (red when it is close) and the title and
 * owner over a dark fade. Replaces the one big pick and short list.
 */
export function HomeFood() {
  const router = useRouter();
  const food = useBrowse({ perishable: true, sort: "expiring" });
  const items = food.items.filter((i) => i.perishable && !i.perishable.expired).slice(0, 8);
  if (items.length === 0) return null;

  const seeAll = () =>
    router.push({ pathname: "/marketplace", params: { category: "FOOD", applyAt: String(Date.now()) } });
  const open = (it: Item) => router.push({ pathname: "/item", params: { id: it.id } });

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
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.rail}>
        {items.map((it) => (
          <FoodCard key={it.id} item={it} onPress={() => open(it)} />
        ))}
      </ScrollView>
      <Divider />
    </View>
  );
}

/** One tall card: the photo, a time pill, and the title and owner over a dark fade. */
function FoodCard({ item, onPress }: { item: Item; onPress: () => void }) {
  const closing = useClosing(item.perishable);
  const amount = item.perishable ? foodAmount(item.perishable) : null;
  const area = useListingPlace(item);
  const left = closing.label.replace(/^Closes in /, "").replace(/ h$/, "h");
  const cover = item.images[0];
  return (
    <Tappable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${item.title}. ${closing.label}.`} style={s.card} pressedStyle={{ opacity: 0.9 }}>
      {cover ? <Image source={{ uri: sizedImage(cover, "card") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
      <LinearGradient colors={["transparent", "rgba(0,0,0,0.66)"]} style={s.fade} pointerEvents="none" />
      {!closing.ended ? (
        <View style={[s.pill, !closing.urgent && s.pillCalm]}>
          <RdClock size={12} color={closing.urgent ? rd.white : rd.ink} />
          <Text style={[s.pillText, !closing.urgent && { color: rd.ink }]}>{left}</Text>
        </View>
      ) : null}
      <View style={s.cardText}>
        <Text style={s.cardTitle} numberOfLines={1}>{item.title}</Text>
        <Text style={s.cardMeta} numberOfLines={1}>{[amount, area].filter(Boolean).join(" · ")}</Text>
      </View>
    </Tappable>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "flex-end", gap: 10, paddingTop: 14, paddingHorizontal: 14 },
  h2: { fontFamily: rf.display, fontSize: 21, lineHeight: 25, color: rd.ink },
  h2Sub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted, marginTop: 1 },
  link: { fontFamily: rf.semi, fontSize: 14, color: rd.green, paddingBottom: 2 },
  rail: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 14, gap: 10 },
  card: { width: 150, height: 200, borderRadius: 18, overflow: "hidden", backgroundColor: rd.control },
  fade: { position: "absolute", left: 0, right: 0, bottom: 0, height: 100 },
  pill: { position: "absolute", left: 9, top: 9, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: rd.red, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 },
  pillCalm: { backgroundColor: rd.yellow },
  pillText: { fontFamily: rf.bold, fontSize: 11.5, color: rd.white },
  cardText: { position: "absolute", left: 10, right: 10, bottom: 10 },
  cardTitle: { fontFamily: rf.bold, fontSize: 15, color: rd.white },
  cardMeta: { fontFamily: rf.regular, fontSize: 11.5, color: "rgba(255,255,255,0.9)", marginTop: 1 },
});
