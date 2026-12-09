import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useMemo } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { buildTradesModel, meetupPlanExpired, meetupPlanPassed, meetupState, useActiveTrades, type NeedsItem, type WaitingItem } from "../src/api/trades";
import type { ActiveTrade, LiveOffer } from "../src/api/types";
import { FailurePopup } from "../src/components/FailurePopup";
import { MascotEmptyState } from "../src/components/MascotEmptyState";
import { OFFER_REPLY_DAYS } from "../src/components/offer/copy";
import { DealRow, dealSides, shortTitle, stepsDone } from "../src/components/trades/DealRow";
import { RdScreenHead } from "../src/components/trades/RdScreenHead";
import { firstName, offerHref, tradeHref } from "../src/components/trades/present";
import { TradesErrorPanel, TradesSkeleton } from "../src/components/trades/states";
import { useWithdraw } from "../src/components/trades/useWithdraw";
import { useTradeLiveness } from "../src/lib/trade-liveness";
import { rd, rf } from "../src/theme/redesign";
import { PAPER } from "../src/components/paper-kit";

/**
 * Board C6: trades that need a step. "Your move" first, then "Waiting on
 * them". Both lists come from `buildTradesModel()`, the same one the Trades
 * tab counts, so the two can't disagree.
 *
 * `?answer=` is the old link for a swap request addressed to the viewer. It
 * redirects to that request's trade screen.
 */
export default function TradesWaitingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { answer } = useLocalSearchParams<{ answer?: string }>();
  const active = useActiveTrades();
  useTradeLiveness(active.refetch);
  const withdraw = useWithdraw();

  const model = useMemo(() => buildTradesModel({ active: active.data, history: undefined }), [active.data]);

  if (answer) return <Redirect href={`/trade?id=${encodeURIComponent(answer)}`} />;

  const head = <RdScreenHead title="Waiting" sub="Trades that need a step" onBack={() => router.back()} />;
  if (active.isPending && !active.data) {
    return (
      <View style={s.screen}>
        {head}
        <TradesSkeleton />
      </View>
    );
  }

  const open = (href: string) => router.push(href as never);
  const message = (c: { id: string; name: string; avatar: string | null }) =>
    router.push({ pathname: "/messages/thread", params: { partner: c.id, partnerName: c.name, partnerAvatar: c.avatar ?? "" } });

  const mine = model.needsToday;
  const theirs = model.waiting;

  return (
    <View style={[s.screen, withdraw.busy && { opacity: 0.6 }]}>
      {head}
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 24, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={active.isRefetching} onRefresh={() => void active.refetch()} tintColor={rd.green} />}
      >
        {active.isError ? <TradesErrorPanel onRetry={() => void active.refetch()} /> : null}
        <FailurePopup message={withdraw.failure} />

        {mine.length > 0 ? <Text style={s.section}>{`Your move · ${mine.length}`}</Text> : null}
        {mine.map((item) => (
          <YourMoveRow key={item.key} item={item} open={open} message={message} />
        ))}

        {theirs.length > 0 ? <Text style={s.section}>{`Waiting on them · ${theirs.length}`}</Text> : null}
        {theirs.map((item) => (
          <TheirMoveRow
            key={item.key}
            item={item}
            open={open}
            message={message}
            withdrawOffer={(o) => withdraw.offer(o)}
            withdrawRequest={(t) => withdraw.request(t)}
          />
        ))}

        {mine.length === 0 && theirs.length === 0 && !active.isError ? (
          <View style={{ paddingTop: 48 }}>
            <MascotEmptyState pose="box" size={110} title="Nothing waiting" message="Trades that need a step from you or the other person show up here." />
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

type Open = (href: string) => void;
type Message = (c: { id: string; name: string; avatar: string | null }) => void;

function when(iso: string): string {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(":00", "");
  return today ? `today at ${time}` : `${d.toLocaleDateString("en-US", { weekday: "short" })} ${time}`;
}

function offerRow(offer: LiveOffer) {
  const give = offer.direction === "sent" ? offer.offeredItems[0] : offer.post;
  const get = offer.direction === "sent" ? offer.post : offer.offeredItems[0];
  return { give, get };
}

function YourMoveRow({ item, open, message }: { item: NeedsItem; open: Open; message: Message }) {
  if (item.kind === "offer") {
    const o = item.offer;
    const { give, get } = offerRow(o);
    const p = firstName(o.counterparty.name);
    return (
      <DealRow
        give={give?.image}
        get={get?.image}
        title={`${p} sent an offer`}
        sub={`${shortTitle(get?.title)} for your ${shortTitle(give?.title)}`}
        done={0}
        primary={{ label: "Review offer", onPress: () => open(offerHref(o.id)) }}
        secondary={{ label: "Message", onPress: () => message(o.counterparty) }}
        onPress={() => open(offerHref(o.id))}
      />
    );
  }
  const t = item.trade;
  const { give, get } = dealSides(t);
  const p = firstName(t.counterparty.name);
  const deal = `${shortTitle(give?.title ?? "Your item")} for ${shortTitle(get?.title ?? "their item")}`;
  const href = tradeHref(t.id);
  const chat = { label: "Message", onPress: () => message(t.counterparty) };

  let title: string;
  let sub = deal;
  let primary: { label: string; onPress: () => void };
  let secondary: { label: string; onPress: () => void } = chat;

  if (item.kind === "trade-request") {
    title = `${p} wants to swap`;
    primary = { label: "Review", onPress: () => open(href) };
  } else if (item.kind === "code") {
    title = `Swap codes with ${p}`;
    primary = { label: "Show code", onPress: () => open(href) };
  } else {
    const state = meetupState(t);
    const plan = t.meetup;
    const repick = { label: "Pick a new time", onPress: () => open(`/trade-meetup?id=${encodeURIComponent(t.id)}`) };
    if (state === "yours-to-answer" && plan && meetupPlanPassed(plan)) {
      // 9 Dec 2026: a time that has gone by cannot be agreed to; a new one is free.
      title = `${p}'s suggested time has passed`;
      primary = repick;
    } else if (state === "agreed" && plan && meetupPlanExpired(plan)) {
      title = `You missed the meetup ${when(plan.at)}`;
      sub = `${deal} · with ${p}`;
      primary = repick;
    } else if (state === "yours-to-answer" && plan) {
      title = `${p} suggested ${shortTitle(plan.hub.name)}, ${when(plan.at)}`;
      primary = { label: "Agree", onPress: () => open(href) };
      secondary = { label: "Change suggestion", onPress: () => open(`/trade-meetup?id=${encodeURIComponent(t.id)}`) };
    } else if (state === "agreed" && plan) {
      title = `Meetup is ${when(plan.at)}`;
      sub = `${deal} · with ${p}`;
      primary = { label: "I'm here", onPress: () => open(`${href}&here=1`) };
    } else {
      title = `Plan where to meet ${p}`;
      primary = { label: "Plan meetup", onPress: () => open(`/trade-meetup?id=${encodeURIComponent(t.id)}`) };
    }
  }

  return (
    <DealRow
      give={give?.image}
      get={get?.image}
      title={title}
      sub={sub}
      done={stepsDone(t)}
      primary={primary}
      secondary={secondary}
      onPress={() => open(href)}
    />
  );
}

function TheirMoveRow({
  item,
  open,
  message,
  withdrawOffer,
  withdrawRequest,
}: {
  item: WaitingItem;
  open: Open;
  message: Message;
  withdrawOffer: (o: LiveOffer) => void;
  withdrawRequest: (t: ActiveTrade) => void;
}) {
  if (item.kind === "sent-offer") {
    const o = item.offer;
    const { give, get } = offerRow(o);
    const p = firstName(o.counterparty.name);
    const left = Math.max(0, Math.ceil(OFFER_REPLY_DAYS - (Date.now() - Date.parse(o.createdAt)) / 86_400_000));
    return (
      <DealRow
        give={give?.image}
        get={get?.image}
        title={`Waiting for ${p} to answer`}
        sub={`Your ${shortTitle(give?.title).toLowerCase()} for their ${shortTitle(get?.title).toLowerCase()} · ${left === 1 ? "1 day left" : `${left} days left`}`}
        done={0}
        primary={{ label: "Message", onPress: () => message(o.counterparty) }}
        secondary={{ label: "Withdraw", onPress: () => withdrawOffer(o) }}
        onPress={() => open(offerHref(o.id))}
      />
    );
  }
  const t = item.trade;
  const { give, get } = dealSides(t);
  const p = firstName(t.counterparty.name);
  const deal = `${shortTitle(give?.title ?? "Your item")} for ${shortTitle(get?.title ?? "their item")}`;
  const pending = t.status === "PENDING";
  return (
    <DealRow
      give={give?.image}
      get={get?.image}
      title={pending ? `Waiting for ${p} to answer` : t.meetup && meetupPlanPassed(t.meetup) ? "Your suggested time passed" : t.meetup ? `You suggested ${shortTitle(t.meetup.hub.name)}` : `Waiting for ${p}`}
      sub={pending ? deal : t.meetup ? `${deal} · ${when(t.meetup.at)}` : deal}
      done={stepsDone(t)}
      primary={{ label: "Message", onPress: () => message(t.counterparty) }}
      secondary={
        pending
          ? { label: "Withdraw", onPress: () => withdrawRequest(t) }
          : { label: t.meetup && meetupPlanPassed(t.meetup) ? "Pick a new time" : "Change suggestion", onPress: () => open(`/trade-meetup?id=${encodeURIComponent(t.id)}`) }
      }
      onPress={() => open(tradeHref(t.id))}
    />
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PAPER },
  section: { paddingTop: 12, paddingHorizontal: 16, paddingBottom: 2, fontFamily: rf.bold, fontSize: 13, color: rd.muted },
});
