import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";

import { ApiError } from "../../src/api/client";
import { buildTradesModel, meetupPlanExpired, meetupPlanPassed, meetupState, useActiveTrades, useTradeHistory, type NeedsItem } from "../../src/api/trades";
import type { ActiveTrade, LiveOffer } from "../../src/api/types";
import { Splash } from "../../src/components/Splash";
import { Tappable } from "../../src/components/Tappable";
import { TradesHost } from "../../src/components/trades/chrome";
import { ChevronRightIcon } from "../../src/components/icons";
import { sizedImage } from "../../src/media/image-url";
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
import { PAPER, PaperDots, Ticket } from "../../src/components/paper-kit";

/**
 * The Trades tab, board 6 (john, 3 Dec 2026): folder tabs on a white panel.
 *
 *   Needs you    offers on your listings as taped sticky notes (one per
 *                listing, with the offerers' faces), then your next steps
 *                (the next meetup, codes, plans to make or answer) as stub
 *                cards with a date stub, progress stamps and ticket buttons
 *   In progress  accepted trades waiting on the other person, as stub cards
 *   Sent         offers and swap requests you made, as notes
 *   See all finished trades, a link to /trades-history
 *
 * The open tab starts on the first one with something in it. Design A's
 * single page (30 Nov 2026) lived here before.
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

  const [tab, setTab] = useState<Tab | null>(null);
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
  const finished = history.data?.trades.length ?? null;
  const nothing = !next && groups.length + needMeetups.length === 0 && inProgress.length === 0 && sentOffers.length === 0 && sentRequests.length === 0;

  const open = (href: string) => router.push(href as never);
  const nextSteps: Step[] = [
    ...(next ? [nextStep(next, next.status === "CONFIRMING" ? codePhases.get(next.id) : undefined)] : []),
    ...needMeetups.flatMap((item) => {
      if (!("trade" in item)) return [];
      return [needStep(item.trade, item, item.kind === "code" ? codePhases.get(item.trade.id) : undefined)];
    }),
  ];
  const sentCount = sentOffers.length + sentRequests.length;
  const counts: Record<Tab, number> = { needs: groups.length + nextSteps.length, progress: inProgress.length, sent: sentCount };
  const auto: Tab = counts.needs > 0 ? "needs" : counts.progress > 0 ? "progress" : counts.sent > 0 ? "sent" : "needs";
  const shown = tab ?? auto;

  return (
    <TradesHost>
      <ScrollView
        style={{ backgroundColor: PAPER }}
        contentContainerStyle={[s.page, { paddingBottom: 40 + dockSpace }]}
        onScroll={onDockScroll}
        scrollEventThrottle={16}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={rd.muted} colors={[rd.green]} />}
      >
        <PaperDots />
        {failed ? (
          <>
            <TradesErrorPanel onRetry={() => void refetchAll()} />
            {hasCache && lastLoaded ? <CachedLabel clock={lastLoaded} /> : null}
          </>
        ) : null}

        {/* Round 2: no "Trades" heading; the tabs sit under the top bar and the dock already says Trades. */}
        <FolderTabs shown={shown} counts={counts} onPick={setTab} />

        <View style={s.panel}>
          {shown === "needs" ? (
            <>
              {groups.length > 0 ? <Text style={s.h2}>Offers for you</Text> : null}
              {groups.map((g, i) => (
                <OfferNote
                  key={g.postId}
                  group={g}
                  tint={NOTE_TINTS[i % NOTE_TINTS.length]!}
                  onPress={() =>
                    open(g.offers.length === 1 ? present.offerHref(g.offers[0]!.id) : `/listing-offers?id=${encodeURIComponent(g.postId)}`)
                  }
                />
              ))}
              {nextSteps.length > 0 ? <Text style={s.h2}>Your next steps</Text> : null}
              {nextSteps.map((st) => (
                <StubCard key={st.trade.id} step={st} onOpen={open} onMessage={() => message(st.trade)} />
              ))}
              {hasCache ? (
                <EndNote
                  title={nothing ? "Nothing going on right now" : counts.needs === 0 ? "Nothing needs you" : "That's everything for now"}
                  body={
                    nothing
                      ? "Find something you'd like in the Market and make an offer. Chiggy will ping you when someone replies."
                      : "Chiggy will ping you when a new offer comes in."
                  }
                />
              ) : null}
            </>
          ) : shown === "progress" ? (
            <>
              <Text style={s.lead}>Offers both of you accepted, until you swap codes at the hub.</Text>
              {inProgress.map((t) => (
                <StubCard key={t.id} step={progressStep(t)} onOpen={open} onMessage={() => message(t)} />
              ))}
              {hasCache && inProgress.length === 0 ? (
                <EndNote title="Nothing in progress" body="Trades show up here once both of you say yes." />
              ) : null}
            </>
          ) : (
            <>
              {sentOffers.map((o) => (
                <SentNote key={o.id} offer={o} onOpen={open} />
              ))}
              {sentRequests.map((t) => (
                <PlainNote
                  key={t.id}
                  title={`Your ${lowerFirst(shortTitle(t.offeredItem?.title ?? "item"))} for ${firstName(t.counterparty.name)}'s ${lowerFirst(shortTitle(t.requestedItem.title))}`}
                  sub={`Swap request · waiting for ${firstName(t.counterparty.name)} · ${short(t.createdAt)}`}
                  image={t.requestedItem.image}
                  onPress={() => open(present.tradeHref(t.id))}
                />
              ))}
              {hasCache && sentCount === 0 ? (
                <EndNote title="No offers out" body="Find something you'd like in the Market and make an offer." />
              ) : null}
            </>
          )}

          <Tappable onPress={() => router.push("/trades-history" as never)} accessibilityRole="link" style={s.hist} pressedStyle={{ opacity: 0.7 }}>
            <Text style={s.histText}>{finished ? `See all finished trades (${finished})` : "See all finished trades"}</Text>
            <ChevronRightIcon size={16} stroke={2.2} color={rd.green} />
          </Tappable>
        </View>
      </ScrollView>
    </TradesHost>
  );
}

/* ─────────────────────────── helpers ─────────────────────────── */

type Tab = "needs" | "progress" | "sent";

/** "now", "15m", "2h", "3d". */
function short(iso: string): string {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

/** Board 6 (3 Dec 2026): folder tabs, the open one yellow, a red count on Needs you. */
function FolderTabs({ shown, counts, onPick }: { shown: Tab; counts: Record<Tab, number>; onPick: (t: Tab) => void }) {
  const tabs: { key: Tab; label: string }[] = [
    { key: "needs", label: "Needs you" },
    { key: "progress", label: "In progress" },
    { key: "sent", label: "Sent" },
  ];
  return (
    <View style={s.tabs} accessibilityRole="tablist">
      {tabs.map(({ key, label }) => {
        const on = shown === key;
        const n = counts[key];
        return (
          <Tappable
            key={key}
            onPress={() => onPick(key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={n > 0 ? `${label}, ${n}` : label}
            style={[s.tab, on && s.tabOn]}
          >
            <Text style={s.tabText} numberOfLines={1}>{label}</Text>
            {key === "needs" && n > 0 ? (
              <View style={s.tabBadge}>
                <Text style={s.tabBadgeText}>{n}</Text>
              </View>
            ) : null}
          </Tappable>
        );
      })}
    </View>
  );
}

const NOTE_TINTS = ["#fbeeb0", "#fbdde0", "#dcefd8"];
const NOTE_TILTS = ["-0.6deg", "0.5deg", "-0.3deg"];

/** A sticky note with a strip of tape: the base of the offer and sent notes. */
function Note({ tint, tilt, onPress, label, children }: { tint: string; tilt: string; onPress: () => void; label: string; children: ReactNode }) {
  return (
    <Tappable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[s.note, { backgroundColor: tint, transform: [{ rotate: tilt }] }]}
      pressedStyle={{ opacity: 0.85 }}
    >
      <View style={s.noteTape} />
      {children}
    </Tappable>
  );
}

/** "4 offers on your Jansport backpack", the offerers' faces, and the newest. */
function OfferNote({ group, tint, onPress }: { group: OfferGroup; tint: string; onPress: () => void }) {
  const n = group.offers.length;
  const newest = group.offers[0]!;
  const what = newest.offeredItems[0]?.title ?? (newest.offeredLeaves ? `${newest.offeredLeaves} points` : "an offer");
  const name = firstName(newest.counterparty.name);
  const bracket = newest.offeredBracket ?? (newest.offeredItems[0]?.valueLeaves != null ? bracketOf(newest.offeredItems[0].valueLeaves) : null);
  const tilt = NOTE_TILTS[Math.abs(group.postId.length) % NOTE_TILTS.length]!;
  // Board 4e (1 Dec 2026): a counter to your offer reads as one.
  const title =
    n === 1 && newest.counterOf
      ? `${name} countered your offer`
      : `${n} ${n === 1 ? "offer" : "offers"} on your ${lowerFirst(shortTitle(group.title))}`;
  const sub =
    n === 1 && newest.counterOf
      ? `For your ${lowerFirst(shortTitle(group.title))} · ${short(newest.createdAt)}`
      : n === 1
        ? [`${name}'s ${lowerFirst(shortTitle(what))}`, bracket !== null ? `Bracket ${bracket}` : null, short(newest.createdAt)].filter(Boolean).join(" · ")
        : `Newest: ${name}'s ${lowerFirst(shortTitle(what))} · ${short(newest.createdAt)}`;
  const faces = group.offers.slice(0, 4);
  return (
    <Note tint={tint} tilt={tilt} onPress={onPress} label={`${title}. ${sub}`}>
      <Text style={s.noteTitle} numberOfLines={2}>{title}</Text>
      {n > 1 ? (
        <View style={s.faces}>
          {faces.map((o, i) => (
            <Face key={o.id} name={o.counterparty.name} avatar={o.counterparty.avatar} first={i === 0} />
          ))}
        </View>
      ) : null}
      <Text style={s.noteSub} numberOfLines={2}>{sub}</Text>
    </Note>
  );
}

const FACE_TINTS = ["#d8efd9", "#e7d3f5", "#fde2d4", "#dbe7fb"];

function Face({ name, avatar, first }: { name: string; avatar: string | null; first: boolean }) {
  const letter = (name.trim().charAt(0) || "?").toUpperCase();
  return (
    <View style={[s.face, !first && { marginLeft: -8 }, { backgroundColor: FACE_TINTS[letter.charCodeAt(0) % FACE_TINTS.length] }]}>
      {avatar ? (
        <Image source={{ uri: sizedImage(avatar, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} />
      ) : (
        <Text style={s.faceText}>{letter}</Text>
      )}
    </View>
  );
}

/** An offer you made, as a note: waiting, accepted, or not picked. */
function SentNote({ offer, onOpen }: { offer: LiveOffer; onOpen: (href: string) => void }) {
  const p = firstName(offer.counterparty.name);
  const give = offer.offeredItems[0];
  const status =
    offer.status === "PENDING" ? `Waiting for a reply · ${short(offer.createdAt)}` : offer.status === "ACCEPTED" ? `${p} accepted` : `${p} picked another offer`;
  return (
    <PlainNote
      title={`Your ${lowerFirst(shortTitle(give?.title ?? "offer"))} for ${p}'s ${lowerFirst(shortTitle(offer.post.title))}`}
      sub={status}
      image={offer.post.image}
      onPress={() => onOpen(present.offerHref(offer.id))}
    />
  );
}

function PlainNote({ title, sub, image, onPress }: { title: string; sub: string; image: string | null | undefined; onPress: () => void }) {
  return (
    <Note tint="#ffffff" tilt="0deg" onPress={onPress} label={`${title}. ${sub}`}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={s.photo}>
          {image ? <Image source={{ uri: sizedImage(image, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.noteTitle} numberOfLines={2}>{title}</Text>
          <Text style={s.noteSub} numberOfLines={1}>{sub}</Text>
        </View>
        <ChevronRightIcon size={18} stroke={2} color={rd.muted} />
      </View>
    </Note>
  );
}

/** What a stub card shows: the date stub, the lines, the progress stamps, the main button. */
interface Step {
  trade: ActiveTrade;
  title: string;
  sub: string;
  cta: { label: string; href: string } | null;
}

function thingOf(trade: ActiveTrade): string {
  const get = trade.direction === "sent" ? trade.requestedItem : (trade.offeredItem ?? trade.requestedItem);
  return lowerFirst(shortTitle(get.title));
}

function nextStep(trade: ActiveTrade, phase?: present.CodePhase): Step {
  const plan = trade.meetup!;
  const partner = firstName(trade.counterparty.name);
  const href = present.tradeHref(trade.id);
  if (trade.status === "CONFIRMING") {
    const live = (phase ?? (trade.codesLive ? "live" : "expired")) === "live";
    return { trade, title: `Swap codes with ${partner}`, sub: `${plan.hub.name} · ${live ? "codes are open" : "codes ran out"}`, cta: { label: "Show code", href } };
  }
  // A day after the time, "I'm here" is refused (9 Dec 2026): ask for a new time.
  if (meetupPlanExpired(plan)) {
    return {
      trade,
      title: `You missed the meetup with ${partner}`,
      sub: `${plan.hub.name} · ${clockOf(plan.at)} · pick a new time, it's free`,
      cta: { label: "Pick a new time", href: `/trade-meetup?id=${encodeURIComponent(trade.id)}` },
    };
  }
  return {
    trade,
    title: `Meet ${partner} at ${plan.hub.name}`,
    sub: `For the ${thingOf(trade)} · ${clockOf(plan.at)} · ${meetupPlanPassed(plan) ? "time passed" : "agreed"}`,
    cta: { label: "I'm here", href: `${href}&here=1` },
  };
}

/** A meetup step that is yours to take: a request, codes, a time to answer or plan. */
function needStep(trade: ActiveTrade, item: NeedsItem, phase?: present.CodePhase): Step {
  const partner = firstName(trade.counterparty.name);
  const thing = thingOf(trade);
  const href = present.tradeHref(trade.id);
  const plan = trade.meetup;
  const state = trade.status === "ACCEPTED" ? meetupState(trade) : null;
  if (item.kind === "trade-request" || trade.status === "PENDING") {
    return { trade, title: `${partner} wants to swap for your ${lowerFirst(shortTitle(trade.requestedItem.title))}`, sub: `Swap request · ${short(trade.createdAt)}`, cta: { label: "Review", href } };
  }
  if (trade.status === "CONFIRMING" || (state === "agreed" && plan)) return nextStep(trade, phase);
  if (state === "yours-to-answer" && plan && meetupPlanPassed(plan)) {
    return {
      trade,
      title: `${partner}'s suggested time has passed`,
      sub: `${plan.hub.name} · ${meetWhen(plan.at)} · ${thing}`,
      cta: { label: "Pick a new time", href: `/trade-meetup?id=${encodeURIComponent(trade.id)}` },
    };
  }
  if (state === "yours-to-answer" && plan) {
    return { trade, title: `${partner} suggested ${plan.hub.name}`, sub: `${meetWhen(plan.at)} · ${thing}`, cta: { label: "Answer", href } };
  }
  return { trade, title: `With ${partner} · ${thing}`, sub: `Accepted ${short(trade.createdAt)} ago · no meetup yet`, cta: { label: "Plan the meetup", href } };
}

/** An accepted trade waiting on the other person. */
function progressStep(trade: ActiveTrade): Step {
  const partner = firstName(trade.counterparty.name);
  const plan = trade.meetup;
  return {
    trade,
    title: `With ${partner} · ${thingOf(trade)}`,
    sub: plan
      ? meetupPlanPassed(plan)
        ? `${plan.hub.name} · your time passed, change it`
        : `${plan.hub.name} · waiting for ${partner}`
      : `Waiting for ${partner} to pick a time`,
    cta: null,
  };
}

/**
 * Board 6's stub card: a coloured date stub, a perforation, then the lines,
 * the progress stamps and the ticket buttons.
 */
function StubCard({ step, onOpen, onMessage }: { step: Step; onOpen: (href: string) => void; onMessage: () => void }) {
  const { trade } = step;
  const plan = trade.meetup;
  const set = trade.status === "CONFIRMING" || (trade.status === "ACCEPTED" && meetupState(trade) === "agreed");
  const stub = stubLabels(trade);
  const stamps: { label: string; on: boolean }[] =
    trade.status === "PENDING"
      ? []
      : [
          { label: "AGREED", on: true },
          { label: "MEETUP SET", on: set },
          { label: "AT THE HUB", on: trade.status === "CONFIRMING" },
        ];
  return (
    <Tappable
      onPress={() => onOpen(present.tradeHref(trade.id))}
      accessibilityRole="button"
      accessibilityLabel={`${step.title}. ${step.sub}`}
      style={s.stubCard}
      pressedStyle={{ opacity: 0.9 }}
    >
      <View style={[s.stub, { backgroundColor: set && plan ? "#24603a" : "#a3601a" }]}>
        <Text style={s.stubTop}>{stub.top}</Text>
        <Text style={[s.stubBig, stub.big.length > 3 && { fontSize: 20 }]}>{stub.big}</Text>
        {stub.bottom ? <Text style={s.stubTop}>{stub.bottom}</Text> : null}
      </View>
      <View style={s.perf} />
      <View style={s.stubBody}>
        <Text style={s.stubTitle} numberOfLines={2}>{step.title}</Text>
        <Text style={s.stubSub} numberOfLines={2}>{step.sub}</Text>
        {stamps.length > 0 ? (
          <View style={s.stamps}>
            {stamps.map((st) => (
              <View key={st.label} style={[s.stamp, !st.on && s.stampOff]}>
                <Text style={[s.stampText, !st.on && { color: "#b9b4a6" }]}>{st.label}</Text>
              </View>
            ))}
          </View>
        ) : null}
        <View style={s.stubBtns}>
          {step.cta ? (
            <Ticket label={step.cta.label} onPress={() => onOpen(step.cta!.href)} height={38} cutFrom={STUB_BODY} style={s.stubTicket} textStyle={s.stubTicketText} />
          ) : null}
          <Ticket label="Message" tone="white" onPress={onMessage} height={38} cutFrom={STUB_BODY} style={s.stubTicket} textStyle={s.stubTicketText} />
        </View>
      </View>
    </Tappable>
  );
}

const STUB_BODY = "#fffaf0";

/** "TODAY / 3PM", "SAT / 30 / NOV", or "NEW / 1h" when there is no meetup yet. */
function stubLabels(trade: ActiveTrade): { top: string; big: string; bottom?: string } {
  const plan = trade.meetup;
  if (!plan) return { top: "NEW", big: short(trade.updatedAt ?? trade.createdAt) };
  const at = new Date(plan.at);
  const day = dayWord(at);
  if (day === "Today" || day === "Tomorrow") {
    const clock = clockOf(plan.at).replace(":00", "").replace(" ", "");
    return { top: day.toUpperCase(), big: clock };
  }
  const days = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  return { top: days[at.getDay()]!, big: String(at.getDate()), bottom: months[at.getMonth()] };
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

function EndNote({ title, body }: { title: string; body: string }) {
  return (
    <View style={s.end}>
      <Image source={MASCOT.box} contentFit="contain" style={{ width: 64, height: 64 }} accessible={false} />
      <View style={{ flex: 1 }}>
        <Text style={s.endTitle}>{title}</Text>
        <Text style={s.endBody}>{body}</Text>
      </View>
    </View>
  );
}

const shadow = { shadowColor: "#503c14", shadowOpacity: 0.08, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 2 } as const;

const s = StyleSheet.create({
  page: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 40, flexGrow: 1 },
  tabs: { flexDirection: "row", gap: 4 },
  tab: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 10, borderTopLeftRadius: 10, borderTopRightRadius: 10, backgroundColor: "#efe6d4" },
  tabOn: { backgroundColor: rd.yellow },
  tabText: { fontFamily: rf.bold, fontSize: 13.5, color: rd.ink },
  tabBadge: { position: "absolute", top: -7, right: 6, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, backgroundColor: "#c8361d", alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: PAPER },
  tabBadgeText: { fontFamily: rf.bold, fontSize: 10.5, color: rd.white },
  panel: { backgroundColor: rd.white, borderBottomLeftRadius: 14, borderBottomRightRadius: 14, paddingHorizontal: 14, paddingTop: 6, paddingBottom: 6, flexGrow: 1, ...shadow },
  h2: { fontFamily: rf.display, fontSize: 18, color: rd.ink, marginTop: 14, marginBottom: 6 },
  lead: { fontFamily: rf.regular, fontSize: 13, lineHeight: 18, color: rd.ink2, marginTop: 10, marginBottom: 4 },
  note: { marginTop: 14, padding: 13, borderRadius: 2, ...shadow },
  noteTape: { position: "absolute", top: -8, left: "50%", marginLeft: -22, width: 44, height: 15, backgroundColor: "rgba(240,190,40,0.85)", transform: [{ rotate: "-3deg" }] },
  noteTitle: { fontFamily: rf.bold, fontSize: 15, lineHeight: 20, color: rd.ink },
  noteSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.ink2, marginTop: 4 },
  faces: { flexDirection: "row", marginTop: 8 },
  face: { width: 30, height: 30, borderRadius: 15, overflow: "hidden", borderWidth: 2, borderColor: rd.white, alignItems: "center", justifyContent: "center" },
  faceText: { fontFamily: rf.bold, fontSize: 12.5, color: rd.ink },
  photo: { width: 46, height: 46, borderRadius: 8, overflow: "hidden", backgroundColor: rd.field },
  stubCard: { flexDirection: "row", marginTop: 12, borderRadius: 12, overflow: "hidden", backgroundColor: STUB_BODY, borderWidth: 1, borderColor: "#eee3cc", ...shadow },
  stub: { width: 74, alignItems: "center", justifyContent: "center", paddingVertical: 14 },
  stubTop: { fontFamily: rf.bold, fontSize: 10.5, letterSpacing: 1, color: "rgba(255,255,255,0.85)" },
  stubBig: { fontFamily: rf.display, fontSize: 26, lineHeight: 30, color: rd.white },
  perf: { width: 0, borderLeftWidth: 2, borderStyle: "dashed", borderColor: "#e0d3b8" },
  stubBody: { flex: 1, minWidth: 0, padding: 12, gap: 3 },
  stubTitle: { fontFamily: rf.bold, fontSize: 14.5, lineHeight: 19, color: rd.ink },
  stubSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.ink2 },
  stamps: { flexDirection: "row", flexWrap: "wrap", gap: 5, marginTop: 5 },
  stamp: { borderWidth: 1.5, borderColor: rd.green, borderRadius: 5, paddingHorizontal: 6, paddingVertical: 1 },
  stampOff: { borderColor: "#ddd6c6" },
  stampText: { fontFamily: rf.bold, fontSize: 10, letterSpacing: 0.8, color: rd.green },
  // Side by side at equal width (round 2): the narrow Message ticket ran its
  // dashed line into the word.
  stubBtns: { flexDirection: "row", gap: 6, marginTop: 9 },
  stubTicket: { flex: 1, paddingHorizontal: 0 },
  stubTicketText: { fontSize: 13.5 },
  hist: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingVertical: 16 },
  histText: { fontFamily: rf.bold, fontSize: 14.5, color: rd.green },
  end: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 18 },
  endTitle: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  endBody: { fontFamily: rf.regular, fontSize: 13, color: rd.ink2 },
});
