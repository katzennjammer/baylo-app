import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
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
import { RdBack, RdCheckBadge } from "../market/glyphs";
import { MASCOT } from "../../media/mascots";
import { MascotEmptyState } from "../MascotEmptyState";
import { Tappable } from "../Tappable";
import { Face, firstName, offerRelation } from "./listing-ui";
import { FailurePopup } from "../FailurePopup";
import { PremiumName } from "../PremiumName";
import { CounterSheet } from "./CounterSheet";
import { MINT, PAPER, PaperDots, Stamp, Ticket as TicketButton } from "../paper-kit";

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
  /** Null when opened from their chat: no Message button then. */
  onChat: (() => void) | null;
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
  // No "ID verified" chip (3 Dec 2026): the blue check beside the name says it.
  const whoLine = [
    reviews > 0 && (who.rating ?? 0) > 0 ? `★ ${(who.rating ?? 0).toFixed(1)}` : null,
    who.tradeCount ? `${who.tradeCount} ${who.tradeCount === 1 ? "trade" : "trades"}` : null,
    reviews > 0 ? null : who.tradeCount ? null : "New trader",
  ]
    .filter(Boolean)
    .join(" · ");
  // Board 5: what the facts card said, as two stamps.
  const bracketStamp =
    myBracket != null && theirBracket != null
      ? `BRACKET ${theirBracket} FOR ${myBracket}`
      : "BRACKET NOT KNOWN YET";
  const feeStamp =
    rel.kind === "same"
      ? "NO BRIDGING FEE"
      : rel.kind === "below"
        ? `${partner.toUpperCase()} PAYS ${rel.fee ?? "THE"} POINTS`
        : `YOU PAY ${rel.fee ?? "THE"} POINTS`;

  return (
    <View style={[s.screen, { paddingTop: insets.top }]}>
      <PaperDots />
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
        {/* The trade, as two taped polaroids: what you give, what you get. */}
        <View style={s.tickets}>
          <Polaroid label="You give" title={mine.title} image={mine.image ?? null} bracket={myBracket} tilt="-2deg" />
          <View style={s.disc} importantForAccessibility="no-hide-descendants">
            <SwapIcon size={18} stroke={2.4} color={rd.white} />
          </View>
          <Polaroid label="You get" title={theirs?.title ?? "An item"} image={theirs?.image ?? null} bracket={theirBracket} tilt="2deg" tape={MINT} />
        </View>

        <View style={s.stamps}>
          <Stamp label={bracketStamp} rotate={-3} />
          <Stamp label={feeStamp} rotate={2} />
        </View>

        {offer.message ? (
          <View style={s.say} accessible accessibilityLabel={`${partner} wrote: ${offer.message}`}>
            <Face name={who.name} avatar={who.avatar} size={34} />
            <View style={s.bubble}>
              <Text style={s.bubbleText}>{`"${offer.message}"`}</Text>
            </View>
          </View>
        ) : null}

        <Tappable
          onPress={() => router.push({ pathname: "/user", params: { id: who.id } })}
          accessibilityRole="button"
          accessibilityLabel={`View ${who.name}'s profile.${who.idVerified ? " ID verified." : ""} ${whoLine}`}
          style={s.person}
          pressedStyle={{ opacity: 0.9 }}
        >
          {/* Round 2 (3 Dec 2026): the name gets the whole width and may wrap
              to two lines; Message moved under it as a full-width ticket, so
              it no longer covers the name. */}
          <View style={s.personRow}>
            <Face name={who.name} avatar={who.avatar} size={42} />
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5, minWidth: 0 }}>
                <PremiumName premium={who.premium} style={s.personName} rowStyle={{ flexShrink: 1 }} numberOfLines={2}>
                  {who.name}
                </PremiumName>
                {who.idVerified ? <RdCheckBadge size={15} /> : null}
              </View>
              {whoLine ? (
                <Text style={s.personSub} numberOfLines={1}>
                  {whoLine}
                </Text>
              ) : null}
            </View>
          </View>
          {/* Hidden when this screen was opened from their chat: Message
              would only lead back to where you came from. */}
          {onChat ? (
            <TicketButton
              label={`Message ${who.name.trim().split(/\s+/)[0] || who.name}`}
              tone="white"
              icon={<MessageIcon size={15} stroke={2} color={rd.ink} />}
              onPress={onChat}
              accessibilityLabel={`Message ${who.name}`}
              height={42}
              cutFrom={rd.white}
              style={{ marginTop: 10 }}
              textStyle={{ fontSize: 14.5 }}
            />
          ) : null}
        </Tappable>

        {others > 0 ? (
          <View style={s.warn}>
            <Image source={MASCOT.worry} contentFit="contain" style={s.warnDuck} accessible={false} />
            <Text style={s.warnText}>
              {"Accepting this declines the other "}
              <Text style={{ fontFamily: rf.bold }}>{`${others} offer${others === 1 ? "" : "s"}`}</Text>
              {` on your ${mine.title}.`}
            </Text>
          </View>
        ) : null}

        <FailurePopup message={flow.failure} title="Could not finish that" />
      </ScrollView>

      <View style={[s.bar, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <TicketButton
          label="Decline"
          tone="red"
          onPress={flow.decline}
          disabled={flow.busy}
          accessibilityLabel={`Decline ${partner}'s offer`}
          height={50}
          cutFrom={PAPER}
          style={flow.unavailable ? { flex: 1 } : s.decline}
          textStyle={s.declineText}
        />
        {/* Counter (1 Dec 2026): ask for a different listing of theirs. */}
        {flow.unavailable ? null : (
          <TicketButton
            label="Counter"
            tone="green"
            onPress={() => setCountering(true)}
            disabled={flow.busy}
            accessibilityLabel={`Counter ${partner}'s offer`}
            height={50}
            cutFrom={PAPER}
            style={s.decline}
            textStyle={s.declineText}
          />
        )}
        {/* The item went away: Decline is the only thing left to do. */}
        {flow.unavailable ? null : (
          <TicketButton label={flow.receiverPays ? `Accept · pay ${flow.fee} points` : "Accept trade"} onPress={confirmAccept} busy={flow.busy} height={50} cutFrom={PAPER} style={{ width: "100%" }} textStyle={{ fontSize: 16 }} />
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

function Polaroid({
  label,
  title,
  image,
  bracket,
  tilt,
  tape = "rgba(246,211,90,0.85)",
}: {
  label: string;
  title: string;
  image: string | null;
  bracket: number | null;
  tilt: string;
  tape?: string;
}) {
  return (
    <View style={[s.pol, { transform: [{ rotate: tilt }] }]} accessible accessibilityLabel={`${label}: ${title}${bracket ? `, Bracket ${bracket}` : ""}`}>
      <View style={[s.polTape, { backgroundColor: tape }]} />
      <View style={s.polPhoto}>
        {image ? <Image source={{ uri: sizedImage(image, "card") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
      </View>
      <Text style={s.polTitle} numberOfLines={2}>
        {title}
      </Text>
      <Text style={s.polSub}>{bracket ? `${label} · Bracket ${bracket}` : `${label} · no value yet`}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PAPER },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
    paddingLeft: 12,
    paddingRight: 12,
    backgroundColor: PAPER,
  },
  back: { width: 38, height: 38, borderRadius: 19, backgroundColor: rd.white, alignItems: "center", justifyContent: "center", shadowColor: "#503c14", shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  headerTitle: { fontFamily: rf.display, fontSize: 19, color: rd.ink },
  headerSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  next: { padding: 8 },
  nextText: { fontFamily: rf.bold, fontSize: 14, color: rd.green },
  body: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 24, gap: 14 },
  tickets: { flexDirection: "row", gap: 8, alignItems: "center" },
  pol: { flex: 1, minWidth: 0, backgroundColor: rd.white, padding: 7, paddingBottom: 10, gap: 3, shadowColor: "#503c14", shadowOpacity: 0.14, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  polTape: { position: "absolute", top: -9, alignSelf: "center", width: 50, height: 16, zIndex: 2, transform: [{ rotate: "-3deg" }] },
  polPhoto: { height: 112, overflow: "hidden", backgroundColor: rd.field, marginBottom: 4 },
  polTitle: { fontFamily: rf.bold, fontSize: 13.5, lineHeight: 17, color: rd.ink },
  polSub: { fontFamily: rf.regular, fontSize: 11.5, color: rd.muted },
  disc: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: rd.green,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3,
    borderColor: rd.white,
  },
  stamps: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 10 },
  say: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  bubble: { flex: 1, backgroundColor: rd.white, borderRadius: 16, borderBottomLeftRadius: 4, paddingHorizontal: 14, paddingVertical: 10, shadowColor: "#503c14", shadowOpacity: 0.07, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  bubbleText: { fontFamily: rf.medium, fontSize: 14.5, lineHeight: 20, color: rd.ink },
  personRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  person: {
    backgroundColor: rd.white,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 12,
    shadowColor: "#503c14",
    shadowOpacity: 0.07,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  personName: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  personSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  warn: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#fff3c4", borderRadius: 4, paddingVertical: 10, paddingHorizontal: 12, transform: [{ rotate: "-0.6deg" }], shadowColor: "#503c14", shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  warnDuck: { width: 46, height: 52 },
  warnText: { flex: 1, fontFamily: rf.regular, fontSize: 13.5, lineHeight: 19, color: "#7a3d00" },
  meta: { fontFamily: rf.regular, fontSize: 12.5, lineHeight: 18, color: rd.muted },
  bar: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#efe6d2",
    backgroundColor: PAPER,
  },
  decline: { flex: 1 },
  declineText: { fontSize: 15 },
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
