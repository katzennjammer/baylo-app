import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import {
  meetupKey,
  meetupStateOf,
  TRADES_ACTIVE_KEY,
  useAcceptMeetup,
  useMeetupOptions,
  suggestRoom,
  meetupPlanPassed,
  type OfferDecided,
} from "../../api/trades";
import type { ActiveTrade, LiveOffer, MeetupPlan } from "../../api/types";
import { useHome } from "../../api/home";
import { clockTime } from "../../lib/format";
import { grouped, meetupWhen, shortDate } from "../../lib/gap";
import { bracketLabel } from "../../lib/brackets";
import { ApiError, UNCONFIRMED_MESSAGE } from "../../api/client";
import { useTradeLiveness } from "../../lib/trade-liveness";
import { RewardChip, SafeHubRewardSheet } from "./MeetupSheets";
import { CardLink } from "./TradeCard";
import * as copy from "./copy";
import * as present from "./present";
import { PromiseStrip } from "./rows";
import { TradeButton } from "./trade-ui";
import { consent as consentCopy, replyBy } from "../offer/copy";
import { color, radius, space, textStyle, type } from "../../theme/tokens";
import { offerBorder } from "../../theme/offer-tokens";
import { FailurePopup } from "../FailurePopup";
import { showMeetupCounterIntro } from "./meetup-counter-intro";
import { Image } from "expo-image";
import { MASCOT } from "../../media/mascots";
import { Tappable } from "../Tappable";
import { Ticket } from "../paper-kit";
import { WarningIcon } from "../icons";
import { rd, rf } from "../../theme/redesign";

/**
 * The trade screen's step panels (Round 2, 1 Oct 2026). Each one is the
 * behaviour of a screen that used to stand on its own:
 *
 *   OfferPanel     app/offer-review.tsx    (an incoming offer)
 *   RequestPanel   trades-waiting ?answer= (an incoming swap request)
 *   HubStepPanel   app/trade-meetup.tsx's "Agree" half (SuggestionCard, also
 *                  drawn by the picker on a 409)
 *   WaitingPanel   app/trades-waiting.tsx's card links
 *   DonePanel      app/trade-summary.tsx
 *
 * The code panel is `HandoffPanel.tsx`. Display only: every write here is a
 * hook those screens already called, with the same arguments.
 */

/* ─────────────────────────────── shared ─────────────────────────────── */

function Title({ children }: { children: string }) {
  return (
    <Text style={[textStyle(type.exclusiveTitle), { color: color.ink }]} accessibilityRole="header">
      {children}
    </Text>
  );
}

function Body({ children, tone = "secondary" }: { children: ReactNode; tone?: "ink" | "secondary" | "muted" }) {
  return (
    <Text
      style={[
        textStyle(type.detailBody),
        { color: tone === "ink" ? color.ink : tone === "muted" ? color.inkMuted : color.inkSecondary },
      ]}
    >
      {children}
    </Text>
  );
}

/** A failure on a trade panel: a popup with the worried duck, not red text. */
export function Failure({ children }: { children: string | null }) {
  return <FailurePopup message={children} />;
}

/** Decline (outlined) · Accept (solid forest), equal widths. */
function DecisionPair({
  onDecline,
  onAccept,
  acceptLabel = copy.waiting.accept,
}: {
  onDecline: () => void;
  onAccept: () => void;
  acceptLabel?: string;
}) {
  return (
    <View style={s.pair}>
      <TradeButton label={copy.waiting.decline} tone="quiet" onPress={onDecline} style={{ flex: 1 }} />
      <TradeButton label={acceptLabel} onPress={onAccept} style={{ flex: 1 }} />
    </View>
  );
}

/* ─────────────────────────── the offer step ─────────────────────────── */

/** An offer sent TO the viewer, with the decision. `flow` is `useOfferDecisionFlow()`. */
export function OfferPanel({
  offer,
  flow,
  onOpenTrade,
}: {
  offer: LiveOffer;
  flow: {
    accept: () => void;
    decline: () => void;
    decided: { action: "accept" | "decline"; result: OfferDecided } | null;
    failure: string | null;
    unavailable?: boolean;
    receiverPays: boolean;
    fee: number;
    balance: number | null;
  };
  onOpenTrade: (tradeId: string) => void;
}) {
  const partner = present.firstName(offer.counterparty.name);
  const proposerPaid = flow.fee > 0 && offer.bridgeFeePayer === "proposer";

  return (
    <View style={s.panel}>
      <Title>{copy.tradeScreen.offerFrom(partner)}</Title>
      {offer.offeredBracket !== null && offer.targetBracket !== null ? (
        <Body>{`${bracketLabel(offer.offeredBracket)} for your ${bracketLabel(offer.targetBracket)}`}</Body>
      ) : null}
      {flow.decided ? null : <Body tone="muted">{copy.tradeScreen.replyBy(replyBy(offer.createdAt))}</Body>}

      {flow.receiverPays ? <PromiseStrip>{copy.waiting.youWouldPay(flow.fee)}</PromiseStrip> : null}
      {proposerPaid ? <Body tone="muted">{copy.waiting.theyPaid(partner, flow.fee)}</Body> : null}

      {offer.message ? (
        <View style={s.quote}>
          <Text style={[textStyle(type.sectionHeading), { color: color.inkSecondary }]}>
            {`${partner}'s message`}
          </Text>
          <Body tone="ink">{offer.message}</Body>
        </View>
      ) : null}

      <Failure>{flow.failure}</Failure>

      {flow.decided ? (
        <View style={{ gap: space.browse.searchGap }}>
          <Body tone="ink">
            {flow.decided.action === "accept"
              ? flow.decided.result.chargedLeaves
                ? copy.tradeScreen.acceptedHeld(flow.decided.result.chargedLeaves)
                : copy.tradeScreen.accepted
              : copy.tradeScreen.declined}
          </Body>
          {flow.decided.action === "accept" && flow.decided.result.tradeId ? (
            <TradeButton
              label={copy.chatOffer.openTrade}
              onPress={() => onOpenTrade(flow.decided!.result.tradeId!)}
            />
          ) : null}
        </View>
      ) : flow.unavailable ? (
        // The item went away: say so, and leave Decline as the only action.
        <View style={{ gap: space.browse.searchGap }}>
          <Body tone="muted">This item isn't available any more, so the offer can't go ahead.</Body>
          <TradeButton label={copy.waiting.decline} tone="outline" onPress={flow.decline} />
        </View>
      ) : (
        <>
          <DecisionPair
            onDecline={flow.decline}
            onAccept={flow.accept}
            acceptLabel={
              flow.receiverPays ? `${copy.waiting.accept} · ${grouped(flow.fee)} fee` : copy.waiting.accept
            }
          />
          {flow.receiverPays ? (
            <Body tone="muted">
              {flow.balance !== null && flow.balance < flow.fee
                ? consentCopy.shortBody(flow.fee, flow.balance)
                : "Accepting opens the fee and your balance before anything is charged."}
            </Body>
          ) : null}
        </>
      )}
    </View>
  );
}

/** A swap request sent TO the viewer. Same pair; PATCH /api/trades underneath. */
export function RequestPanel({
  trade,
  onAccept,
  onDecline,
  failure,
}: {
  trade: ActiveTrade;
  onAccept: () => void;
  onDecline: () => void;
  failure: string | null;
}) {
  const partner = present.firstName(trade.counterparty.name);
  return (
    <View style={s.panel}>
      <Title>{copy.tradeScreen.requestFrom(partner)}</Title>
      <Body>{present.swapLine(trade)}</Body>
      <Failure>{failure}</Failure>
      <DecisionPair onDecline={onDecline} onAccept={onAccept} />
    </View>
  );
}

/* ──────────────────────────── the hub step ──────────────────────────── */

/**
 * An ACCEPTED trade with no agreed hub. The plan is read from GET …/meetup,
 * fresh on mount, exactly as the old picker read it: the list row can be 30 s
 * old, and this is where a "Renz suggested a place" tap lands.
 *
 * KEPT FRESH WHILE OPEN, NOT ONLY ON MOUNT. The trade screen's own liveness
 * refetches the trade list, and this panel prefers the `…/meetup` copy over
 * the list's, so before 8 Oct 2026 a phone whose socket was not delivering
 * sat on "Choose a hub" after the partner had suggested one — the two-phone
 * test that ended with two independent picks. The panel now runs the same
 * focus refetch + no-socket poll on its own query.
 */
export function HubStepPanel({ trade }: { trade: ActiveTrade }) {
  const router = useRouter();
  const options = useMeetupOptions(trade.id);
  useTradeLiveness(options.refetch);

  const partner = present.firstName(trade.counterparty.name);
  const plan = options.data ? options.data.plan : trade.meetup;
  const you = options.data?.you ?? (trade.direction === "sent" ? "sender" : "receiver");
  const state = meetupStateOf(plan, you);
  const openPicker = () => router.push(`/trade-meetup?id=${encodeURIComponent(trade.id)}`);
  const suggestAnother = () => showMeetupCounterIntro(openPicker);

  if (state === "waiting-on-them" && plan) {
    return (
      <WaitingPanel
        line={copy.tradeScreen.waitingOnSuggestion(partner)}
        detail={copy.meetup.where(plan.hub.name, meetupWhen(new Date(plan.at)))}
        links={<CardLink label={copy.tradeScreen.changeSuggestion} onPress={openPicker} />}
      />
    );
  }

  // AGREED ALREADY: the …/meetup read is fresher than the trade list the
  // parent chose this panel from (a push tapped after a background agree).
  // Say so, and refetch the list so the parent moves on to the handover step,
  // instead of falling through to "Choose a hub" for a settled plan.
  if (state === "agreed" && plan) {
    return <AgreedRefresh tradeId={trade.id} line={copy.meetup.where(plan.hub.name, meetupWhen(new Date(plan.at)))} />;
  }

  if (state === "expired" && plan) {
    // The card already says what happened and that it is free, so the button
    // goes straight to the picker (the chat card, with less room, still asks).
    return <MissedMeetupCard plan={plan} partner={partner} onReschedule={openPicker} />;
  }

  if (state === "yours-to-answer" && plan) {
    return (
      <SuggestionCard
        tradeId={trade.id}
        plan={plan}
        partner={partner}
        shared={!!options.data?.sharedHubIds.includes(plan.hub.id)}
        // Out of suggestions, the fair hub one included (9 Dec 2026): agree
        // or cancel from ···. Before this the button stayed and the two sides
        // could bounce the fair hub back and forth forever.
        onSuggestAnother={suggestRoom(options.data?.counters, plan) === "none" ? undefined : suggestAnother}
      />
    );
  }

  return (
    <View style={s.panel}>
      <Title>{copy.tradeScreen.hubStepTitle(partner)}</Title>
      <Body>{copy.tradeScreen.hubStepBody}</Body>
      <TradeButton label={copy.tradeScreen.chooseHub} onPress={openPicker} />
    </View>
  );
}

/** The completed-trade summary's names for each reward line. */
const REWARD_LABEL: Record<string, string> = {
  TRADE: "Trade reward",
  SAFEZONE_MEETUP: "Safe hub reward",
  FIRST_TRADE: "First trade bonus",
  VERIFIED_SWAP: "Verified swap",
};
/**
 * A 0-Leaf line is a denial the server recorded. Its reasons, from
 * awardTask() in the API: the same partner within 30 days, or the weekly
 * task limit. The ledger does not say which, so both are named.
 */
const REWARD_NOT_PAID: Record<string, string> = {
  SAFEZONE_MEETUP: "Not paid: same partner within 30 days, or weekly limit reached",
  FIRST_TRADE: "Not paid: weekly limit reached",
};

function AgreedRefresh({ tradeId, line }: { tradeId: string; line: string }) {
  const qc = useQueryClient();
  useEffect(() => {
    void qc.invalidateQueries({ queryKey: TRADES_ACTIVE_KEY });
    void qc.invalidateQueries({ queryKey: meetupKey(tradeId) });
  }, [qc, tradeId]);
  return <WaitingPanel line={copy.meetup.agreed} detail={line} />;
}

/**
 * The partner's standing suggestion with Agree / Suggest another. The hub
 * step draws it, and so does the picker when the server answers a pick with
 * MEETUP_PENDING_FROM_PARTNER — `notice` is that screen's
 * "<name> already suggested a hub" line.
 */
export function SuggestionCard({
  tradeId,
  plan,
  partner,
  shared = false,
  notice,
  onSuggestAnother,
  onAgreed,
}: {
  tradeId: string;
  plan: MeetupPlan;
  partner: string;
  /** Both listings name the suggested hub: show the safe hub reward chip. */
  shared?: boolean;
  notice?: string | null;
  /** Leave out when the viewer has no suggestions left: only Agree shows. */
  onSuggestAnother?: () => void;
  onAgreed?: () => void;
}) {
  const accept = useAcceptMeetup(tradeId);
  const qc = useQueryClient();
  const [failure, setFailure] = useState<string | null>(null);
  const [rewardOpen, setRewardOpen] = useState(false);
  const passed = meetupPlanPassed(plan.at);

  const agree = () => {
    setFailure(null);
    accept.mutate(
      { confirmHubId: plan.hub.id, confirmAt: plan.at },
      {
        onSuccess: () => onAgreed?.(),
        onError: (e) => {
          setFailure(e instanceof ApiError ? e.message : UNCONFIRMED_MESSAGE);
          // EVERY failure refetches, not only a plan conflict. A reply that was
          // lost or unreadable says nothing about whether the agreement was
          // saved — the server may hold it already — so the screen re-reads
          // the plan rather than leave the Agree button up over an agreed plan.
          void qc.invalidateQueries({ queryKey: meetupKey(tradeId) });
          void qc.invalidateQueries({ queryKey: TRADES_ACTIVE_KEY });
        },
      },
    );
  };
  return (
    <View style={s.panel}>
      {notice ? <Body tone="ink">{notice}</Body> : null}
      <Text style={[textStyle(type.sectionHeading), { color: color.inkSecondary }]}>
        {copy.tradeScreen.theySuggested(partner)}
      </Text>
      <View style={s.suggestion}>
        <Text style={[textStyle(type.username), { color: color.ink }]}>{plan.hub.name}</Text>
        <Text style={[textStyle(type.metadata), { color: color.inkSecondary }]}>
          {[plan.hub.typeLabel, plan.hub.city].filter(Boolean).join(" · ")}
        </Text>
        {shared ? (
          <View style={{ flexDirection: "row", marginTop: 4 }}>
            <RewardChip onPress={() => setRewardOpen(true)} />
          </View>
        ) : null}
        <Text style={[textStyle(type.detailBody), { color: color.ink, marginTop: 4 }]}>
          {meetupWhen(new Date(plan.at))}
        </Text>
        {plan.note ? <Body>{plan.note}</Body> : null}
      </View>
      <Failure>{failure}</Failure>
      {passed ? (
        // 9 Dec 2026: the server refuses to agree to a time that has gone by.
        <Body>{`That time has passed. Pick a new time for ${partner}; it doesn't use up a suggestion.`}</Body>
      ) : onSuggestAnother ? null : (
        <Body>{`You have used all your suggestions. Agree to meet here, or cancel at no cost from ···.`}</Body>
      )}
      <View style={s.pair}>
        {onSuggestAnother ? (
          <TradeButton
            label={passed ? "Reschedule" : copy.tradeScreen.suggestAnother}
            tone="outline"
            onPress={onSuggestAnother}
            style={{ flex: 1 }}
          />
        ) : null}
        {passed ? null : (
          <TradeButton
            label={copy.tradeScreen.agree}
            onPress={agree}
            disabled={accept.isPending}
            accessibilityLabel={`Agree to meet at ${plan.hub.name}`}
            style={{ flex: 1 }}
          />
        )}
      </View>
      {rewardOpen ? <SafeHubRewardSheet onClose={() => setRewardOpen(false)} /> : null}
    </View>
  );
}

/**
 * A meetup whose time went by (Copilot's reschedule, restyled 9 Dec 2026 as
 * the agreed meetup card's sibling on the trade screen: same white card and
 * head strip, a red-tinted head instead of the green check, one ticket).
 */
export function MissedMeetupCard({
  plan,
  partner,
  onReschedule,
}: {
  plan: MeetupPlan;
  partner: string;
  onReschedule: () => void;
}) {
  const agreed = !!plan.agreedAt;
  return (
    <View style={s.missed}>
      <View style={s.missedHead}>
        <WarningIcon size={16} stroke={2.2} color={rd.red} />
        <Text style={s.missedHeadText}>{agreed ? "You missed this meetup" : "This suggested time has passed"}</Text>
      </View>
      <View style={{ paddingHorizontal: 12, paddingVertical: 10, gap: 4 }}>
        <Text style={s.missedHub}>{plan.hub.name}</Text>
        <Text style={s.missedWhen}>{meetupWhen(new Date(plan.at))}</Text>
        <Text style={s.missedNote}>
          {`Your trade is still on. Pick a new place and time for ${partner} to agree to. It doesn't use up a suggestion.`}
        </Text>
      </View>
      <View style={{ paddingHorizontal: 12, paddingBottom: 12 }}>
        <Ticket label="Reschedule" onPress={onReschedule} height={42} cutFrom={rd.white} textStyle={{ fontSize: 14.5 }} />
      </View>
    </View>
  );
}

/* ─────────────────────────────── waiting ────────────────────────────── */

/** What the viewer is waiting on, and the quiet links that are still theirs. */
export function WaitingPanel({
  line,
  detail,
  links,
}: {
  line: string;
  detail?: string | null;
  links?: ReactNode;
}) {
  return (
    <View style={s.panel}>
      <Body tone="ink">{line}</Body>
      {detail ? <Body>{detail}</Body> : null}
      {links ? <View style={s.links}>{links}</View> : null}
    </View>
  );
}

/* ──────────────────────────── finished trades ───────────────────────── */

/** Board C4: a finished trade, with Chiggy, the rewards and what's next. */
/** A finished or called-off trade. No message button: the trade is over (john, 30 Nov 2026). */
export function DonePanel({ trade }: { trade: ActiveTrade }) {
  const router = useRouter();
  const partner = present.firstName(trade.counterparty.name);
  const when = new Date(trade.updatedAt);
  const matched = trade.codesMatchedAt ? Date.parse(trade.codesMatchedAt) : null;
  // Your balance after the rewards (gap C4, 30 Nov 2026): the live balance
  // Home already reads, which includes this trade's points once it completes.
  const { viewer, acting } = useHome();
  const balance = acting ? acting.leaves : viewer?.leaves;

  if (trade.status !== "COMPLETED") {
    const headline = trade.status === "REJECTED" ? copy.tradeScreen.declinedBy(partner) : copy.tradeScreen.calledOff;
    return (
      <View style={d.endedCard}>
        <Image source={MASCOT.worry} contentFit="contain" style={{ width: 76, height: 76 }} accessible={false} />
        <Text style={d.endedText}>{headline}</Text>
      </View>
    );
  }

  const got = present.tradeSides(trade).get.title.split(/[,(]/)[0]!.trim();
  const rows: { label: string; value: string }[] = [];
  if (trade.rewards && trade.rewards.length > 0) {
    for (const r of trade.rewards) {
      rows.push({
        label: REWARD_LABEL[r.kind] ?? "Points reward",
        value:
          r.leaves > 0
            ? `+${r.leaves} points`
            : r.reason === "repeat_partner"
              ? `Not paid: you traded with ${partner} in the last 30 days`
              : r.reason === "weekly_cap"
                ? "Not paid: weekly reward limit reached"
                : REWARD_NOT_PAID[r.kind] ?? "Not paid",
      });
    }
  } else {
    rows.push({ label: "Trade reward", value: trade.rewardLeaves === null ? "None" : `+${trade.rewardLeaves} points` });
  }
  if (balance !== undefined && balance !== null) {
    rows.push({ label: "Your balance now", value: `${balance.toLocaleString()} points` });
  }
  if (!trade.safeZoneHub && trade.meetup && !(trade.rewards ?? []).some((r) => r.kind === "SAFEZONE_MEETUP")) {
    rows.push({ label: "Safe hub reward", value: "Not eligible: this hub wasn't on both listings" });
  }
  rows.push({ label: "Swapped", value: `${shortDate(when)}, ${clockTime(matched ?? when.getTime())}` });
  rows.push({ label: "Your rating", value: trade.myReview ? `${trade.myReview.rating}/5` : "Not rated yet" });
  if (trade.receivedReview) rows.push({ label: `${partner}'s rating`, value: `${trade.receivedReview.rating}/5` });

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Image source={MASCOT.celebrateTrimmed} contentFit="contain" style={{ width: 76, height: 76 }} accessible={false} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={d.h}>Trade complete!</Text>
          <Text style={d.lead}>{`The ${got} is yours now. Enjoy it!`}</Text>
        </View>
      </View>
      <View style={d.table}>
        {rows.map((r, i) => (
          <View key={`${r.label}-${i}`} style={[d.row, i < rows.length - 1 && d.rowLine]}>
            <Text style={d.label}>{r.label}</Text>
            <Text style={d.value}>{r.value}</Text>
          </View>
        ))}
      </View>
      <Text style={d.foot}>{`${partner} also gets their rewards. You can both leave a review for 7 days.`}</Text>
      <View style={{ gap: 8, marginTop: 4 }}>
        {!trade.myReview ? (
          <Ticket label={`Rate ${partner}`} onPress={() => router.push(`/rate-trade?id=${encodeURIComponent(trade.id)}`)} height={52} />
        ) : null}
      </View>
    </View>
  );
}

const d = StyleSheet.create({
  h: { fontFamily: rf.bold, fontSize: 20, color: rd.ink },
  lead: { fontFamily: rf.regular, fontSize: 13.5, color: rd.ink2, marginTop: 2 },
  table: { borderWidth: 1, borderColor: rd.line, borderRadius: 12, paddingVertical: 2, paddingHorizontal: 14 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 10 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: rd.lineSoft },
  label: { fontFamily: rf.regular, fontSize: 14, color: rd.muted },
  value: { flexShrink: 1, fontFamily: rf.semi, fontSize: 14, color: rd.ink, textAlign: "right" },
  foot: { alignSelf: "center", maxWidth: 280, fontFamily: rf.regular, fontSize: 12.5, color: rd.muted, textAlign: "center" },
  btn: { borderRadius: 12, padding: 14, alignItems: "center" },
  btnText: { fontFamily: rf.bold, fontSize: 15.5 },
  endedCard: { borderWidth: 1, borderColor: rd.line, borderRadius: 16, padding: 16, alignItems: "center", gap: 6 },
  endedText: { fontFamily: rf.semi, fontSize: 15, color: rd.ink, textAlign: "center" },
});

/* ──────────────────────────── the bridging fee ──────────────────────── */

/**
 * The fee on a trade, from the viewer's side. Display only: the hold and the
 * payout happen on the server, on accept and on completion.
 */
export function FeeNote({ trade }: { trade: ActiveTrade }) {
  const fee = trade.bridgeFeeLeaves ?? 0;
  if (fee <= 0 || trade.bridgeFeePaidBySender == null) return null;
  const partner = present.firstName(trade.counterparty.name);
  const viewerPaid = trade.bridgeFeePaidBySender === (trade.direction === "sent");
  const line =
    trade.status === "COMPLETED"
      ? viewerPaid
        ? copy.code.feePaidOut(fee, partner)
        : copy.code.feeReceived(fee, partner)
      : trade.status === "REJECTED" || trade.status === "CANCELLED"
        ? null
        : present.tradeFeeLine(trade);
  if (!line) return null;
  return (
    <View style={s.fee}>
      <Text style={[textStyle(type.sectionHeading), { color: color.inkSecondary }]}>
        {copy.tradeScreen.feeLabel}
      </Text>
      <Body>{line}</Body>
    </View>
  );
}

const s = StyleSheet.create({
  panel: { gap: space.home.tileBody },
  missed: { backgroundColor: rd.white, borderRadius: 16, overflow: "hidden", shadowColor: "#503c14", shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  missedHead: { backgroundColor: rd.redTrack, paddingVertical: 10, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
  missedHeadText: { fontFamily: rf.bold, fontSize: 13.5, color: rd.red },
  missedHub: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  missedWhen: { fontFamily: rf.regular, fontSize: 13.5, color: rd.muted, textDecorationLine: "line-through" },
  missedNote: { fontFamily: rf.regular, fontSize: 12.5, color: rd.ink2, lineHeight: 17 },
  pair: { flexDirection: "row", gap: space.browse.searchGap },
  links: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: space.home.tileBody * 2,
    rowGap: space.browse.searchGap,
  },
  quote: { gap: 4 },
  suggestion: {
    gap: 2,
    padding: space.home.tileBody,
    borderRadius: radius.hubRow,
    borderWidth: offerBorder.selected,
    borderColor: color.forest,
  },
  details: { gap: space.browse.searchGap },
  detail: { flexDirection: "row", justifyContent: "space-between", gap: space.home.tileBody },
  fee: {
    gap: 4,
    paddingTop: space.home.tileBody,
    borderTopWidth: offerBorder.rule,
    borderTopColor: color.divider,
  },
});
