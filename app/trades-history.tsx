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
import { NOTE, PAPER, PaperDots, Stamp } from "../src/components/paper-kit";

/**
 * Finished trades, design B5 "Headline" (john, 30 Nov 2026).
 *
 * A text headline, no box: "Since Aug 2026", "You've traded 23 times.", then
 * the rating traders gave you and the points the trades earned. Chips with
 * counts (All, Completed, Called off), then a two-column grid of what you GOT,
 * like a collection: the photo, your stars or a yellow Rate tag on it, and
 * what you gave in its corner. Called off trades are greyed in the grid.
 *
 * Round 2 (3 Dec 2026): the paper look. The headline is a taped yellow note
 * with the count highlighted, the chips are dashed tags, each trade is a
 * taped, tilted polaroid, and its state is a stamp: Rate (yellow), the stars
 * (green) or CALLED OFF (red, photo faded, pink tape).
 */
const TILTS = [-2, 2, 1.5, -1.5];
const TAPES = ["rgba(246,211,90,0.8)", "rgba(150,205,160,0.8)", "rgba(160,190,235,0.8)", "rgba(246,211,90,0.8)"];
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
  const tile = Math.floor((width - 32 - 14) / 2);
  const open = (href: string) => router.push(href as never);

  return (
    <View style={s.screen}>
      <PaperDots />
      {head}
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={history.isRefetching} onRefresh={() => void history.refetch()} tintColor={rd.green} />}
      >
        {done.length > 0 ? (
          <View style={s.headline} accessible accessibilityRole="header">
            <View style={s.noteTape} />
            {since ? <Text style={s.since}>{`SINCE ${since.toUpperCase()}`}</Text> : null}
            <Text style={s.big}>
              {"You've traded "}
              <Text style={s.hl}>{done.length === 1 ? "once." : `${done.length} times.`}</Text>
            </Text>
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
          {rows.map((t, i) => (
            <Tile key={t.id} trade={t} size={tile} index={i} onOpen={open} />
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

/** One finished trade, as a taped polaroid: what you got, with what you gave in the corner. */
function Tile({ trade, size, index, onOpen }: { trade: ActiveTrade; size: number; index: number; onOpen: (href: string) => void }) {
  const { give, get } = dealSides(trade);
  const partner = firstName(trade.counterparty.name);
  const completed = trade.status === "COMPLETED";
  const toRate = completed && !trade.myReview;
  const at = new Date(trade.codesMatchedAt ?? trade.updatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const label = !completed ? (trade.status === "REJECTED" ? "DECLINED" : "CALLED OFF") : toRate ? "Rate" : `★ ${trade.myReview!.rating}`;
  const title = shortTitle(get?.title ?? "Their item") || "Their item";
  const href = toRate ? `/rate-trade?id=${encodeURIComponent(trade.id)}` : tradeHref(trade.id);
  const photo = size - 12;

  return (
    <Tappable
      onPress={() => onOpen(href)}
      accessibilityRole="button"
      accessibilityLabel={`${title}, from ${partner}, ${at}. ${toRate ? "Not rated yet" : label}`}
      style={[s.pol, { width: size, transform: [{ rotate: `${TILTS[index % TILTS.length]}deg` }] }]}
      pressedStyle={{ opacity: 0.8 }}
    >
      <View style={[s.tape, { backgroundColor: completed ? TAPES[index % TAPES.length] : "rgba(246,170,190,0.8)" }]} />
      <View style={[s.photo, { width: photo, height: photo }]}>
        {get?.image ? <Image source={{ uri: sizedImage(get.image, "card") }} contentFit="cover" style={[StyleSheet.absoluteFill, !completed && { opacity: 0.5 }]} /> : null}
        <View style={s.stampAt}>
          {toRate ? (
            <View style={s.rate}><Text style={s.rateText}>Rate</Text></View>
          ) : (
            <Stamp label={label} color={completed ? rd.green : rd.red} rotate={-6} size={10.5} />
          )}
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
    <Tappable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={[s.chip, on && s.chipOn]} pressedStyle={{ opacity: 0.8 }}>
      <View style={[s.chipDash, on && s.chipDashOn]}>
        <Text style={s.chipText}>{label}</Text>
      </View>
    </Tappable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PAPER },
  headline: { marginTop: 14, paddingVertical: 12, paddingHorizontal: 14, gap: 3, backgroundColor: NOTE, borderRadius: 4, transform: [{ rotate: "-1deg" }], shadowColor: "#503c14", shadowOpacity: 0.14, shadowRadius: 5, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  noteTape: { position: "absolute", top: -8, left: "50%", marginLeft: -28, width: 56, height: 16, backgroundColor: "rgba(240,190,40,0.85)", transform: [{ rotate: "-3deg" }], zIndex: 2 },
  since: { fontFamily: rf.bold, fontSize: 10.5, letterSpacing: 1.5, color: "#7a5a00" },
  big: { fontFamily: rf.display, fontSize: 24, lineHeight: 29, color: rd.ink },
  hl: { backgroundColor: "#ffe27a" },
  facts: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6, marginTop: 2 },
  factRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  fact: { fontFamily: rf.regular, fontSize: 13.5, color: rd.ink2 },
  factStrong: { fontFamily: rf.bold, color: rd.ink },
  star: { color: "#e2a400" },
  points: { fontFamily: rf.bold, color: rd.green },
  dot: { fontFamily: rf.regular, fontSize: 13.5, color: rd.muted },
  chipsScroll: { marginHorizontal: -16, flexGrow: 0, marginTop: 14 },
  chips: { gap: 8, paddingHorizontal: 16, paddingBottom: 16, paddingTop: 2 },
  chip: { backgroundColor: rd.white, borderRadius: 8, padding: 3, shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  chipOn: { backgroundColor: rd.yellow },
  chipDash: { borderWidth: 1.5, borderStyle: "dashed", borderColor: "#d9cfb8", borderRadius: 6, paddingHorizontal: 10, paddingVertical: 4 },
  chipDashOn: { borderColor: "rgba(122,90,0,0.5)" },
  chipText: { fontFamily: rf.bold, fontSize: 13.5, color: rd.ink },
  grid: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 20, paddingTop: 6 },
  pol: { backgroundColor: rd.white, padding: 6, paddingBottom: 8, borderRadius: 3, shadowColor: "#503c14", shadowOpacity: 0.16, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  tape: { position: "absolute", top: -8, left: "50%", marginLeft: -24, width: 48, height: 16, transform: [{ rotate: "-3deg" }], zIndex: 2 },
  photo: { overflow: "hidden", backgroundColor: rd.field },
  stampAt: { position: "absolute", left: 6, top: 6 },
  rate: { backgroundColor: rd.yellow, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, borderWidth: 2, borderColor: rd.white },
  rateText: { fontFamily: rf.bold, fontSize: 11.5, color: rd.ink },
  give: {
    position: "absolute",
    right: 5,
    bottom: 5,
    width: 32,
    height: 32,
    borderWidth: 2,
    borderColor: rd.white,
    overflow: "hidden",
    backgroundColor: rd.field,
    transform: [{ rotate: "6deg" }],
  },
  title: { fontFamily: rf.bold, fontSize: 13.5, color: rd.ink, marginTop: 7 },
  sub: { fontFamily: rf.regular, fontSize: 12, color: rd.muted, marginTop: 1 },
});
