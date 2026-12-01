import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";

import type { OfferDecided } from "../../api/trades";
import type { LiveOffer } from "../../api/types";
import { bracketOf } from "../../lib/brackets";
import { Image } from "expo-image";
import { sizedImage } from "../../media/image-url";
import { rd, rf } from "../../theme/redesign";
import { showDialog } from "../dialog";
import { MessageIcon, SwapIcon } from "../icons";
import { RdBack } from "../market/glyphs";
import { MascotEmptyState } from "../MascotEmptyState";
import { Tappable } from "../Tappable";
import { Face, firstName, offerRelation } from "./listing-ui";
import { FailurePopup } from "../FailurePopup";
import { PremiumName } from "../PremiumName";
import { CounterSheet } from "./CounterSheet";

/**
 * The received-offer view of /trade (Nov 2026): one offer, compared side by
 * side with the listing it is for, and decided.
 *
 *   You give | You get        two equal photos, the trade icon between
 *   the bracket ladder        1 to 10, yours and theirs marked, then one
 *                             sentence on the bridging fee: who, how much, when
 *   the trader                name, tier, rating, message, chat
 *   Decline | Accept          Accept names the fee when you would pay it
 *
 * The decision itself is `useOfferDecisionFlow()`, unchanged: the consent sheet
 * when the viewer pays a bridging fee, the Premium gate, the error sentence.
 * What this adds is a confirmation for the free case too, because accepting
 * declines every other offer on the item, and that is worth one tap to agree to.
 */

export interface DecisionFlow {
  accept: () => void;
  decline: () => void;
  busy: boolean;
  decided: { action: "accept" | "decline"; result: OfferDecided } | null;
  failure: string | null;
  /** The item in the offer has gone; only Decline is left. */
  unavailable?: boolean;
  receiverPays: boolean;
  fee: number;
}


export function CompareOffer({
  offer,
  flow,
  position,
  others,
  onBack,
  onNext,
  onChat,
  onOpenTrade,
}: {
  offer: LiveOffer;
  flow: DecisionFlow;
  /** "Offer 4 of 7" when opened from the inbox; null when opened on its own. */
  position: { index: number; total: number } | null;
  /** Other pending offers on the same item, which accepting declines. */
  others: number;
  onBack: () => void;
  onNext: (() => void) | null;
  onChat: () => void;
  onOpenTrade: (tradeId: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const partner = firstName(offer.counterparty.name);
  const theirs = offer.offeredItems[0];
  const mine = offer.post;
  const myValue = mine.valueLeaves ?? null;
  const theirValue = theirs?.valueLeaves ?? null;
  const myBracket = offer.targetBracket ?? (myValue != null ? bracketOf(myValue) : null);
  const theirBracket = offer.offeredBracket ?? (theirValue != null ? bracketOf(theirValue) : null);
  const rel = offerRelation(offer);
  const [countering, setCountering] = useState(false);

  // A decline goes straight back to the list: there is nothing left to look at.
  useEffect(() => {
    if (flow.decided?.action === "decline") onBack();
  }, [flow.decided, onBack]);

  const confirmAccept = () => {
    if (flow.receiverPays) {
      // The bridging-fee consent sheet is the confirmation in this case.
      flow.accept();
      return;
    }
    const lines = [
      "Both items are held for this trade until you meet.",
      rel.kind === "below" && rel.fee
        ? `${partner}'s ${rel.fee}-point bridging fee comes to you when the trade is done.`
        : "No bridging fee: both items are in the same bracket.",
      others > 0
        ? `The other ${others} offer${others === 1 ? " is" : "s are"} declined, and those traders are told.`
        : null,
    ].filter(Boolean);
    showDialog(
      `Trade your ${mine.title} for ${partner}'s ${theirs?.title ?? "item"}?`,
      lines.join("\n\n"),
      [
        { text: "Not yet", style: "cancel" },
        { text: "Accept trade", onPress: flow.accept },
      ],
      { pose: "box" },
    );
  };

  if (flow.decided?.action === "accept") {
    const tradeId = flow.decided.result.tradeId;
    return (
      <View style={[s.screen, { paddingTop: insets.top }]}>
        <Header title="Trade accepted" subtitle={mine.title} onBack={onBack} />
        <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 32 }}>
          <MascotEmptyState
            pose="celebrate"
            title={`You're trading with ${partner}`}
            message={`Your ${mine.title} for their ${theirs?.title ?? "item"}. Next: pick a Safe-Zone Hub and a time, meet and check the item, then enter each other's codes.`}
            action={tradeId ? { label: "Pick a hub and time", onPress: () => onOpenTrade(tradeId) } : undefined}
          />
        </ScrollView>
      </View>
    );
  }

  const title = `${partner}'s offer`;
  const subtitle = position ? `Offer ${position.index + 1} of ${position.total} · ${mine.title}` : mine.title;
  const who = offer.counterparty;
  const reviews = who.reviewCount ?? 0;
  const whoLine = [
    who.idVerified ? "ID verified" : null,
    reviews > 0 && (who.rating ?? 0) > 0 ? (who.rating ?? 0).toFixed(1) : null,
    who.tradeCount ? `${who.tradeCount} ${who.tradeCount === 1 ? "trade" : "trades"}` : null,
    reviews > 0 ? `${reviews} ${reviews === 1 ? "review" : "reviews"}` : who.tradeCount ? null : "New trader",
  ]
    .filter(Boolean)
    .join(" · ");
  const brackets =
    myBracket != null && theirBracket != null
      ? myBracket === theirBracket
        ? `Both Bracket ${myBracket}`
        : `Yours ${myBracket} · theirs ${theirBracket}`
      : "Not known yet";
  const fee =
    rel.kind === "same"
      ? "None"
      : rel.kind === "below"
        ? `${partner} pays ${rel.fee ?? "the"} points`
        : `You pay ${rel.fee ?? "the"} points`;

  return (
    <View style={[s.screen, { paddingTop: insets.top }]}>
      <Header
        title={title}
        subtitle={subtitle}
        onBack={onBack}
        trailing={
          onNext ? (
            <Tappable
              onPress={onNext}
              accessibilityRole="button"
              accessibilityLabel={position ? `Next offer, ${((position.index + 1) % position.total) + 1} of ${position.total}` : "Next offer"}
              hitSlop={6}
              style={s.next}
            >
              <Text style={s.nextText}>Next offer ›</Text>
            </Tappable>
          ) : null
        }
      />

      <ScrollView contentContainerStyle={s.body}>
        {/* A counter to an offer you sent (1 Dec 2026). */}
        {offer.counterOf ? (
          <View style={s.counterNote} accessibilityRole="text">
            {offer.counterOf.offeredItem ? (
              <View style={s.counterRow}>
                <Text style={s.counterKey}>You offered</Text>
                <Text style={s.counterWas} numberOfLines={2}>{offer.counterOf.offeredItem.title}</Text>
              </View>
            ) : null}
            <View style={[s.counterRow, offer.counterOf.offeredItem ? s.counterRowNext : null]}>
              <Text style={s.counterKey}>{`${partner} asked for`}</Text>
              <Text style={s.counterNow} numberOfLines={2}>{mine.title}</Text>
            </View>
          </View>
        ) : null}
        {/* The trade, as two equal tickets: what you give, what you get. */}
        <View style={s.tickets}>
          <Ticket label="YOU GIVE" title={mine.title} image={mine.image ?? null} bracket={myBracket} />
          <View style={s.disc} importantForAccessibility="no-hide-descendants">
            <SwapIcon size={16} stroke={2.2} color={rd.ink} />
          </View>
          <Ticket label="YOU GET" title={theirs?.title ?? "An item"} image={theirs?.image ?? null} bracket={theirBracket} highlight />
        </View>

        <View style={s.facts}>
          <Fact label="Brackets" value={brackets} />
          <Fact label="Bridging fee" value={fee} last={!offer.message} />
          {offer.message ? <Fact label="Message" value={`"${offer.message}"`} last /> : null}
        </View>

        <Tappable
          onPress={() => router.push({ pathname: "/user", params: { id: who.id } })}
          accessibilityRole="button"
          accessibilityLabel={`View ${who.name}'s profile. ${whoLine}`}
          style={s.person}
          pressedStyle={{ backgroundColor: rd.canvas }}
        >
          <Face name={who.name} avatar={who.avatar} size={40} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <PremiumName premium={who.premium} style={s.personName}>
              {who.name}
            </PremiumName>
            <Text style={s.personSub} numberOfLines={1}>
              {whoLine}
            </Text>
          </View>
          <Tappable onPress={onChat} accessibilityRole="button" accessibilityLabel={`Message ${who.name}`} style={s.chat}>
            <MessageIcon size={18} stroke={1.9} color={rd.ink} />
          </Tappable>
        </Tappable>

        {others > 0 ? (
          <Text style={s.meta}>
            {`Accepting this declines the other ${others} offer${others === 1 ? "" : "s"} on your ${mine.title}.`}
          </Text>
        ) : null}

        <FailurePopup message={flow.failure} title="Could not finish that" />
      </ScrollView>

      <View style={[s.bar, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <Tappable
          onPress={flow.decline}
          disabled={flow.busy}
          accessibilityRole="button"
          accessibilityLabel={`Decline ${partner}'s offer`}
          style={[s.decline, flow.unavailable && { flex: 1 }]}
          pressedStyle={{ opacity: 0.8 }}
        >
          <Text style={s.declineText}>Decline</Text>
        </Tappable>
        {/* Counter (1 Dec 2026): ask for a different listing of theirs. */}
        {flow.unavailable ? null : (
          <Tappable
            onPress={() => setCountering(true)}
            disabled={flow.busy}
            accessibilityRole="button"
            accessibilityLabel={`Counter ${partner}'s offer`}
            style={s.decline}
            pressedStyle={{ opacity: 0.8 }}
          >
            <Text style={s.declineText}>Counter</Text>
          </Tappable>
        )}
        {/* The item went away: Decline is the only thing left to do. */}
        {flow.unavailable ? null : (
          <Tappable onPress={confirmAccept} disabled={flow.busy} accessibilityRole="button" style={s.accept} pressedStyle={{ opacity: 0.85 }}>
            {flow.busy ? (
              <ActivityIndicator color={rd.white} />
            ) : (
              <Text style={s.acceptText}>{flow.receiverPays ? `Accept · pay ${flow.fee} points` : "Accept trade"}</Text>
            )}
          </Tappable>
        )}
      </View>
      <CounterSheet offer={offer} open={countering} onClose={() => setCountering(false)} onSent={() => { setCountering(false); onBack(); }} />
    </View>
  );
}

function Header({
  title,
  subtitle,
  onBack,
  trailing,
}: {
  title: string;
  subtitle: string;
  onBack: () => void;
  trailing?: React.ReactNode;
}) {
  return (
    <View style={s.header}>
      <Tappable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" style={s.back}>
        <RdBack size={22} color={rd.ink} />
      </Tappable>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.headerTitle} numberOfLines={1} accessibilityRole="header">
          {title}
        </Text>
        <Text style={s.headerSub} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      {trailing}
    </View>
  );
}

function Ticket({
  label,
  title,
  image,
  bracket,
  highlight,
}: {
  label: string;
  title: string;
  image: string | null;
  bracket: number | null;
  highlight?: boolean;
}) {
  return (
    <View style={[s.ticket, highlight && s.ticketGet]} accessible accessibilityLabel={`${label.toLowerCase()}: ${title}${bracket ? `, Bracket ${bracket}` : ""}`}>
      <Text style={s.ticketLabel}>{label}</Text>
      <View style={s.ticketPhoto}>
        {image ? <Image source={{ uri: sizedImage(image, "card") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
      </View>
      <Text style={s.ticketTitle} numberOfLines={2}>
        {title}
      </Text>
      <Text style={s.ticketSub}>{bracket ? `Bracket ${bracket}` : "No value yet"}</Text>
    </View>
  );
}

function Fact({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[s.fact, !last && s.factRule]}>
      <Text style={s.factLabel}>{label}</Text>
      <Text style={s.factValue} numberOfLines={3}>
        {value}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: rd.white },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 8,
    paddingLeft: 4,
    paddingRight: 12,
    borderBottomWidth: 1,
    borderBottomColor: rd.line,
  },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontFamily: rf.bold, fontSize: 17, color: rd.ink },
  headerSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  next: { padding: 8 },
  nextText: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  body: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 24, gap: 12 },
  tickets: { flexDirection: "row", gap: 10, alignItems: "stretch" },
  ticket: { flex: 1, minWidth: 0, borderWidth: 1, borderColor: rd.line, borderRadius: 14, padding: 8, gap: 6 },
  ticketGet: { borderWidth: 2, borderColor: rd.green },
  ticketLabel: { fontFamily: rf.bold, fontSize: 11, letterSpacing: 0.6, color: rd.muted },
  ticketPhoto: { height: 118, borderRadius: 10, overflow: "hidden", backgroundColor: rd.field },
  ticketTitle: { fontFamily: rf.bold, fontSize: 14, lineHeight: 18, color: rd.ink },
  ticketSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.ink2 },
  disc: {
    alignSelf: "center",
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: rd.field,
    alignItems: "center",
    justifyContent: "center",
  },
  facts: { borderWidth: 1, borderColor: rd.line, borderRadius: 12, paddingVertical: 2, paddingHorizontal: 12 },
  fact: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 9 },
  factRule: { borderBottomWidth: 1, borderBottomColor: rd.lineSoft },
  factLabel: { fontFamily: rf.regular, fontSize: 13.5, color: rd.muted },
  factValue: { flexShrink: 1, textAlign: "right", fontFamily: rf.semi, fontSize: 13.5, color: rd.ink },
  person: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: rd.line,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  personName: { fontFamily: rf.bold, fontSize: 14.5, color: rd.ink },
  personSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  chat: { width: 38, height: 38, borderRadius: 19, backgroundColor: rd.control, alignItems: "center", justifyContent: "center" },
  meta: { fontFamily: rf.regular, fontSize: 12.5, lineHeight: 18, color: rd.muted },
  bar: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: rd.line,
    backgroundColor: rd.white,
  },
  decline: { backgroundColor: rd.control, borderRadius: 10, paddingVertical: 13, paddingHorizontal: 18, alignItems: "center", justifyContent: "center" },
  declineText: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  // A counter, said plainly (1 Dec 2026): what was offered, struck, and what
  // they asked for instead. A rule on the left, no tinted box.
  counterNote: { borderLeftWidth: 3, borderLeftColor: rd.ink, paddingLeft: 12, paddingVertical: 2 },
  counterRow: { flexDirection: "row", alignItems: "baseline", gap: 10, paddingVertical: 5 },
  counterRowNext: { borderTopWidth: 1, borderTopColor: rd.line },
  counterKey: { width: 104, fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  counterWas: { flex: 1, fontFamily: rf.medium, fontSize: 14, color: "#8a8f84", textDecorationLine: "line-through" },
  counterNow: { flex: 1, fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  accept: { flex: 1, backgroundColor: rd.green, borderRadius: 10, paddingVertical: 13, alignItems: "center", justifyContent: "center" },
  acceptText: { fontFamily: rf.bold, fontSize: 15, color: rd.white },
});
