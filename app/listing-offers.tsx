import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useProfileMe } from "../src/api/profile";
import { useListingOffers } from "../src/api/trades";
import type { LiveOffer } from "../src/api/types";
import { MascotEmptyState } from "../src/components/MascotEmptyState";
import { Tappable } from "../src/components/Tappable";
import { firstName, offerRelation } from "../src/components/trades/listing-ui";
import { OFFER_REPLY_DAYS } from "../src/components/offer/copy";
import { RdBack } from "../src/components/market/glyphs";
import { rd, rf } from "../src/theme/redesign";
import { TradesErrorPanel, TradesSkeleton } from "../src/components/trades/states";
import { bracketOf } from "../src/lib/brackets";
import { usePullToRefresh } from "../src/lib/pull-to-refresh";
import { useTradeLiveness } from "../src/lib/trade-liveness";
import { TIER_ORDER } from "../src/lib/trust";
import { sizedImage } from "../src/media/image-url";
import { PAPER } from "../src/components/paper-kit";

/**
 * One listing's offer inbox (Nov 2026). Opened from a listing card on the
 * Trades tab; every PENDING offer received on this item, to compare at a
 * glance. Tapping one opens the trade screen's offer view, which decides it.
 *
 * Reads its own `offersFor` query rather than filtering the Trades feed, so a
 * busy listing is never cut short by the 50-row cap that feed shares across
 * every listing.
 */

type Filter = "all" | "same" | "bridge";
type SortId = "best" | "newest" | "trust" | "value";

const SORTS: { id: SortId; label: string }[] = [
  { id: "best", label: "Best match" },
  { id: "newest", label: "Newest" },
  { id: "trust", label: "Most trusted" },
  { id: "value", label: "Highest value" },
];

const tierRank = (o: LiveOffer) =>
  o.counterparty.trustTier ? TIER_ORDER.indexOf(o.counterparty.trustTier) : -1;
const valueOf = (o: LiveOffer) => o.offeredItems[0]?.valueLeaves ?? 0;
const time = (o: LiveOffer) => Date.parse(o.createdAt);

const SORT_FNS: Record<SortId, (a: LiveOffer, b: LiveOffer) => number> = {
  // Same bracket first (free, no fee either way), then ones where THEY pay,
  // then ones where you would pay; inside each, the more trusted trader first.
  best: (a, b) => {
    const order = { same: 0, below: 1, above: 2 } as const;
    return (
      order[offerRelation(a).kind] - order[offerRelation(b).kind] ||
      tierRank(b) - tierRank(a) ||
      time(b) - time(a)
    );
  },
  newest: (a, b) => time(b) - time(a),
  trust: (a, b) => tierRank(b) - tierRank(a) || (b.counterparty.rating ?? 0) - (a.counterparty.rating ?? 0),
  value: (a, b) => valueOf(b) - valueOf(a),
};

function sortOffers(offers: LiveOffer[], sort: SortId, filter: Filter): LiveOffer[] {
  return offers
    .filter((o) =>
      filter === "all" ? true : filter === "same" ? offerRelation(o).kind === "same" : offerRelation(o).kind !== "same",
    )
    .sort(SORT_FNS[sort]);
}

function ago(iso: string): string {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (m < 60) return `${m}m`;
  if (m < 1440) return `${Math.round(m / 60)}h`;
  return `${Math.round(m / 1440)}d`;
}

export default function ListingOffersScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const offers = useListingOffers(id);
  const profile = useProfileMe();
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<SortId>("best");

  const { refreshing, onRefresh } = usePullToRefresh(() => offers.refetch());
  useTradeLiveness(offers.refetch);

  const all = offers.data ?? [];
  const sameCount = all.filter((o) => offerRelation(o).kind === "same").length;
  const shown = useMemo(() => sortOffers(all, sort, filter), [all, sort, filter]);

  // The listing's own row if the profile has it; else what any offer says
  // about it. Either is enough for the header.
  const item = profile.data?.items.find((i) => i.id === id);
  const post = all[0]?.post;
  const title = item?.title ?? post?.title ?? "Offers";
  const value = item?.valueLeaves ?? post?.valueLeaves ?? null;

  const cycleSort = () => {
    const i = SORTS.findIndex((x) => x.id === sort);
    setSort(SORTS[(i + 1) % SORTS.length].id);
  };
  // Order the trade screen's "Next offer" walks: the list as shown now.
  const order = shown.map((o) => o.id).join(",");

  const noun = title.trim().split(/\s+/).slice(-1)[0]?.toLowerCase() ?? "item";
  const image = item?.images[0] ?? post?.image ?? null;
  const headSub = ["Your listing", value != null ? `Bracket ${bracketOf(value)}` : null, `${all.length} ${all.length === 1 ? "offer" : "offers"}`]
    .filter(Boolean)
    .join(" · ");

  return (
    <View style={[s.screen, { paddingTop: insets.top }]}>
      <View style={s.head}>
        <Tappable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back" style={s.back}>
          <RdBack size={22} color={rd.ink} />
        </Tappable>
        <View style={s.headThumb}>
          {image ? <Image source={{ uri: sizedImage(image, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.headTitle} numberOfLines={1} accessibilityRole="header">
            {title}
          </Text>
          <Text style={s.headSub} numberOfLines={1}>
            {headSub}
          </Text>
        </View>
      </View>

      <View style={s.chips} accessibilityRole="tablist" accessibilityLabel="Filter offers">
        {(
          [
            ["all", "All", all.length],
            ["same", "Same bracket", sameCount],
            ["bridge", "Bridge", all.length - sameCount],
          ] as const
        ).map(([fid, label, count]) => {
          const on = filter === fid;
          return (
            <Tappable
              key={fid}
              onPress={() => setFilter(fid)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={[s.chip, on && s.chipOn]}
              pressedStyle={{ opacity: 0.8 }}
            >
              <Text style={[s.chipText, on && { color: rd.white }]}>{`${label} ${count}`}</Text>
            </Tappable>
          );
        })}
      </View>
      <View style={s.sortRow}>
        <Text style={s.hint} numberOfLines={1}>{`Tap an offer to compare it with your ${noun}`}</Text>
        <Tappable
          onPress={cycleSort}
          accessibilityRole="button"
          accessibilityLabel={`Sorted by ${SORTS.find((x) => x.id === sort)!.label}. Change sort`}
          hitSlop={10}
        >
          <Text style={s.sort}>{`${SORTS.find((x) => x.id === sort)!.label} ▾`}</Text>
        </Tappable>
      </View>

      {offers.isPending && !offers.data ? (
        <TradesSkeleton />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: 40 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={rd.muted} colors={[rd.green]} />}
        >
          {offers.isError ? <TradesErrorPanel onRetry={() => void offers.refetch()} /> : null}

          {shown.map((o, i) => (
            <OfferRow
              key={o.id}
              offer={o}
              tint={i}
              onPress={() =>
                router.push(
                  `/trade?offer=${encodeURIComponent(o.id)}&listing=${encodeURIComponent(id ?? "")}&order=${encodeURIComponent(order)}`,
                )
              }
            />
          ))}

          {offers.data && shown.length === 0 ? (
            all.length === 0 ? (
              <MascotEmptyState pose="search" title="No offers yet" message="When someone offers an item for this, it shows up here." size={110} />
            ) : (
              <MascotEmptyState pose="search" title="Nothing in this group" message="Switch to All to see every offer on this item." size={110} />
            )
          ) : null}

          {all.length > 0 ? (
            <Text style={s.foot}>
              Accepting one declines the others, and those traders are told. Offers you don&apos;t answer expire after{" "}
              {OFFER_REPLY_DAYS} days.
            </Text>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

const TINTS = ["#e7d3f5", "#f6d35a", "#cfe3c8", "#f4efe4"];

/** "Bracket 2 · no fee", "Bracket 3 · one above yours · you'd pay 10 points". */
function feeLine(offer: LiveOffer, bracket: number | null): string {
  const r = offerRelation(offer);
  const b = bracket != null ? `Bracket ${bracket}` : "No value yet";
  if (r.kind === "same") return `${b} · no fee`;
  const fee = r.fee ? `${r.fee} points` : "the fee";
  return r.kind === "above"
    ? `${b} · one above yours · you'd pay ${fee}`
    : `${b} · one below yours · ${firstName(offer.counterparty.name)} pays ${fee}`;
}

function OfferRow({ offer, tint, onPress }: { offer: LiveOffer; tint: number; onPress: () => void }) {
  const item = offer.offeredItems[0];
  const v = item?.valueLeaves ?? null;
  const bracket = offer.offeredBracket ?? (v != null ? bracketOf(v) : null);
  const who = offer.counterparty;
  const reviews = who.reviewCount ?? 0;
  const trades = who.tradeCount ?? 0;
  const tradeText = trades > 0 ? `${trades} ${trades === 1 ? "trade" : "trades"}` : null;
  const trust =
    reviews > 0 && (who.rating ?? 0) > 0
      ? [`${(who.rating ?? 0).toFixed(1)}`, tradeText ?? `${reviews} ${reviews === 1 ? "review" : "reviews"}`].join(" · ")
      : tradeText ?? "New trader";
  // A counter to an offer you sent says so first (1 Dec 2026).
  const fee = `${offer.counterOf ? "Counter · " : ""}${feeLine(offer, bracket)}`;
  return (
    <Tappable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${item?.title ?? "An item"}, ${fee}, from ${who.name}, ${trust}. Open to compare.`}
      style={s.row}
      pressedStyle={{ backgroundColor: rd.canvas }}
    >
      <View style={s.photo}>
        {item?.image ? <Image source={{ uri: sizedImage(item.image, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Text style={s.title} numberOfLines={2}>
          {item?.title ?? (offer.offeredLeaves ? `${offer.offeredLeaves} points` : "An item")}
        </Text>
        <Text style={s.fee} numberOfLines={2}>
          {fee}
        </Text>
        <View style={s.who}>
          {who.avatar ? (
            <Image source={{ uri: sizedImage(who.avatar, "thumb") }} contentFit="cover" style={s.face} />
          ) : (
            <View style={[s.face, { backgroundColor: TINTS[tint % TINTS.length] }]}>
              <Text style={s.faceText}>{who.name.trim().charAt(0).toUpperCase()}</Text>
            </View>
          )}
          <Text style={s.whoText} numberOfLines={1}>
            <Text style={s.whoName}>{who.name}</Text>
            {who.premium ? <Text style={s.premium}>{" PREMIUM "}</Text> : null}
            {` · ${trust}`}
          </Text>
        </View>
      </View>
      <Text style={s.ago}>{ago(offer.createdAt)}</Text>
    </Tappable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PAPER },
  head: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 8, paddingBottom: 8, paddingLeft: 4, paddingRight: 12 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  headThumb: { width: 40, height: 40, borderRadius: 8, overflow: "hidden", backgroundColor: rd.field },
  headTitle: { fontFamily: rf.bold, fontSize: 17, color: rd.ink },
  headSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  chips: { flexDirection: "row", gap: 8, paddingTop: 4, paddingHorizontal: 16, paddingBottom: 10, alignItems: "center" },
  chip: { borderWidth: 1, borderColor: rd.chipLine, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 7 },
  chipOn: { backgroundColor: rd.ink, borderColor: rd.ink },
  chipText: { fontFamily: rf.semi, fontSize: 13.5, color: rd.ink },
  sortRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: rd.line,
  },
  hint: { flex: 1, fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  sort: { fontFamily: rf.bold, fontSize: 13, color: rd.ink },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: rd.lineSoft,
  },
  photo: { width: 72, height: 72, borderRadius: 10, overflow: "hidden", backgroundColor: rd.field },
  title: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  fee: { fontFamily: rf.regular, fontSize: 12.5, color: rd.ink2 },
  who: { flexDirection: "row", alignItems: "center", gap: 6 },
  face: { width: 20, height: 20, borderRadius: 10, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  faceText: { fontFamily: rf.bold, fontSize: 10, color: rd.ink },
  whoText: { flex: 1, fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  whoName: { fontFamily: rf.bold, color: rd.ink },
  premium: { fontFamily: rf.bold, fontSize: 9.5, color: rd.ink, backgroundColor: rd.yellow },
  ago: { alignSelf: "flex-start", fontFamily: rf.regular, fontSize: 12, color: "#8a8f85" },
  foot: { paddingVertical: 14, paddingHorizontal: 16, fontFamily: rf.regular, fontSize: 12.5, lineHeight: 18, color: rd.muted },
});
