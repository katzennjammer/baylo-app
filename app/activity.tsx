import { useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useLikedItems } from "../src/api/liked";
import { useLike } from "../src/api/social";
import type { Item } from "../src/api/types";
import { MascotEmptyState } from "../src/components/MascotEmptyState";
import { RdHeart } from "../src/components/profile/glyphs";
import { bracketTag } from "../src/components/profile/profile-data";
import { useListingKm } from "../src/lib/listing-distance";
import { RdScreenHead } from "../src/components/trades/RdScreenHead";
import { Tappable } from "../src/components/Tappable";
import { goBack } from "../src/lib/go-back";
import { sizedImage } from "../src/media/image-url";
import { rd, rf } from "../src/theme/redesign";
import { PAPER } from "../src/components/paper-kit";

type Filter = "all" | "available" | "traded" | "ended";

function stateOf(item: Item): Exclude<Filter, "all"> {
  if (item.status === "AVAILABLE") return "available";
  if (item.status === "TRADED" || item.status === "OWNED") return "traded";
  return "ended";
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/**
 * Board A7, Your activity: the listings you have liked (the heart), newest
 * first, filtered by what became of them. Tapping the heart takes the like
 * back. GET /api/v1/profile/me/liked.
 */
export default function ActivityScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const like = useLike();
  const query = useLikedItems();
  const [filter, setFilter] = useState<Filter>("all");
  const [unliked, setUnliked] = useState<Set<string>>(new Set());

  const items = useMemo(() => query.items.filter((i) => !unliked.has(i.id)), [query.items, unliked]);
  const counts = useMemo(() => {
    const c = { all: items.length, available: 0, traded: 0, ended: 0 };
    for (const i of items) c[stateOf(i)] += 1;
    return c;
  }, [items]);
  const more = query.hasNextPage ? "+" : "";
  const chips: { key: Filter; label: string }[] = [
    { key: "all", label: `All · ${counts.all}${more}` },
    { key: "available", label: `Still available · ${counts.available}` },
    { key: "traded", label: `Traded · ${counts.traded}` },
    { key: "ended", label: `Ended · ${counts.ended}` },
  ];
  const shown = filter === "all" ? items : items.filter((i) => stateOf(i) === filter);
  const rows: Item[][] = [];
  for (let i = 0; i < shown.length; i += 2) rows.push(shown.slice(i, i + 2));

  const unlike = (item: Item) => {
    setUnliked((prev) => new Set(prev).add(item.id));
    like.mutate(
      { itemId: item.id, next: false },
      {
        onError: () => setUnliked((prev) => { const n = new Set(prev); n.delete(item.id); return n; }),
        onSettled: () => void qc.invalidateQueries({ queryKey: ["liked"] }),
      },
    );
  };

  return (
    <View style={s.screen}>
      <RdScreenHead title="Your activity" onBack={() => goBack(router)} />
      {query.isPending ? (
        <ActivityIndicator color={rd.green} style={{ marginTop: 40 }} />
      ) : query.isError ? (
        <MascotEmptyState pose="worry" size={90} title="Could not load this" message="Check your connection and try again." action={{ label: "Try again", onPress: () => void query.refetch() }} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(row) => row.map((i) => i.id).join(":")}
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
          ListHeaderComponent={
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
              {chips.map((c) => {
                const on = c.key === filter;
                return (
                  <Tappable key={c.key} onPress={() => setFilter(c.key)} accessibilityRole="button" accessibilityState={{ selected: on }} style={[s.chip, on && s.chipOn]}>
                    <Text style={[s.chipText, on && s.chipTextOn]}>{c.label}</Text>
                  </Tappable>
                );
              })}
            </ScrollView>
          }
          renderItem={({ item: row }) => (
            <View style={s.row}>
              {row.map((item) => <LikedTile key={item.id} item={item} onPress={() => router.push({ pathname: "/item", params: { id: item.id } })} onUnlike={() => unlike(item)} />)}
              {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
            </View>
          )}
          ListEmptyComponent={
            <MascotEmptyState
              pose="search"
              size={100}
              title={filter === "all" ? "Nothing liked yet" : "Nothing here"}
              message={filter === "all" ? "Tap the heart on a listing to keep it here." : "None of your liked listings fit this filter."}
            />
          }
          onEndReached={() => { if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage(); }}
          onEndReachedThreshold={0.5}
          refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => { setUnliked(new Set()); void query.refetch(); }} tintColor={rd.green} />}
          ListFooterComponent={query.isFetchingNextPage ? <ActivityIndicator color={rd.green} style={{ marginVertical: 18 }} /> : null}
        />
      )}
    </View>
  );
}

function LikedTile({ item, onPress, onUnlike }: { item: Item; onPress: () => void; onUnlike: () => void }) {
  const state = stateOf(item);
  const dim = state !== "available";
  // "Name · B2 · 2 km" -- the distance only when the phone already knows
  // where it is and the listing has a place (design gap A7).
  const km = useListingKm(item);
  const meta = [firstName(item.owner.name), bracketTag(item.valueLeaves), km].filter(Boolean).join(" · ");
  return (
    <Tappable onPress={onPress} accessibilityRole="button" accessibilityLabel={item.title} style={s.tile}>
      <View>
        {item.images[0]
          ? <Image source={{ uri: sizedImage(item.images[0], "card") }} contentFit="cover" style={[s.photo, dim && { opacity: 0.55 }]} />
          : <View style={[s.photo, { backgroundColor: rd.control }]} />}
        <Tappable onPress={onUnlike} accessibilityRole="button" accessibilityLabel="Unlike" hitSlop={8} style={s.heart}>
          <RdHeart filled size={15} color={rd.red} />
        </Tappable>
        {dim ? <View style={s.tag}><Text style={s.tagText}>{state === "traded" ? "Traded" : "Ended"}</Text></View> : null}
      </View>
      <View style={s.body}>
        <Text style={s.title} numberOfLines={1}>{item.title}</Text>
        <Text style={s.meta} numberOfLines={1}>{meta}</Text>
      </View>
    </Tappable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PAPER },
  chips: { gap: 8, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 4 },
  chip: { backgroundColor: rd.white, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 13 },
  chipOn: { backgroundColor: rd.ink },
  chipText: { fontFamily: rf.semi, fontSize: 13, color: rd.ink },
  chipTextOn: { color: rd.white },
  row: { flexDirection: "row", gap: 10, paddingHorizontal: 12, marginTop: 10 },
  tile: { flex: 1, backgroundColor: rd.white, borderRadius: 12, overflow: "hidden" },
  photo: { width: "100%", height: 118 },
  heart: { position: "absolute", top: 8, right: 8, width: 28, height: 28, borderRadius: 14, backgroundColor: rd.white, alignItems: "center", justifyContent: "center" },
  tag: { position: "absolute", left: 8, bottom: 8, backgroundColor: rd.scrimBadge, borderRadius: 4, paddingVertical: 2, paddingHorizontal: 6 },
  tagText: { fontFamily: rf.bold, fontSize: 11, color: rd.white },
  body: { paddingTop: 7, paddingHorizontal: 10, paddingBottom: 9 },
  title: { fontFamily: rf.semi, fontSize: 13.5, color: rd.ink },
  meta: { fontFamily: rf.regular, fontSize: 12, color: rd.muted, marginTop: 1 },
});
