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
import { ChevronRightIcon } from "../../src/components/icons";
import * as present from "../../src/components/trades/present";
import { CachedLabel, TradesErrorPanel, TradesSkeleton } from "../../src/components/trades/states";
import { ActiveList, DoneList, SentList, sentHasNews } from "../../src/components/trades/TabLists";
import { useWithdraw } from "../../src/components/trades/useWithdraw";
import { bracketOf } from "../../src/lib/brackets";
import { clockTime } from "../../src/lib/format";
import { useLiveDerived } from "../../src/lib/live-clock";
import { MASCOT } from "../../src/media/mascots";
import { sizedImage } from "../../src/media/image-url";
import { usePullToRefresh } from "../../src/lib/pull-to-refresh";
import { useTradeLiveness } from "../../src/lib/trade-liveness";
import { rd, rf } from "../../src/theme/redesign";
import { useDockScroll, useDockSpace } from "../../src/lib/dock";

/**
 * The Trades tab, redesign phase 3 (board 4).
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

  const TABS: { id: TabId; label: string }[] = [
    { id: "needs", label: "Needs you" },
    { id: "sent", label: "Sent" },
    { id: "active", label: "Active" },
    { id: "done", label: "Done" },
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
        {/* Board 4: a segmented control, four equal tabs (Nov 2026). */}
        <View style={s.seg} accessibilityRole="tablist">
          {TABS.map((x) => {
            const on = tab === x.id;
            const dot = x.id === "sent" && sentNews && !on;
            return (
              <Tappable
                key={x.id}
                onPress={() => setTab(x.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={dot ? `${x.label}, new` : x.id === "needs" && model.needsToday.length > 0 ? `${x.label}, ${model.needsToday.length}` : x.label}
                style={[s.segItem, on && s.segOn]}
              >
                <Text style={[s.segText, on && s.segTextOn]} numberOfLines={1}>{x.label}</Text>
                {dot ? <View style={s.segDot} /> : null}
              </Tappable>
            );
          })}
        </View>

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
                {groups.map((g) => (
                  <OfferGroupRow
                    key={g.postId}
                    group={g}
                    onPress={() =>
                      router.push(
                        (g.offers.length === 1
                          ? present.offerHref(g.offers[0]!.id)
                          : `/listing-offers?id=${encodeURIComponent(g.postId)}`) as never,
                      )
                    }
                  />
                ))}
              </>
            ) : null}
            {groups.length > 0 && meetups.length > 0 ? <View style={s.rule} /> : null}
            {meetups.length > 0 ? (
              <>
                <Text style={s.h2}>Meetups</Text>
                {meetups.map((item) => (
                  <TradeRow
                    key={item.key}
                    trade={"trade" in item ? item.trade : null}
                    item={item}
                    phase={item.kind === "code" ? codePhases.get(item.trade.id) : undefined}
                    onOpen={(href) => router.push(href as never)}
                    onMessage={message}
                  />
                ))}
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

const FACE_TINTS = ["#e7d3f5", "#f6d35a", "#cfe3c8", "#f4efe4"];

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

function Face({ name, avatar, i, size = 26 }: { name: string; avatar: string | null; i: number; size?: number }) {
  const style = [
    s.face,
    { width: size, height: size, borderRadius: size / 2, backgroundColor: FACE_TINTS[i % FACE_TINTS.length], marginLeft: i ? -8 : 0 },
  ];
  return avatar ? (
    <Image source={{ uri: sizedImage(avatar, "thumb") }} contentFit="cover" style={style} />
  ) : (
    <View style={style}>
      <Text style={s.faceText}>{name.trim().charAt(0).toUpperCase()}</Text>
    </View>
  );
}

/** "4 offers on your Jansport backpack", faces, the newest one. */
function OfferGroupRow({ group, onPress }: { group: OfferGroup; onPress: () => void }) {
  const n = group.offers.length;
  const newest = group.offers[0]!;
  const what = newest.offeredItems[0]?.title ?? (newest.offeredLeaves ? `${newest.offeredLeaves} points` : "offer");
  const who = `${firstName(newest.counterparty.name)}'s ${what}`;
  const bracket = newest.offeredBracket ?? (newest.offeredItems[0]?.valueLeaves != null ? bracketOf(newest.offeredItems[0].valueLeaves) : null);
  const title = `${n} ${n === 1 ? "offer" : "offers"} on your ${group.title}`;
  return (
    <Tappable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${title}. Newest: ${who}.`} style={s.row} pressedStyle={{ opacity: 0.7 }}>
      <View style={s.photo}>
        {group.image ? <Image source={{ uri: sizedImage(group.image, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
        <Text style={s.rowTitle} numberOfLines={2}>
          {title}
        </Text>
        {n > 1 ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ flexDirection: "row" }}>
              {group.offers.slice(0, 4).map((o, i) => (
                <Face key={o.id} name={o.counterparty.name} avatar={o.counterparty.avatar} i={i} />
              ))}
            </View>
            <Text style={[s.sub, { flex: 1 }]} numberOfLines={1}>{`Newest: ${who} · ${short(newest.createdAt)}`}</Text>
          </View>
        ) : (
          <Text style={s.sub} numberOfLines={1}>
            {[who, bracket !== null ? `Bracket ${bracket}` : null, short(newest.createdAt)].filter(Boolean).join(" · ")}
          </Text>
        )}
      </View>
      <ChevronRightIcon size={18} stroke={2} color={rd.muted} />
    </Tappable>
  );
}

/** The item the viewer gets from a trade, for the row's photo and words. */
function yourSide(trade: ActiveTrade) {
  return trade.direction === "sent" ? trade.requestedItem : (trade.offeredItem ?? trade.requestedItem);
}

/**
 * One trade as a row (board 4's Meetups): the item, the partner's initial on
 * it, one sentence, when, and [main action][Message].
 */
function TradeRow({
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
  const thing = yourSide(trade);
  const thingTitle = thing.title.charAt(0).toLowerCase() + thing.title.slice(1);
  const href = present.tradeHref(trade.id);
  const plan = trade.meetup;
  const state = trade.status === "ACCEPTED" ? meetupState(trade) : null;

  let line: React.ReactNode;
  let when: string;
  let main: { label: string; href: string; yellow?: boolean };

  if (item?.kind === "trade-request" || trade.status === "PENDING") {
    line = (
      <>
        <Text style={s.b}>{partner}</Text>
        {` wants to swap for your ${thingTitle}.`}
      </>
    );
    when = short(trade.createdAt);
    main = { label: "Review", href };
  } else if (trade.status === "CONFIRMING") {
    const live = (phase ?? (trade.codesLive ? "live" : "expired")) === "live";
    line = (
      <>
        {"Swap codes with "}
        <Text style={s.b}>{partner}</Text>
        {plan ? (
          <>
            {" at "}
            <Text style={s.b}>{plan.hub.name}</Text>
          </>
        ) : null}
        {"."}
      </>
    );
    when = live ? "Codes are open now" : "Codes ran out, open new ones at the hub";
    main = { label: "Show code", href, yellow: true };
  } else if (state === "agreed" && plan) {
    line = (
      <>
        {"Meet "}
        <Text style={s.b}>{partner}</Text>
        {" at "}
        <Text style={s.b}>{plan.hub.name}</Text>
        {` for the ${thingTitle}.`}
      </>
    );
    when = `${meetWhen(plan.at)} · agreed`;
    main = { label: "I'm here", href: `${href}&here=1`, yellow: true };
  } else if (state === "yours-to-answer" && plan) {
    line = (
      <>
        <Text style={s.b}>{partner}</Text>
        {" suggested "}
        <Text style={s.b}>{plan.hub.name}</Text>
        {` for the ${thingTitle}.`}
      </>
    );
    when = meetWhen(plan.at);
    main = { label: "Answer", href };
  } else if (plan) {
    line = (
      <>
        {"You suggested "}
        <Text style={s.b}>{plan.hub.name}</Text>
        {" to "}
        <Text style={s.b}>{partner}</Text>
        {` for the ${thingTitle}.`}
      </>
    );
    when = `${meetWhen(plan.at)} · waiting for ${partner}`;
    main = { label: "Open", href };
  } else {
    line = (
      <>
        {"Plan where to meet "}
        <Text style={s.b}>{partner}</Text>
        {` for the ${thingTitle}.`}
      </>
    );
    when = `Accepted ${short(trade.createdAt)} ago`;
    main = { label: "Plan meetup", href };
  }

  return (
    <View style={[s.row, { alignItems: "flex-start" }]}>
      <Tappable onPress={() => onOpen(href)} accessibilityRole="button" accessibilityLabel={`Open the trade with ${trade.counterparty.name}`} style={s.round}>
        <View style={[s.photo, { borderRadius: 36 }]}>
          {thing.image ? <Image source={{ uri: sizedImage(thing.image, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
        </View>
        <View style={s.roundBadge}>
          <Text style={s.roundBadgeText}>{partner.charAt(0).toUpperCase()}</Text>
        </View>
      </Tappable>
      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
        <Text style={s.line}>{line}</Text>
        <Text style={s.sub}>{when}</Text>
        <View style={s.actions}>
          <Tappable
            onPress={() => onOpen(main.href)}
            accessibilityRole="button"
            style={[s.action, main.yellow ? s.actionYellow : s.actionGreen]}
            pressedStyle={{ opacity: 0.8 }}
          >
            <Text style={[s.actionText, !main.yellow && { color: rd.white }]}>{main.label}</Text>
          </Tappable>
          <Tappable onPress={() => onMessage(trade)} accessibilityRole="button" style={[s.action, s.actionGrey]} pressedStyle={{ opacity: 0.8 }}>
            <Text style={s.actionText}>Message</Text>
          </Tappable>
        </View>
      </View>
    </View>
  );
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
  seg: { flexDirection: "row", gap: 4, backgroundColor: rd.field, borderRadius: 12, padding: 4 },
  segItem: { flex: 1, height: 38, borderRadius: 9, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 },
  segOn: { backgroundColor: rd.white, shadowColor: "#12140f", shadowOpacity: 0.14, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  segText: { fontFamily: rf.semi, fontSize: 14, color: rd.ink2 },
  segTextOn: { fontFamily: rf.bold, color: rd.ink },
  segDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: rd.red },
  pills: { gap: 8, alignItems: "center" },
  pill: { backgroundColor: rd.control, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  pillOn: { backgroundColor: rd.field },
  pillText: { fontFamily: rf.semi, fontSize: 14, color: rd.ink },
  pillTextOn: { fontFamily: rf.bold },
  h2: { fontFamily: rf.bold, fontSize: 16, color: rd.ink },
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
