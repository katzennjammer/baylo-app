import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";

import { ApiError } from "../../src/api/client";
import { buildTradesModel, meetupState, useActiveTrades, useTradeHistory, type NeedsItem } from "../../src/api/trades";
import type { ActiveTrade, LiveOffer } from "../../src/api/types";
import { MascotEmptyState } from "../../src/components/MascotEmptyState";
import { Splash } from "../../src/components/Splash";
import { Tappable } from "../../src/components/Tappable";
import { TradesHost } from "../../src/components/trades/chrome";
import { firstName } from "../../src/components/trades/listing-ui";
import * as present from "../../src/components/trades/present";
import { CachedLabel, TradesErrorPanel, TradesSkeleton } from "../../src/components/trades/states";
import { ActiveList, DoneList, SentList, TAG, TradeCard, TradeProgress, sentHasNews } from "../../src/components/trades/TabLists";
import { useWithdraw } from "../../src/components/trades/useWithdraw";
import { bracketOf } from "../../src/lib/brackets";
import { clockTime } from "../../src/lib/format";
import { useLiveDerived } from "../../src/lib/live-clock";
import { MASCOT } from "../../src/media/mascots";
import { usePullToRefresh } from "../../src/lib/pull-to-refresh";
import { useTradeLiveness } from "../../src/lib/trade-liveness";
import { rd, rf } from "../../src/theme/redesign";
import { useDockScroll, useDockSpace } from "../../src/lib/dock";

/**
 * The Trades tab, redesign phase 3 (board 4), with design B "Trade cards"
 * (chips with counts, one card per trade) from 30 Nov 2026.
 *
 *   Needs you · N   offers for you, one row per listing (a listing with one
 *                   offer opens that offer, more open the listing's inbox),
 *                   then Meetups: codes, meetings, hubs to settle, swap
 *                   requests, each with its one action and Message
 *   Sent            offers you made and trades waiting on the other person
 *   Active          every accepted trade, whoever's move it is
 *   Done            finished and called-off trades
 *
 * The count on "Needs you" is `useNeedsTodayCount()`'s, the tab badge's.
 */

type TabId = "needs" | "sent" | "active" | "done";

/** Offers on one of your listings. */
interface OfferGroup {
  postId: string;
  title: string;
  image: string | null;
  offers: LiveOffer[];
}

export default function TradesScreen() {
  const router = useRouter();
  const dockSpace = useDockSpace();
  const onDockScroll = useDockScroll();
  const [tab, setTab] = useState<TabId>("needs");

  const active = useActiveTrades();
  const history = useTradeHistory();
  const withdraw = useWithdraw();

  const model = useMemo(
    () => buildTradesModel({ active: active.data, history: history.data }),
    [active.data, history.data],
  );

  const received = useMemo(
    () => (active.data?.offers ?? []).filter((o) => o.direction === "received"),
    [active.data],
  );
  const groups = useMemo<OfferGroup[]>(() => {
    const by = new Map<string, OfferGroup>();
    for (const o of received) {
      const g = by.get(o.post.id) ?? { postId: o.post.id, title: o.post.title, image: o.post.image, offers: [] };
      g.offers.push(o);
      by.set(o.post.id, g);
    }
    const newest = (g: OfferGroup) => Math.max(...g.offers.map((o) => Date.parse(o.createdAt)));
    for (const g of by.values()) g.offers.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return [...by.values()].sort((a, b) => newest(b) - newest(a));
  }, [received]);

  // Everything but incoming offers: those are grouped above.
  const meetups = useMemo(() => model.needsToday.filter((i) => i.kind !== "offer"), [model]);
  const activeTrades = useMemo(
    () =>
      (active.data?.trades ?? [])
        .filter((t) => t.status === "ACCEPTED" || t.status === "CONFIRMING")
        .sort((a, b) => Date.parse(a.meetup?.at ?? a.updatedAt) - Date.parse(b.meetup?.at ?? b.updatedAt)),
    [active.data],
  );

  // Codes live 15 minutes, so a "Show code" row can go stale while this screen
  // sits open. The shared clock re-renders only when some row's phase changes.
  const codeTrades = useMemo(
    () => meetups.flatMap((item) => (item.kind === "code" ? [item.trade] : [])),
    [meetups],
  );
  const phaseKey = useLiveDerived(
    (now) => codeTrades.map((t) => present.codePhase(t, now)).join(","),
    codeTrades.length > 0,
  );
  const codePhases = useMemo(() => {
    const parts = phaseKey.split(",") as present.CodePhase[];
    return new Map(codeTrades.map((t, i) => [t.id, parts[i]]));
  }, [phaseKey, codeTrades]);

  // The spinner follows the GESTURE, not `isRefetching`: liveness and the push
  // channel refetch silently, and must not flick a pull indicator nobody pulled.
  const refetchAll = useCallback(
    () => Promise.all([active.refetch(), history.refetch()]),
    [active.refetch, history.refetch],
  );
  const { refreshing, onRefresh } = usePullToRefresh(refetchAll);
  useTradeLiveness(active.refetch);

  // A 401 means the session is being torn down by the (app) layout. An error
  // panel over that would blame the network for a sign-out.
  const apiError = active.error instanceof ApiError ? active.error : null;
  if (apiError?.code === "UNAUTHENTICATED") {
    return <Splash waitingOn="Signing you back in" />;
  }

  if (active.isPending && !active.data) {
    return (
      <TradesHost>
        <TradesSkeleton />
      </TradesHost>
    );
  }

  const failed = active.isError;
  const hasCache = !!active.data;
  const lastLoaded = active.dataUpdatedAt ? clockTime(active.dataUpdatedAt) : null;
  const goBrowse = () => router.push("/(app)/marketplace");
  const message = (trade: ActiveTrade) =>
    router.push({
      pathname: "/messages/thread",
      params: { partner: trade.counterparty.id, partnerName: trade.counterparty.name, partnerAvatar: trade.counterparty.avatar ?? "" },
    });

  const sentOffers = (active.data?.offers ?? []).filter((o) => o.direction === "sent");
  const sentRequests = (active.data?.trades ?? []).filter((t) => t.direction === "sent" && t.status === "PENDING");
  const sentNews = sentHasNews(sentOffers);

  const TABS: { id: TabId; label: string; count: number | null }[] = [
    { id: "needs", label: "Needs you", count: model.needsToday.length },
    { id: "sent", label: "Sent", count: sentOffers.filter((o) => o.status === "PENDING").length + sentRequests.length },
    { id: "active", label: "Active", count: activeTrades.length },
    { id: "done", label: "Done", count: null },
  ];

  return (
    <TradesHost>
      <ScrollView
        style={{ backgroundColor: rd.white }}
        contentContainerStyle={[s.page, { paddingBottom: 40 + dockSpace }]}
        onScroll={onDockScroll}
        scrollEventThrottle={16}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={rd.muted} colors={[rd.green]} />}
      >
        {/* Design B (john, 30 Nov 2026): chips with counts instead of the grey tabs. */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chipsScroll} contentContainerStyle={s.chips} accessibilityRole="tablist">
          {TABS.map((x) => {
            const on = tab === x.id;
            const dot = x.id === "sent" && sentNews && !on;
            const label = x.count != null && x.count > 0 ? `${x.label} · ${x.count}` : x.label;
            return (
              <Tappable
                key={x.id}
                onPress={() => setTab(x.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={dot ? `${label}, new` : label}
                style={[s.chip, on ? s.chipOn : s.chipOff]}
                pressedStyle={{ opacity: 0.8 }}
              >
                <Text style={[s.chipText, on && s.chipTextOn]} numberOfLines={1}>{label}</Text>
                {dot ? <View style={s.chipDot} /> : null}
              </Tappable>
            );
          })}
        </ScrollView>

        {failed ? (
          <>
            <TradesErrorPanel onRetry={() => void refetchAll()} />
            {hasCache && lastLoaded ? <CachedLabel clock={lastLoaded} /> : null}
          </>
        ) : null}

        {tab === "needs" ? (
          <>
            {groups.length > 0 ? (
              <>
                <Text style={s.h2}>Offers for you</Text>
                <View style={s.cards}>
                  {groups.map((g) => (
                    <OfferGroupCard
                      key={g.postId}
                      group={g}
                      onMessage={(o) =>
                        router.push({
                          pathname: "/messages/thread",
                          params: { partner: o.counterparty.id, partnerName: o.counterparty.name, partnerAvatar: o.counterparty.avatar ?? "" },
                        })
                      }
                      onPress={() =>
                        router.push(
                          (g.offers.length === 1
                            ? present.offerHref(g.offers[0]!.id)
                            : `/listing-offers?id=${encodeURIComponent(g.postId)}`) as never,
                        )
                      }
                    />
                  ))}
                </View>
              </>
            ) : null}
            {groups.length > 0 && meetups.length > 0 ? <View style={s.rule} /> : null}
            {meetups.length > 0 ? (
              <>
                <Text style={s.h2}>Meetups</Text>
                <View style={s.cards}>
                  {meetups.map((item) => (
                    <TradeNeedCard
                      key={item.key}
                      trade={"trade" in item ? item.trade : null}
                      item={item}
                      phase={item.kind === "code" ? codePhases.get(item.trade.id) : undefined}
                      onOpen={(href) => router.push(href as never)}
                      onMessage={message}
                    />
                  ))}
                </View>
              </>
            ) : null}
            {hasCache ? (
              <EndOfList
                title={groups.length + meetups.length > 0 ? "That's everything for now" : "Nothing needs you right now"}
                body="Chiggy will ping you when a new offer comes in."
              />
            ) : null}
          </>
        ) : null}

        {tab === "sent" ? (
          sentOffers.length === 0 && sentRequests.length === 0 && hasCache && !failed ? (
            <MascotEmptyState
              pose="search"
              title="No offers sent"
              message="Find something you'd like and offer one of your items for it. You'll see the reply here."
              action={{ label: "Browse the Market", onPress: goBrowse }}
            />
          ) : (
            <SentList
              offers={sentOffers}
              requests={sentRequests}
              onWithdrawOffer={(o) => withdraw.offer(o)}
              onWithdrawRequest={(t) => withdraw.request(t)}
            />
          )
        ) : null}

        {tab === "active" ? (
          activeTrades.length === 0 && hasCache ? (
            <EndOfList title="No trades in progress" body="When someone accepts your offer, or you accept theirs, the trade shows up here." />
          ) : (
            <ActiveList trades={activeTrades} />
          )
        ) : null}

        {tab === "done" ? (
          history.data && history.data.trades.length === 0 && !history.isError ? (
            <MascotEmptyState
              pose="leaf"
              title="No finished trades yet"
              message="When you and your trader both enter your codes, the trade is done and it's kept here."
            />
          ) : history.isPending && !history.data ? (
            <TradesSkeleton />
          ) : history.isError && !history.data ? (
            <TradesErrorPanel onRetry={() => void history.refetch()} />
          ) : (
            <DoneList trades={history.data?.trades ?? []} />
          )
        ) : null}
      </ScrollView>
    </TradesHost>
  );
}

/* ─────────────────────────── helpers ─────────────────────────── */

/** "now", "15m", "2h", "3d". */
function short(iso: string): string {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

/** "Sat, Nov 30 · 3:00 PM". */
function meetWhen(iso: string): string {
  const d = new Date(iso);
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  let h = d.getHours();
  const m = d.getMinutes().toString().padStart(2, "0");
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${days[d.getDay()]}, ${months[d.getMonth()]} ${d.getDate()} · ${h}:${m} ${ampm}`;
}

/**
 * Offers on one of your listings, as a trade card (design B): your listing and
 * the newest offered item side by side, a "New offer" tag on step one, then
 * Review offer and Message (one offer) or See all (several).
 */
function OfferGroupCard({ group, onPress, onMessage }: { group: OfferGroup; onPress: () => void; onMessage: (o: LiveOffer) => void }) {
  const n = group.offers.length;
  const newest = group.offers[0]!;
  const what = newest.offeredItems[0]?.title ?? (newest.offeredLeaves ? `${newest.offeredLeaves} points` : "an offer");
  const name = firstName(newest.counterparty.name);
  const bracket =
    newest.offeredBracket ?? (newest.offeredItems[0]?.valueLeaves != null ? bracketOf(newest.offeredItems[0].valueLeaves) : null);
  const title = n === 1 ? `${name} offers ${what}` : `${n} offers on your ${group.title}`;
  const sub =
    n === 1
      ? [`for your ${lowerFirst(group.title)}`, bracket !== null ? `Bracket ${bracket}` : null, short(newest.createdAt)]
          .filter(Boolean)
          .join(" · ")
      : `Newest: ${name}'s ${lowerFirst(what)} · ${short(newest.createdAt)}`;
  return (
    <TradeCard
      give={group.image}
      get={newest.offeredItems[0]?.image}
      title={title}
      sub={sub}
      onPress={onPress}
      buttons={
        n === 1
          ? [
              { label: "Review offer", onPress, tone: "yellow" },
              { label: "Message", onPress: () => onMessage(newest) },
            ]
          : [{ label: `See all ${n} offers`, onPress, tone: "yellow" }]
      }
    >
      <TradeProgress tag={n === 1 ? "New offer" : `${n} new offers`} tagBg={TAG.yours} at={0} />
    </TradeCard>
  );
}

const lowerFirst = (t: string) => (t ? t.charAt(0).toLowerCase() + t.slice(1) : t);

/**
 * One trade that needs you, as a trade card (design B): both items, one
 * sentence, a tag on the five-step bar, and [main action][Message].
 */
function TradeNeedCard({
  trade,
  item,
  phase,
  onOpen,
  onMessage,
}: {
  trade: ActiveTrade | null;
  item: NeedsItem | null;
  phase?: present.CodePhase;
  onOpen: (href: string) => void;
  onMessage: (trade: ActiveTrade) => void;
}) {
  if (!trade) return null;
  const partner = firstName(trade.counterparty.name);
  const get = trade.direction === "sent" ? trade.requestedItem : trade.offeredItem;
  const give = trade.direction === "sent" ? trade.offeredItem : trade.requestedItem;
  const thingTitle = lowerFirst((get ?? trade.requestedItem).title);
  const href = present.tradeHref(trade.id);
  const plan = trade.meetup;
  const state = trade.status === "ACCEPTED" ? meetupState(trade) : null;
  const today = !!plan && new Date(plan.at).toDateString() === new Date().toDateString();

  let title: string;
  let sub: string;
  let main: string;
  let mainHref = href;
  let tag: { text: string; bg: string };
  let at = 2;

  if (item?.kind === "trade-request" || trade.status === "PENDING") {
    title = `${partner} wants to swap`;
    sub = `for your ${lowerFirst(trade.requestedItem.title)} · ${short(trade.createdAt)}`;
    main = "Review";
    tag = { text: "Swap request", bg: TAG.yours };
    at = 0;
  } else if (trade.status === "CONFIRMING") {
    const live = (phase ?? (trade.codesLive ? "live" : "expired")) === "live";
    title = `Swap codes with ${partner}`;
    sub = [plan?.hub.name, live ? "codes are open now" : "codes ran out, open new ones at the hub"].filter(Boolean).join(" · ");
    main = "Show code";
    tag = { text: live ? "Codes open" : "Codes ran out", bg: TAG.yours };
    at = 3;
  } else if (state === "agreed" && plan) {
    title = `Meet ${partner} · ${clockOf(plan.at)}`;
    sub = `${plan.hub.name} · ${thingTitle}`;
    main = "I'm here";
    mainHref = `${href}&here=1`;
    tag = { text: today ? "Meetup today" : "Meetup set", bg: TAG.meet };
  } else if (state === "yours-to-answer" && plan) {
    title = `${partner} suggested ${plan.hub.name}`;
    sub = `${meetWhen(plan.at)} · ${thingTitle}`;
    main = "Answer";
    tag = { text: "Your call", bg: TAG.yours };
  } else if (plan) {
    title = `You suggested ${plan.hub.name}`;
    sub = `${meetWhen(plan.at)} · waiting for ${partner}`;
    main = "Open";
    tag = { text: `Waiting for ${partner}`, bg: TAG.wait };
  } else {
    title = `Plan where to meet ${partner}`;
    sub = `for the ${thingTitle} · accepted ${short(trade.createdAt)} ago`;
    main = "Plan meetup";
    tag = { text: "Plan meetup", bg: TAG.yours };
  }

  return (
    <TradeCard
      give={give?.image}
      get={get?.image}
      title={title}
      sub={sub}
      onPress={() => onOpen(href)}
      buttons={[
        { label: main, onPress: () => onOpen(mainHref), tone: "yellow" },
        { label: "Message", onPress: () => onMessage(trade) },
      ]}
    >
      <TradeProgress tag={tag.text} tagBg={tag.bg} at={at} />
    </TradeCard>
  );
}

/** "3:00 PM". */
function clockOf(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

function EndOfList({ title, body }: { title: string; body: string }) {
  return (
    <View style={s.end}>
      <Image source={MASCOT.box} contentFit="contain" style={{ width: 120, height: 120 }} accessible={false} />
      <Text style={s.endTitle}>{title}</Text>
      <Text style={s.endBody}>{body}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 40, gap: 14, flexGrow: 1 },
  chipsScroll: { marginHorizontal: -16, flexGrow: 0 },
  chips: { gap: 8, paddingHorizontal: 16 },
  chip: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1, flexDirection: "row", alignItems: "center", gap: 6 },
  chipOn: { backgroundColor: rd.ink, borderColor: rd.ink },
  chipOff: { borderColor: rd.chipLine },
  chipText: { fontFamily: rf.semi, fontSize: 14, color: rd.ink },
  chipTextOn: { fontFamily: rf.bold, color: rd.white },
  chipDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: rd.red },
  pills: { gap: 8, alignItems: "center" },
  pill: { backgroundColor: rd.control, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  pillOn: { backgroundColor: rd.field },
  pillText: { fontFamily: rf.semi, fontSize: 14, color: rd.ink },
  pillTextOn: { fontFamily: rf.bold },
  h2: { fontFamily: rf.bold, fontSize: 16, color: rd.ink },
  // The page has a 14 gap and each card a 10 top margin: pull the list up a little.
  cards: { marginTop: -12 },
  rule: { height: 1, backgroundColor: rd.line },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  photo: { width: 72, height: 72, borderRadius: 12, overflow: "hidden", backgroundColor: rd.field },
  rowTitle: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  sub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  face: { borderWidth: 2, borderColor: rd.white, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  faceText: { fontFamily: rf.bold, fontSize: 11, color: rd.ink },
  round: { width: 72, height: 72 },
  roundBadge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: rd.yellow,
    borderWidth: 2,
    borderColor: rd.white,
    alignItems: "center",
    justifyContent: "center",
  },
  roundBadgeText: { fontFamily: rf.bold, fontSize: 13, color: rd.ink },
  line: { fontFamily: rf.regular, fontSize: 14.5, lineHeight: 20, color: rd.ink },
  b: { fontFamily: rf.bold },
  actions: { flexDirection: "row", gap: 8 },
  action: { flex: 1, borderRadius: 8, paddingVertical: 9, alignItems: "center", justifyContent: "center" },
  actionYellow: { backgroundColor: rd.yellow },
  actionGreen: { backgroundColor: rd.green },
  actionGrey: { backgroundColor: rd.control },
  actionText: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  // Right under the list (or the tabs, when there is none), not pushed to the
  // foot of the page: with the dock there it read as lost at the bottom.
  end: { marginTop: 28, marginBottom: 18, alignItems: "center", gap: 6, paddingTop: 12 },
  endTitle: { fontFamily: rf.bold, fontSize: 15, color: rd.ink, textAlign: "center" },
  endBody: { fontFamily: rf.regular, fontSize: 13, color: rd.muted, textAlign: "center", maxWidth: 260 },
});
