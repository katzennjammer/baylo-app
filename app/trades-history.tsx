import { cancelReasonLine } from "../src/lib/cancel-reasons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTradeHistory } from "../src/api/trades";
import type { ActiveTrade } from "../src/api/types";
import { LeafIcon } from "../src/components/icons";
import { MascotEmptyState } from "../src/components/MascotEmptyState";
import { Tappable } from "../src/components/Tappable";
import { dealSides, shortTitle } from "../src/components/trades/DealRow";
import { RdScreenHead } from "../src/components/trades/RdScreenHead";
import { firstName, tradeHref } from "../src/components/trades/present";
import { TradesErrorPanel, TradesSkeleton } from "../src/components/trades/states";
import { sizedImage } from "../src/media/image-url";
import { rd, rf } from "../src/theme/redesign";
import { PAPER } from "../src/components/paper-kit";

/**
 * Finished trades, design B5 "Headline" (john, 30 Nov 2026).
 *
 * A text headline, no box: "Since Aug 2026", "You've traded 23 times.", then
 * the rating traders gave you and the points the trades earned. Chips with
 * counts (All, Completed, Called off), then a two-column grid of what you GOT,
 * like a collection: the photo, your stars or a yellow Rate tag on it, and
 * what you gave in its corner. Called off trades are greyed in the grid.
 */
type Filter = "all" | "done" | "off";

export default function TradesHistoryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const history = useTradeHistory();
  const [filter, setFilter] = useState<Filter>("all");

  const { all, done, off, since, rating, points } = useMemo(() => {
    const all = [...(history.data?.trades ?? [])].sort(
      (a, b) => Date.parse(b.codesMatchedAt ?? b.updatedAt) - Date.parse(a.codesMatchedAt ?? a.updatedAt),
    );
    const done = all.filter((t) => t.status === "COMPLETED");
    const off = all.filter((t) => t.status === "REJECTED" || t.status === "CANCELLED");
    const first = done[done.length - 1];
    const since = first
      ? new Date(first.codesMatchedAt ?? first.updatedAt).toLocaleDateString("en-US", { month: "short", year: "numeric" })
      : null;
    const rated = done.flatMap((t) => (t.receivedReview ? [t.receivedReview.rating] : []));
    const rating = rated.length > 0 ? rated.reduce((a, b) => a + b, 0) / rated.length : null;
    const points = done.reduce(
      (sum, t) => sum + (t.rewards ? t.rewards.reduce((a, r) => a + r.leaves, 0) : (t.rewardLeaves ?? 0)),
      0,
    );
    return { all, done, off, since, rating, points };
  }, [history.data]);

  const head = <RdScreenHead title="Finished trades" onBack={() => router.back()} plain />;

  if (history.isPending && !history.data) {
    return (
      <View style={s.screen}>
        {head}
        <TradesSkeleton />
      </View>
    );
  }

  const rows = filter === "all" ? all : filter === "done" ? done : off;
  const tile = Math.floor((width - 32 - 12) / 2);
  const open = (href: string) => router.push(href as never);

  return (
    <View style={s.screen}>
      {head}
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={history.isRefetching} onRefresh={() => void history.refetch()} tintColor={rd.green} />}
      >
        {done.length > 0 ? (
          <View style={s.headline} accessible accessibilityRole="header">
            {since ? <Text style={s.since}>{`SINCE ${since.toUpperCase()}`}</Text> : null}
            <Text style={s.big}>{done.length === 1 ? "You've traded once." : `You've traded ${done.length} times.`}</Text>
            <View style={s.facts}>
              {rating !== null ? (
                <Text style={s.fact}>
                  <Text style={s.star}>★ </Text>
                  <Text style={s.factStrong}>{rating.toFixed(1)}</Text>
                  {" from traders"}
                </Text>
              ) : null}
              {rating !== null && points > 0 ? <Text style={s.dot}>·</Text> : null}
              {points > 0 ? (
                <View style={s.factRow}>
                  <LeafIcon size={14} stroke={2.2} color={rd.green} />
                  <Text style={s.fact}>
                    <Text style={s.points}>{`${points.toLocaleString()} points`}</Text>
                    {" earned"}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        ) : null}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chipsScroll} contentContainerStyle={s.chips}>
          <Chip label={`All · ${all.length}`} on={filter === "all"} onPress={() => setFilter("all")} />
          <Chip label={`Completed · ${done.length}`} on={filter === "done"} onPress={() => setFilter("done")} />
          <Chip label={`Called off · ${off.length}`} on={filter === "off"} onPress={() => setFilter("off")} />
        </ScrollView>

        {history.isError ? <TradesErrorPanel onRetry={() => void history.refetch()} /> : null}

        <View style={s.grid}>
          {rows.map((t) => (
            <Tile key={t.id} trade={t} size={tile} onOpen={open} />
          ))}
        </View>

        {rows.length === 0 && !history.isError ? (
          <View style={{ paddingTop: 48 }}>
            <MascotEmptyState
              pose={filter === "off" ? "leaf" : "box"}
              size={110}
              title={filter === "off" ? "Nothing called off" : "No finished trades yet"}
              message={filter === "off" ? "Trades that were declined or cancelled show up here." : "Trades you complete show up here with your rating."}
            />
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

/** One finished trade: what you got, big, with what you gave in the corner. */
function Tile({ trade, size, onOpen }: { trade: ActiveTrade; size: number; onOpen: (href: string) => void }) {
  const { give, get } = dealSides(trade);
  const partner = firstName(trade.counterparty.name);
  const completed = trade.status === "COMPLETED";
  const toRate = completed && !trade.myReview;
  const at = new Date(trade.codesMatchedAt ?? trade.updatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const tag = !completed
    ? { text: trade.status === "REJECTED" ? "Declined" : "Called off", bg: "#8a8f85", ink: rd.white }
    : toRate
      ? { text: "Rate", bg: rd.yellow, ink: rd.ink }
      : { text: `★ ${trade.myReview!.rating}`, bg: rd.ink, ink: rd.white };
  const title = shortTitle(get?.title ?? "Their item") || "Their item";
  const href = toRate ? `/rate-trade?id=${encodeURIComponent(trade.id)}` : tradeHref(trade.id);

  return (
    <Tappable
      onPress={() => onOpen(href)}
      accessibilityRole="button"
      accessibilityLabel={`${title}, from ${partner}, ${at}. ${toRate ? "Not rated yet" : tag.text}`}
      style={[{ width: size }, !completed && { opacity: 0.6 }]}
      pressedStyle={{ opacity: 0.8 }}
    >
      <View style={[s.photo, { width: size, height: size }]}>
        {get?.image ? <Image source={{ uri: sizedImage(get.image, "card") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
        <View style={[s.tag, { backgroundColor: tag.bg }]}>
          <Text style={[s.tagText, { color: tag.ink }]}>{tag.text}</Text>
        </View>
        <View style={s.give}>
          {give?.image ? <Image source={{ uri: sizedImage(give.image, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
        </View>
      </View>
      <Text style={s.title} numberOfLines={1}>{title}</Text>
      <Text style={s.sub} numberOfLines={1}>{(trade.status === "CANCELLED" && cancelReasonLine(trade.cancelReason, trade.cancelledByMe, partner)) || `${partner} · ${at}`}</Text>
    </Tappable>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Tappable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={[s.chip, on && s.chipOn]}>
      <Text style={[s.chipText, on && { color: rd.white, fontFamily: rf.bold }]}>{label}</Text>
    </Tappable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PAPER },
  headline: { paddingTop: 6, paddingBottom: 4, gap: 4 },
  since: { fontFamily: rf.bold, fontSize: 11, letterSpacing: 1.3, color: "#8a8f85" },
  big: { fontFamily: rf.display, fontSize: 28, lineHeight: 32, color: rd.ink },
  facts: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6, marginTop: 2 },
  factRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  fact: { fontFamily: rf.regular, fontSize: 13.5, color: rd.ink2 },
  factStrong: { fontFamily: rf.bold, color: rd.ink },
  star: { color: "#e2a400" },
  points: { fontFamily: rf.bold, color: rd.green },
  dot: { fontFamily: rf.regular, fontSize: 13.5, color: rd.muted },
  chipsScroll: { marginHorizontal: -16, flexGrow: 0, marginTop: 12 },
  chips: { gap: 8, paddingHorizontal: 16, paddingBottom: 14 },
  chip: { borderWidth: 1, borderColor: rd.chipLine, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 13 },
  chipOn: { backgroundColor: rd.ink, borderColor: rd.ink },
  chipText: { fontFamily: rf.semi, fontSize: 13.5, color: rd.ink },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  photo: { borderRadius: 14, overflow: "hidden", backgroundColor: rd.field },
  tag: { position: "absolute", left: 8, top: 8, borderRadius: 7, paddingHorizontal: 7, paddingVertical: 3 },
  tagText: { fontFamily: rf.bold, fontSize: 11.5 },
  give: {
    position: "absolute",
    right: 8,
    bottom: 8,
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: rd.white,
    overflow: "hidden",
    backgroundColor: rd.field,
  },
  title: { fontFamily: rf.bold, fontSize: 14, color: rd.ink, marginTop: 7 },
  sub: { fontFamily: rf.regular, fontSize: 12, color: rd.muted, marginTop: 1 },
});
