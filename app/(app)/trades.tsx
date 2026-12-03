import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useCallback, useMemo } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";

import { ApiError } from "../../src/api/client";
import { buildTradesModel, meetupState, useActiveTrades, useTradeHistory, type NeedsItem } from "../../src/api/trades";
import type { ActiveTrade, LiveOffer } from "../../src/api/types";
import { Splash } from "../../src/components/Splash";
import { Tappable } from "../../src/components/Tappable";
import { TradesHost } from "../../src/components/trades/chrome";
import { ChevronRightIcon, Glyph } from "../../src/components/icons";
import { openDirections } from "../../src/components/map/directions";
import { sizedImage } from "../../src/media/image-url";
import { Circle, Path } from "react-native-svg";
import { firstName } from "../../src/components/trades/listing-ui";
import * as present from "../../src/components/trades/present";
import { CachedLabel, TradesErrorPanel, TradesSkeleton } from "../../src/components/trades/states";
import { bracketOf } from "../../src/lib/brackets";
import { clockTime } from "../../src/lib/format";
import { useLiveDerived } from "../../src/lib/live-clock";
import { MASCOT } from "../../src/media/mascots";
import { usePullToRefresh } from "../../src/lib/pull-to-refresh";
import { useTradeLiveness } from "../../src/lib/trade-liveness";
import { rd, rf } from "../../src/theme/redesign";
import { useDockScroll, useDockSpace } from "../../src/lib/dock";
import { PAPER } from "../../src/components/paper-kit";

/**
 * The Trades tab, design A "Next meetup first" (john, 30 Nov 2026).
 *
 * One scrolling page, no tabs:
 *   Next meetup     the soonest agreed meetup (or open swap codes) as a green
 *                   card: what, who, when, where; I'm here / Message / Directions
 *   Needs you · N   offers on your listings (one row per listing) and the
 *                   meetup steps that are yours to take
 *   In progress · N accepted trades waiting on the other person
 *   Sent · N        offers and swap requests you made
 *   See finished trades, a link to /trades-history
 *
 * Board 4's tabs (and design B's cards) lived here before; the shared rows for
 * them are still in src/components/trades/TabLists.tsx.
 */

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

  const active = useActiveTrades();
  const history = useTradeHistory();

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
  const message = (trade: ActiveTrade) =>
    router.push({
      pathname: "/messages/thread",
      params: { partner: trade.counterparty.id, partnerName: trade.counterparty.name, partnerAvatar: trade.counterparty.avatar ?? "" },
    });

  const sentOffers = (active.data?.offers ?? [])
    .filter((o) => o.direction === "sent")
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const sentRequests = (active.data?.trades ?? []).filter((t) => t.direction === "sent" && t.status === "PENDING");

  // Design A (john, 30 Nov 2026): the next meetup on top, then one page of
  // Needs you, In progress and Sent. No tabs; finished trades are a link.
  const next =
    activeTrades.find((t) => t.meetup && (t.status === "CONFIRMING" || meetupState(t) === "agreed")) ?? null;
  const needMeetups = meetups.filter((i) => !("trade" in i) || i.trade.id !== next?.id);
  const needIds = new Set(needMeetups.flatMap((i) => ("trade" in i ? [i.trade.id] : [])));
  const inProgress = activeTrades.filter((t) => t.id !== next?.id && !needIds.has(t.id));
  const needsCount = groups.length + needMeetups.length;
  const finished = history.data?.trades.length ?? null;
  const nothing = !next && needsCount === 0 && inProgress.length === 0 && sentOffers.length === 0 && sentRequests.length === 0;

  return (
    <TradesHost>
      <ScrollView
        style={{ backgroundColor: PAPER }}
        contentContainerStyle={[s.page, { paddingBottom: 40 + dockSpace }]}
        onScroll={onDockScroll}
        scrollEventThrottle={16}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={rd.muted} colors={[rd.green]} />}
      >
        {failed ? (
          <>
            <TradesErrorPanel onRetry={() => void refetchAll()} />
            {hasCache && lastLoaded ? <CachedLabel clock={lastLoaded} /> : null}
          </>
        ) : null}

        {next ? (
          <NextMeetup
            trade={next}
            phase={next.status === "CONFIRMING" ? codePhases.get(next.id) : undefined}
            onOpen={(href) => router.push(href as never)}
            onMessage={() => message(next)}
          />
        ) : null}

        {needsCount > 0 ? (
          <View>
            <SectionHead title="Needs you" count={needsCount} tone={rd.red} />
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
            {needMeetups.map((item) => (
              <NeedRow
                key={item.key}
                trade={"trade" in item ? item.trade : null}
                item={item}
                phase={item.kind === "code" ? codePhases.get(item.trade.id) : undefined}
                onOpen={(href) => router.push(href as never)}
              />
            ))}
          </View>
        ) : null}

        {inProgress.length > 0 ? (
          <View>
            <SectionHead title="In progress" count={inProgress.length} tone={rd.green} />
            {inProgress.map((t) => (
              <ProgressRow key={t.id} trade={t} onOpen={(href) => router.push(href as never)} />
            ))}
          </View>
        ) : null}

        {sentOffers.length + sentRequests.length > 0 ? (
          <View>
            <SectionHead title="Sent" count={sentOffers.length + sentRequests.length} tone="#8a8f85" />
            {sentOffers.map((o) => (
              <SentOfferRow key={o.id} offer={o} onOpen={(href) => router.push(href as never)} />
            ))}
            {sentRequests.map((t) => (
              <ARow
                key={t.id}
                image={t.requestedItem.image}
                title={`Your ${lowerFirst(t.offeredItem?.title ?? "item")} for ${firstName(t.counterparty.name)}'s ${lowerFirst(t.requestedItem.title)}`}
                sub={`Swap request · waiting for ${firstName(t.counterparty.name)} · ${short(t.createdAt)}`}
                onPress={() => router.push(present.tradeHref(t.id) as never)}
              />
            ))}
          </View>
        ) : null}

        {hasCache && nothing ? (
          <EndOfList title="Nothing going on right now" body="Find something you'd like in the Market and make an offer. Chiggy will ping you when someone replies." />
        ) : null}

        <Tappable onPress={() => router.push("/trades-history" as never)} accessibilityRole="link" style={s.hist} pressedStyle={{ opacity: 0.7 }}>
          <Text style={s.histText}>{finished ? `See finished trades (${finished})` : "See finished trades"}</Text>
          <ChevronRightIcon size={16} stroke={2.2} color={rd.green} />
        </Tappable>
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
 * The next meetup (design A): a green card on top with what, who, when and
 * where, and I'm here (or Show code), Message and Directions.
 */
function NextMeetup({
  trade,
  phase,
  onOpen,
  onMessage,
}: {
  trade: ActiveTrade;
  phase?: present.CodePhase;
  onOpen: (href: string) => void;
  onMessage: () => void;
}) {
  const plan = trade.meetup!;
  const partner = firstName(trade.counterparty.name);
  const get = trade.direction === "sent" ? trade.requestedItem : (trade.offeredItem ?? trade.requestedItem);
  const href = present.tradeHref(trade.id);
  const codes = trade.status === "CONFIRMING";
  const live = codes && (phase ?? (trade.codesLive ? "live" : "expired")) === "live";
  const at = new Date(plan.at);
  const day = dayWord(at);
  const mins = Math.round((at.getTime() - Date.now()) / 60_000);
  const soon = mins > 0 && mins < 24 * 60 ? `in ${mins < 60 ? `${mins} min` : `${Math.round(mins / 60)} h`}` : mins <= 0 && mins > -120 ? "now" : null;
  const main = codes ? { label: "Show code", href } : { label: "I'm here", href: `${href}&here=1` };

  return (
    <View style={s.nm} accessible={false}>
      <Text style={s.nmKicker}>{codes ? (live ? "SWAP CODES · OPEN NOW" : "SWAP CODES") : `NEXT MEETUP · ${day.toUpperCase()}`}</Text>
      <Tappable onPress={() => onOpen(href)} accessibilityRole="button" accessibilityLabel={`Open the trade with ${trade.counterparty.name}`}>
        <Text style={s.nmTitle} numberOfLines={2}>{`${shortTitle(get.title)} with ${partner}`}</Text>
      </Tappable>
      <View style={s.nmLine}>
        <ClockGlyph />
        <Text style={s.nmText}>{clockOf(plan.at)}</Text>
        {soon ? <Text style={s.nmSoon}>{soon}</Text> : null}
      </View>
      <View style={s.nmLine}>
        <PinGlyph />
        <Text style={s.nmText} numberOfLines={1}>{plan.hub.name}</Text>
      </View>
      <View style={s.nmBtns}>
        <Tappable onPress={() => onOpen(main.href)} accessibilityRole="button" style={[s.nmBtn, { backgroundColor: rd.yellow }]} pressedStyle={{ opacity: 0.85 }}>
          <Text style={[s.nmBtnText, { color: rd.ink }]}>{main.label}</Text>
        </Tappable>
        <Tappable onPress={onMessage} accessibilityRole="button" style={s.nmBtn} pressedStyle={{ opacity: 0.85 }}>
          <Text style={s.nmBtnText}>Message</Text>
        </Tappable>
        <Tappable
          onPress={() => void openDirections({ latitude: plan.hub.latitude, longitude: plan.hub.longitude, name: plan.hub.name })}
          accessibilityRole="button"
          style={s.nmBtn}
          pressedStyle={{ opacity: 0.85 }}
        >
          <Text style={s.nmBtnText}>Directions</Text>
        </Tappable>
      </View>
    </View>
  );
}

/** "Needs you 2": the section title with a coloured count. */
function SectionHead({ title, count, tone }: { title: string; count: number; tone: string }) {
  return (
    <View style={s.sh} accessibilityRole="header" accessible accessibilityLabel={`${title}, ${count}`}>
      <Text style={s.shText}>{title}</Text>
      <View style={[s.shCount, { backgroundColor: tone }]}>
        <Text style={s.shCountText}>{count}</Text>
      </View>
    </View>
  );
}

/** One row of design A: a photo, a title and a line, then a button or a chevron. */
function ARow({
  image,
  title,
  sub,
  cta,
  onPress,
}: {
  image: string | null | undefined;
  title: string;
  sub: string;
  cta?: string;
  onPress: () => void;
}) {
  return (
    <Tappable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${title}. ${sub}`} style={s.arow} pressedStyle={{ opacity: 0.7 }}>
      <View style={s.photo}>
        {image ? <Image source={{ uri: sizedImage(image, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={s.rowTitle} numberOfLines={2}>{title}</Text>
        <Text style={s.sub} numberOfLines={1}>{sub}</Text>
      </View>
      {cta ? (
        <View style={s.cta}>
          <Text style={s.ctaText}>{cta}</Text>
        </View>
      ) : (
        <ChevronRightIcon size={18} stroke={2} color={rd.muted} />
      )}
    </Tappable>
  );
}

/** "4 offers on your Jansport backpack · Newest: Andrea's Kindle". */
function OfferGroupRow({ group, onPress }: { group: OfferGroup; onPress: () => void }) {
  const n = group.offers.length;
  const newest = group.offers[0]!;
  const what = newest.offeredItems[0]?.title ?? (newest.offeredLeaves ? `${newest.offeredLeaves} points` : "an offer");
  const name = firstName(newest.counterparty.name);
  const bracket = newest.offeredBracket ?? (newest.offeredItems[0]?.valueLeaves != null ? bracketOf(newest.offeredItems[0].valueLeaves) : null);
  // Board 4e (1 Dec 2026): a counter to your offer reads as one, with See counter.
  if (n === 1 && newest.counterOf) {
    return (
      <ARow
        image={group.image}
        title={`${name} countered your offer`}
        sub={`For your ${lowerFirst(shortTitle(group.title))}, instead of your ${lowerFirst(shortTitle(newest.counterOf.offeredItem?.title ?? "first pick"))} · ${short(newest.createdAt)}`}
        cta="See counter"
        onPress={onPress}
      />
    );
  }
  return (
    <ARow
      image={group.image}
      title={`${n} ${n === 1 ? "offer" : "offers"} on your ${lowerFirst(shortTitle(group.title))}`}
      sub={
        n === 1
          ? [`${name}'s ${lowerFirst(shortTitle(what))}`, bracket !== null ? `B${bracket}` : null, short(newest.createdAt)].filter(Boolean).join(" · ")
          : `Newest: ${name}'s ${lowerFirst(shortTitle(what))} · ${short(newest.createdAt)}`
      }
      cta="Review"
      onPress={onPress}
    />
  );
}

/** A meetup step that is yours to take: a request, codes, a time to answer or plan. */
function NeedRow({
  trade,
  item,
  phase,
  onOpen,
}: {
  trade: ActiveTrade | null;
  item: NeedsItem | null;
  phase?: present.CodePhase;
  onOpen: (href: string) => void;
}) {
  if (!trade) return null;
  const partner = firstName(trade.counterparty.name);
  const get = trade.direction === "sent" ? trade.requestedItem : (trade.offeredItem ?? trade.requestedItem);
  const thing = lowerFirst(shortTitle(get.title));
  const href = present.tradeHref(trade.id);
  const plan = trade.meetup;
  const state = trade.status === "ACCEPTED" ? meetupState(trade) : null;

  let title: string;
  let sub: string;
  let cta: string;
  let to = href;
  if (item?.kind === "trade-request" || trade.status === "PENDING") {
    title = `${partner} wants to swap for your ${lowerFirst(shortTitle(trade.requestedItem.title))}`;
    sub = `Swap request · ${short(trade.createdAt)}`;
    cta = "Review";
  } else if (trade.status === "CONFIRMING") {
    const live = (phase ?? (trade.codesLive ? "live" : "expired")) === "live";
    title = `Swap codes with ${partner}`;
    sub = [plan?.hub.name, live ? "codes are open" : "codes ran out"].filter(Boolean).join(" · ");
    cta = "Show code";
  } else if (state === "agreed" && plan) {
    title = `Meet ${partner} for the ${thing}`;
    sub = `${meetWhen(plan.at)} · ${plan.hub.name}`;
    cta = "I'm here";
    to = `${href}&here=1`;
  } else if (state === "yours-to-answer" && plan) {
    title = `${partner} suggested ${plan.hub.name}`;
    sub = `${meetWhen(plan.at)} · ${thing}`;
    cta = "Answer";
  } else {
    title = `Plan where to meet ${partner}`;
    sub = `For the ${thing} · accepted ${short(trade.createdAt)} ago`;
    cta = "Plan";
  }
  return <ARow image={get.image} title={title} sub={sub} cta={cta} onPress={() => onOpen(to)} />;
}

/** An accepted trade waiting on the other person. */
function ProgressRow({ trade, onOpen }: { trade: ActiveTrade; onOpen: (href: string) => void }) {
  const partner = firstName(trade.counterparty.name);
  const get = trade.direction === "sent" ? trade.requestedItem : (trade.offeredItem ?? trade.requestedItem);
  const give = trade.direction === "sent" ? trade.offeredItem : trade.requestedItem;
  const plan = trade.meetup;
  return (
    <ARow
      image={get.image}
      title={`${shortTitle(get.title)} ↔ your ${lowerFirst(shortTitle(give?.title ?? "item"))}`}
      sub={plan ? `${meetWhen(plan.at)} · waiting for ${partner}` : `Waiting for ${partner} to pick a time`}
      onPress={() => onOpen(present.tradeHref(trade.id))}
    />
  );
}

/** An offer you made: waiting, accepted, or not picked. */
function SentOfferRow({ offer, onOpen }: { offer: LiveOffer; onOpen: (href: string) => void }) {
  const p = firstName(offer.counterparty.name);
  const give = offer.offeredItems[0];
  const status =
    offer.status === "PENDING" ? `Waiting for a reply · ${short(offer.createdAt)}` : offer.status === "ACCEPTED" ? `${p} accepted` : `${p} picked another offer`;
  return (
    <ARow
      image={offer.post.image}
      title={`Your ${lowerFirst(shortTitle(give?.title ?? "offer"))} for ${p}'s ${lowerFirst(shortTitle(offer.post.title))}`}
      sub={status}
      onPress={() => onOpen(present.offerHref(offer.id))}
    />
  );
}

const lowerFirst = (t: string) => (t ? t.charAt(0).toLowerCase() + t.slice(1) : t);
/** "Jansport backpack" from "Jansport backpack, black (2 pockets)". */
const shortTitle = (t: string) => t.split(/[,(]/)[0]!.trim() || t;

/** "Today", "Tomorrow", "Sat, Dec 5". */
function dayWord(d: Date): string {
  const days = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

/** "3:00 PM". */
function clockOf(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function ClockGlyph() {
  return (
    <Glyph size={16} color="#cfe3c8" stroke={2.2}>
      <Circle cx="12" cy="12" r="8.5" />
      <Path d="M12 7.5V12l3 2" />
    </Glyph>
  );
}

function PinGlyph() {
  return (
    <Glyph size={16} color="#cfe3c8" stroke={2.2}>
      <Path d="M12 21s-6.5-6.2-6.5-11.2a6.5 6.5 0 0 1 13 0C18.5 14.8 12 21 12 21z" />
      <Circle cx="12" cy="9.8" r="2.3" />
    </Glyph>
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
  page: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 40, gap: 18, flexGrow: 1 },
  // The next meetup (design A).
  // Style C: the next meetup is a green ticket with a dashed perforation.
  nm: { backgroundColor: rd.green, borderRadius: 16, padding: 16, gap: 6, borderWidth: 2, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.35)" },
  nmKicker: { fontFamily: rf.bold, fontSize: 11.5, letterSpacing: 1.2, color: "#b9d7bf" },
  nmTitle: { fontFamily: rf.display, fontSize: 22, lineHeight: 26, color: rd.white, marginBottom: 2 },
  nmLine: { flexDirection: "row", alignItems: "center", gap: 8 },
  nmText: { flexShrink: 1, fontFamily: rf.semi, fontSize: 14.5, color: rd.white },
  nmSoon: { fontFamily: rf.bold, fontSize: 12, color: rd.ink, backgroundColor: rd.yellow, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1, overflow: "hidden" },
  nmBtns: { flexDirection: "row", gap: 8, marginTop: 8 },
  nmBtn: { flex: 1, borderRadius: 10, paddingVertical: 10, alignItems: "center", backgroundColor: "rgba(255,255,255,0.16)" },
  nmBtnText: { fontFamily: rf.bold, fontSize: 14, color: rd.white },
  // Sections and rows.
  sh: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 2 },
  shText: { fontFamily: rf.display, fontSize: 18, color: rd.ink },
  shCount: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
  shCountText: { fontFamily: rf.bold, fontSize: 11.5, color: rd.white },
  arow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 10, marginTop: 8, borderRadius: 14, backgroundColor: rd.white, shadowColor: "#503c14", shadowOpacity: 0.07, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  photo: { width: 52, height: 52, borderRadius: 12, overflow: "hidden", backgroundColor: rd.field },
  rowTitle: { fontFamily: rf.bold, fontSize: 14.5, color: rd.ink },
  sub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  cta: { backgroundColor: rd.yellow, borderRadius: 9, paddingHorizontal: 12, paddingVertical: 7 },
  ctaText: { fontFamily: rf.bold, fontSize: 13, color: rd.ink },
  hist: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingVertical: 12 },
  histText: { fontFamily: rf.bold, fontSize: 14.5, color: rd.green },
  end: { marginTop: 18, alignItems: "center", gap: 6, paddingTop: 12 },
  endTitle: { fontFamily: rf.bold, fontSize: 15, color: rd.ink, textAlign: "center" },
  endBody: { fontFamily: rf.regular, fontSize: 13, color: rd.muted, textAlign: "center", maxWidth: 260 },
});
