import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";

import { getActingOrgId } from "../src/api/org-context";
import { useOrganizations } from "../src/api/organizations";
import { useProfileMe, usePublicProfile } from "../src/api/profile";
import { useActiveTrades } from "../src/api/trades";
import type { ActiveTrade, Item } from "../src/api/types";
import { MascotEmptyState } from "../src/components/MascotEmptyState";
import { RdChevron } from "../src/components/profile/glyphs";
import { offersPerItem } from "../src/components/profile/profile-data";
import { dayOf } from "../src/components/profile/RdProfile";
import * as present from "../src/components/trades/present";
import { RdScreenHead } from "../src/components/trades/RdScreenHead";
import { Tappable } from "../src/components/Tappable";
import { bracketOf } from "../src/lib/brackets";
import { goBack } from "../src/lib/go-back";
import { sizedImage } from "../src/media/image-url";
import { rd, rf } from "../src/theme/redesign";
import { PAPER } from "../src/components/paper-kit";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** "Sat, 3 PM" or "Sat, 3:30 PM". */
function meetLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const h = d.getHours() % 12 || 12;
  const m = d.getMinutes();
  return `${WEEKDAYS[d.getDay()]}, ${h}${m ? `:${String(m).padStart(2, "0")}` : ""} ${d.getHours() < 12 ? "AM" : "PM"}`;
}
function first(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}
/** "2 hours ago", "3 days ago". */
function ago(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "just now";
  const h = Math.floor(ms / 3_600_000);
  if (h < 1) return "just now";
  if (h < 24) return `${h} ${h === 1 ? "hour" : "hours"} ago`;
  const d = Math.floor(h / 24);
  return `${d} ${d === 1 ? "day" : "days"} ago`;
}

type Row = { item: Item; sub: string; status: string; dot: string; dim?: boolean; grey?: boolean; onPress: () => void };

/**
 * YOUR LISTINGS (board 8b): "Manage" on your profile. Everything you have
 * posted, grouped Live, In review, In a trade, Traded and Expired, each row
 * saying what is happening with it.
 */
export default function MyListingsScreen() {
  const router = useRouter();
  const me = useProfileMe();
  const { data: orgs } = useOrganizations();
  const actingId = getActingOrgId();
  const shopUserId = actingId ? orgs?.data.organizations.find((o) => o.id === actingId)?.orgUserId : undefined;
  const shop = usePublicProfile(shopUserId);
  const trades = useActiveTrades();

  const items: Item[] = (shopUserId ? shop.data?.items : me.data?.items) ?? [];
  const loading = shopUserId ? shop.isPending : me.isPending;
  const offers = offersPerItem(trades.data?.offers);
  const tradeFor = (id: string): ActiveTrade | undefined =>
    trades.data?.trades.find((t) => t.requestedItem.id === id || t.offeredItem?.id === id);

  const openPost = (item: Item) => router.push({ pathname: "/post-view", params: { id: item.id } });
  const bracket = (item: Item) => (item.valueLeaves === null ? item.categoryLabel : `Bracket ${bracketOf(item.valueLeaves)}`);
  const food = (item: Item) => item.perishable
    ? `Food${item.perishable.quantity ? ` · ${item.perishable.quantity} ${item.perishable.quantityUnit ?? "pieces"}` : ""}`
    : null;

  const live: Row[] = [];
  const review: Row[] = [];
  const inTrade: Row[] = [];
  const traded: Row[] = [];
  const expired: Row[] = [];
  for (const item of items) {
    if (item.status === "AVAILABLE") {
      const n = offers.get(item.id) ?? 0;
      live.push({ item, sub: `${food(item) ?? bracket(item)} · posted ${dayOf(item.createdAt)}`, status: n > 0 ? `${n} ${n === 1 ? "offer" : "offers"} waiting` : "No offers yet", dot: rd.green, grey: n === 0, onPress: () => openPost(item) });
    } else if (item.status === "PENDING_REVIEW" || item.status === "VALUE_REJECTED") {
      const rejected = item.status === "VALUE_REJECTED";
      review.push({ item, sub: `${bracket(item)} · posted ${dayOf(item.createdAt)}`, status: rejected ? "Value not approved · Fix it" : "Waiting for a value check", dot: rejected ? rd.red : rd.gold, onPress: () => router.push({ pathname: "/listing-review", params: { id: item.id } }) });
    } else if (item.status === "IN_TRADE") {
      const t = tradeFor(item.id);
      const plan = t?.meetup;
      inTrade.push({
        item,
        sub: t ? `${bracket(item)} · with ${first(t.counterparty.name)}` : bracket(item),
        status: plan ? `Meeting ${meetLabel(plan.at)} at ${plan.hub.name}` : "Plan the meetup",
        dot: rd.check,
        onPress: () => (t ? router.push(present.tradeHref(t.id) as never) : openPost(item)),
      });
    } else if (item.status === "TRADED" || item.status === "OWNED") {
      traded.push({ item, sub: item.status === "OWNED" ? `${bracket(item)} · got in a trade` : bracket(item), status: item.status === "OWNED" ? "Yours · Relist" : "Traded", dot: "#8a8f85", dim: item.status === "TRADED", onPress: () => router.push({ pathname: "/item", params: { id: item.id } }) });
    } else if (item.status === "EXPIRED") {
      expired.push({ item, sub: food(item) ?? bracket(item), status: `Expired ${item.perishable ? ago(item.perishable.expiresAt) : ""} · Relist`.replace("  ", " "), dot: rd.red, dim: true, onPress: () => router.push({ pathname: "/listing-review", params: { id: item.id } }) });
    }
  }
  const sections: [string, Row[]][] = [["Live", live], ["In review", review], ["In a trade", inTrade], ["Traded", traded], ["Expired", expired]];

  return (
    <View style={s.screen}>
      <RdScreenHead title="Your listings" onBack={() => goBack(router)} />
      {loading ? (
        <ActivityIndicator color={rd.green} style={{ marginTop: 40 }} />
      ) : items.length === 0 ? (
        <MascotEmptyState pose="box" size={100} title="Nothing posted yet" message="Post something you don't use any more." action={{ label: "Post an item", onPress: () => router.push("/post-item") }} />
      ) : (
        <ScrollView
          refreshControl={<RefreshControl refreshing={me.isRefetching || shop.isRefetching} onRefresh={() => { void me.refetch(); void shop.refetch(); void trades.refetch(); }} tintColor={rd.green} />}
          contentContainerStyle={{ paddingBottom: 32 }}
        >
          {sections.filter(([, rows]) => rows.length > 0).map(([title, rows]) => (
            <View key={title}>
              <Text style={s.section}>{`${title} · ${rows.length}`}</Text>
              {rows.map((r) => (
                <Tappable key={r.item.id} onPress={r.onPress} accessibilityRole="button" accessibilityLabel={`${r.item.title}. ${r.status}`} style={s.row}>
                  {r.item.images[0]
                    ? <Image source={{ uri: sizedImage(r.item.images[0], "thumb") }} contentFit="cover" style={[s.photo, r.dim && { opacity: 0.55 }]} />
                    : <View style={[s.photo, { backgroundColor: rd.control }]} />}
                  <View style={s.text}>
                    <Text style={s.title} numberOfLines={1}>{r.item.title}</Text>
                    <Text style={s.sub} numberOfLines={1}>{r.sub}</Text>
                    <View style={s.statusRow}>
                      <View style={[s.dot, { backgroundColor: r.dot }]} />
                      <Text style={[s.status, r.grey && { color: rd.muted }]} numberOfLines={1}>{r.status}</Text>
                    </View>
                  </View>
                  <RdChevron size={18} color="#8a8f85" />
                </Tappable>
              ))}
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PAPER },
  section: { paddingTop: 14, paddingHorizontal: 16, paddingBottom: 4, fontFamily: rf.bold, fontSize: 13, color: rd.muted },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 16 },
  photo: { width: 64, height: 64, borderRadius: 8 },
  text: { flex: 1, minWidth: 0 },
  title: { fontFamily: rf.semi, fontSize: 15, color: rd.ink },
  sub: { fontFamily: rf.regular, fontSize: 13, color: rd.muted, marginTop: 1 },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 3 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  status: { flexShrink: 1, fontFamily: rf.regular, fontSize: 13, color: rd.ink },
});
