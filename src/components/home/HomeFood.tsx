import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { useBrowse } from "../../api/browse";
import type { Item } from "../../api/types";
import { useListingPlace } from "../../lib/listing-distance";
import { sizedImage } from "../../media/image-url";
import { rd, rf } from "../../theme/redesign";
import { Divider } from "../Divider";
import { foodAmount, useClosing } from "../market/food";
import { Tappable } from "../Tappable";

/**
 * Board 1's "Fresh food nearby · closes soon" row on Home: perishables,
 * closing soonest first, each with the time it has left. "See all" opens
 * Market on Food (board 2e). Hidden when nothing perishable is listed.
 */
export function HomeFood() {
  const router = useRouter();
  const food = useBrowse({ perishable: true, sort: "expiring" });
  const items = food.items.filter((i) => i.perishable && !i.perishable.expired).slice(0, 10);
  if (items.length === 0) return null;

  const seeAll = () =>
    router.push({ pathname: "/marketplace", params: { category: "FOOD", applyAt: String(Date.now()) } });

  return (
    <View style={{ backgroundColor: rd.white }}>
      <View style={s.head}>
        <Text style={s.h2} numberOfLines={1}>
          Fresh food nearby <Text style={s.h2Sub}>· closes soon</Text>
        </Text>
        <Tappable onPress={seeAll} accessibilityRole="link" hitSlop={8}>
          <Text style={s.link}>See all</Text>
        </Tappable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.rail}>
        {items.map((it) => (
          <FoodTile key={it.id} item={it} onPress={() => router.push({ pathname: "/item", params: { id: it.id } })} />
        ))}
      </ScrollView>
      <Divider />
    </View>
  );
}

function FoodTile({ item, onPress }: { item: Item; onPress: () => void }) {
  const closing = useClosing(item.perishable);
  const amount = item.perishable ? foodAmount(item.perishable) : null;
  const area = useListingPlace(item);
  const left = closing.label.replace(/^Closes in /, "").replace(/ h$/, "h") + " left";
  const cover = item.images[0];
  return (
    <Tappable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${item.title}. ${closing.label}.`} style={s.tile}>
      <View style={s.photo}>
        {cover ? <Image source={{ uri: sizedImage(cover, "card") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
        {!closing.ended ? (
          <View style={[s.badge, closing.urgent && { backgroundColor: rd.red }]}>
            <Text style={s.badgeText}>{left}</Text>
          </View>
        ) : null}
      </View>
      <Text style={s.title} numberOfLines={1}>{item.title}</Text>
      <Text style={s.meta} numberOfLines={1}>{[amount, area].filter(Boolean).join(" · ")}</Text>
    </Tappable>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 10, paddingTop: 12, paddingHorizontal: 14 },
  h2: { flexShrink: 1, fontFamily: rf.bold, fontSize: 16, color: rd.ink },
  h2Sub: { fontFamily: rf.regular, fontSize: 13, color: rd.muted },
  link: { fontFamily: rf.semi, fontSize: 14, color: rd.green },
  rail: { gap: 8, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 12 },
  tile: { width: 124, gap: 3 },
  photo: { width: 124, height: 96, borderRadius: 10, overflow: "hidden", backgroundColor: rd.control },
  badge: { position: "absolute", left: 6, top: 6, backgroundColor: rd.ink, borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2 },
  badgeText: { fontFamily: rf.bold, fontSize: 11, color: rd.white },
  title: { fontFamily: rf.semi, fontSize: 13.5, color: rd.ink },
  meta: { fontFamily: rf.regular, fontSize: 12, color: rd.muted },
});
