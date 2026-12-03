import { useMemo, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";

import { useProfileReviews, type ProfileReview } from "../src/api/reviews";
import { MascotEmptyState } from "../src/components/MascotEmptyState";
import { RdReviewRow, RdReviewSummary } from "../src/components/profile/RdProfile";
import { starCounts } from "../src/components/profile/profile-data";
import { RdScreenHead } from "../src/components/trades/RdScreenHead";
import { Tappable } from "../src/components/Tappable";
import { goBack } from "../src/lib/go-back";
import { rd, rf } from "../src/theme/redesign";
import { PAPER } from "../src/components/paper-kit";

type Sort = "newest" | "five" | "four" | "lowest";
const SORTS: { key: Sort; label: string }[] = [
  { key: "newest", label: "Newest" },
  { key: "five", label: "5 stars" },
  { key: "four", label: "4 stars" },
  { key: "lowest", label: "Lowest first" },
];

/**
 * ALL REVIEWS (board 7c): the average with its 5-to-1 bars, four sort and
 * filter chips, then every review. Opened from "See all" on any profile.
 *
 * The bars count the reviews loaded so far; the server sends the average
 * and the total but not the split (see docs/design-gaps.md).
 */
export default function ProfileReviewsScreen() {
  const router = useRouter();
  const { id, name } = useLocalSearchParams<{ id?: string; name?: string }>();
  const q = useProfileReviews(id, true);
  const [sort, setSort] = useState<Sort>("newest");

  const shown = useMemo(() => {
    const list = [...q.reviews];
    if (sort === "five") return list.filter((r) => Math.round(r.rating) === 5);
    if (sort === "four") return list.filter((r) => Math.round(r.rating) === 4);
    if (sort === "lowest") return list.sort((a, b) => a.rating - b.rating || b.createdAt.localeCompare(a.createdAt));
    return list;
  }, [q.reviews, sort]);

  const average = q.summary?.averageRating ?? 0;
  const total = q.summary?.totalReviews ?? q.reviews.length;

  return (
    <View style={s.screen}>
      <RdScreenHead title="Reviews" sub={name ?? null} onBack={() => goBack(router)} />
      <FlatList<ProfileReview>
        data={shown}
        keyExtractor={(r) => r.id}
        ListHeaderComponent={
          <>
            <RdReviewSummary average={average} total={total} counts={starCounts(q.reviews)} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chipsWrap} contentContainerStyle={s.chips}>
              {SORTS.map((c) => {
                const on = c.key === sort;
                return (
                  <Tappable key={c.key} onPress={() => setSort(c.key)} accessibilityRole="button" accessibilityState={{ selected: on }} style={[s.chip, on && s.chipOn]}>
                    <Text style={[s.chipText, on && s.chipTextOn]}>{c.label}</Text>
                  </Tappable>
                );
              })}
            </ScrollView>
          </>
        }
        renderItem={({ item: r }) => (
          <RdReviewRow
            review={r}
            onReviewer={() => router.push({ pathname: "/user", params: { id: r.reviewer.id } })}
            onItem={r.item ? () => router.push({ pathname: "/item", params: { id: r.item!.id } }) : undefined}
          />
        )}
        onEndReached={() => { if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage(); }}
        onEndReachedThreshold={0.6}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={rd.green} />}
        ListEmptyComponent={
          q.isPending ? <ActivityIndicator color={rd.green} style={{ marginTop: 32 }} />
          : q.isLoadingError ? <MascotEmptyState pose="worry" size={90} title="Couldn't load reviews" message="Check your connection and try again." action={{ label: "Try again", onPress: () => void q.refetch() }} />
          : <MascotEmptyState pose="search" size={90} title={sort === "newest" ? "No reviews yet" : "None like that yet"} message={sort === "newest" ? "Reviews appear here after a completed trade." : "Try another filter."} />
        }
        ListFooterComponent={<View style={{ height: 40 }}>{q.isFetchingNextPage ? <ActivityIndicator color={rd.green} /> : null}</View>}
      />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PAPER },
  chipsWrap: { flexGrow: 0, borderBottomWidth: 1, borderBottomColor: rd.line },
  chips: { gap: 8, paddingHorizontal: 16, paddingBottom: 10 },
  chip: { borderWidth: 1, borderColor: rd.chipLine, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12 },
  chipOn: { backgroundColor: rd.ink, borderColor: rd.ink },
  chipText: { fontFamily: rf.semi, fontSize: 13, color: rd.ink },
  chipTextOn: { color: rd.white },
});
