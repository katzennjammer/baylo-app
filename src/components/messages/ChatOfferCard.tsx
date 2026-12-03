import { Image } from "expo-image";
import { Text, View, StyleSheet } from "react-native";

import { sizedImage } from "../../media/image-url";

import type { ActiveTrade, LiveOffer } from "../../api/types";
import { Tappable } from "../Tappable";
import { SwapIcon } from "../icons";
import { NOTE, Stamp, Ticket } from "../paper-kit";
import * as copy from "../trades/copy";
import * as present from "../trades/present";
import type { CardSide } from "../trades/present";
import { useOfferDecisionFlow } from "../trades/useOfferDecisionFlow";
import { FailurePopup } from "../FailurePopup";
import { rd, rf } from "../../theme/redesign";

/**
 * A trade offer in a chat thread, in the Trades tab's design (Round 2).
 *
 *   Trade offer from Aj                         [Your move]
 *   You give  [photo] Vans    ┆⇄┆  You get  [photo] Air Max
 *   [ Decline ]  [ Accept ]                     (receiver, pending)
 *
 * THE DECISION IS `useOfferDecisionFlow()` — the hook the trade screen's
 * offer panel uses. Same PATCH, same consent sheet for a receiver-pays bridge,
 * same Premium gate, same server sentence on a refusal. The buttons only show
 * while the offer is still in the viewer's live list (`live`): that list is
 * what says it is pending and addressed to whoever the viewer is acting as.
 *
 * Once answered, the card says how and links to the trade.
 *
 * ── THE CHIP IS THE TRADE'S STATE NOW, NOT THE MESSAGE'S ────────────────────
 *
 * Since Oct 2026 the chip reads the trade itself when the thread holds it
 * (`trade`, from the active list and recent history the thread already
 * fetches — see `chatTradeFor()`): Accepted, Hub set, Handoff, Done, Declined,
 * Cancelled. Without it — a trade older than history's 50 — it falls back to
 * the status saved in the thread's `offer_update` rows, as before.
 *
 * Layout: chip on top, then who it is from, the "You give / You get" split,
 * and "Open trade" as its own full-width footer row.
 */
export function ChatOfferCard({
  mine,
  partnerName,
  status,
  live,
  fallback,
  message,
  tradeId,
  trade,
  onOpen,
  onOpenTrade,
}: {
  mine: boolean;
  /** The other person in the thread. */
  partnerName: string;
  /** PENDING / ACCEPTED / DECLINED / …, from the newest offer_update. */
  status: string;
  /** The offer as the Trades list has it; present only while it is pending. */
  live: LiveOffer | undefined;
  /** Sides drawn from the message payload, when the offer is not live. */
  fallback: { give: CardSide; get: CardSide };
  message: string | null;
  /** The trade an accepted offer became, when the thread knows it. */
  tradeId: string | null;
  /** That trade's current row, when the thread holds it. */
  trade?: ActiveTrade | null;
  onOpen: () => void;
  onOpenTrade: (tradeId: string) => void;
}) {
  const partner = present.firstName(partnerName);
  const canDecide = !mine && status === "PENDING" && !!live && live.direction === "received";
  const flow = useOfferDecisionFlow(canDecide ? live! : null);

  const effective = flow.decided
    ? flow.decided.action === "accept"
      ? "ACCEPTED"
      : "DECLINED"
    : status.toUpperCase();
  const toTrade = flow.decided?.result.tradeId ?? tradeId ?? trade?.id ?? null;
  const sides = live ? present.offerSides(live) : fallback;
  // The trade's current state wins over the saved one, except right after a
  // decision on this card, which is newer than the cached trade list.
  const tradeChip = !flow.decided && trade ? present.chatTradeChip(trade) : null;

  const chip: { label: string; tone: "amber" | "green" | "grey" } = tradeChip
    ? tradeChip
    : effective === "PENDING"
      ? mine
        ? { label: copy.chatOffer.waitingFor(partner), tone: "grey" }
        : canDecide
          ? { label: copy.chatOffer.yourMove, tone: "amber" }
          : // Pending on the message but gone from the live list: it expired or
            // was withdrawn without an update row. Not "your move".
            { label: sentenceCase(effective), tone: "grey" }
      : effective === "ACCEPTED"
        ? { label: copy.chatOffer.accepted, tone: "green" }
        : effective === "DECLINED"
          ? { label: copy.chatOffer.declined, tone: "grey" }
          : effective === "COUNTERED"
            ? { label: mine ? `${partner} countered this offer` : "You countered this offer", tone: "grey" }
          : { label: sentenceCase(effective), tone: "grey" };

  const pendingDecision = canDecide && !flow.decided;
  const settled = !!tradeChip || effective !== "PENDING";

  const short = (t: string) => t.split(/[,(]/)[0]!.trim();
  const tone = flow.unavailable ? rd.muted : chip.tone === "green" ? rd.green : chip.tone === "amber" ? "#b8860b" : rd.muted;

  /*
   * Board 7 (3 Dec 2026): a taped note. What it is on top, both items as
   * polaroids around a swap disc, one sentence, where it stands, then a
   * ticket: See offer while it is yours to answer, Open trade once settled.
   */
  const get = short(sides.get.title);
  const give = short(sides.give.title);
  // Round 3 (john, 3 Dec 2026): a counter says so on both sides. The
  // counter is a new offer the other way round; the one it answered shows
  // a COUNTERED stamp.
  const isCounter = !!live?.counterOf;
  const countered = effective === "COUNTERED";
  const sentence = isCounter
    ? mine
      ? `You sent a counter-offer: your ${lowerFirst(give)} for ${partner}'s ${lowerFirst(get)}`
      : `${partner} countered: they'd rather have your ${lowerFirst(give)}`
    : mine
      ? `You offered your ${lowerFirst(give)} for ${partner}'s ${lowerFirst(get)}`
      : `${partner} sent an offer on your ${lowerFirst(give)}`;
  // "Bracket 2 for 2 · no fee": the offered item's bracket, then the
  // listing's, then who pays the bridging fee. Both brackets come with the
  // live offer, so the line shows only while it is pending.
  const fee = live?.bridgeFeeLeaves
    ? (live.bridgeFeePayer === "proposer") === mine
      ? `you pay ${live.bridgeFeeLeaves} points`
      : `${partner} pays ${live.bridgeFeeLeaves} points`
    : "no fee";
  const bracketLine =
    live && live.offeredBracket != null && live.targetBracket != null ? `Bracket ${live.offeredBracket} for ${live.targetBracket} · ${fee}` : null;
  const kicker = isCounter
    ? pendingDecision && !flow.unavailable ? "NEW COUNTER-OFFER" : mine ? "YOUR COUNTER" : "COUNTER-OFFER"
    : pendingDecision && !flow.unavailable ? "NEW OFFER" : mine ? "YOUR OFFER" : "OFFER";
  return (
    <View style={s.card}>
      <View style={s.tape} />
      {countered ? <Stamp label="COUNTERED" color={rd.red} rotate={8} style={s.stamp} /> : null}
      <Tappable
        onPress={toTrade ? () => onOpenTrade(toTrade) : onOpen}
        accessibilityRole="button"
        accessibilityLabel={`${sentence}. ${chip.label}. Open`}
        pressedStyle={{ opacity: 0.85 }}
        style={{ alignItems: "center" }}
      >
        <Text style={s.kicker}>{kicker}</Text>
        <View style={s.pair}>
          <Polaroid image={sides.get.image} label={get} tilt="-5deg" />
          <View style={s.swap}>
            <SwapIcon size={14} stroke={2.6} color={rd.white} />
          </View>
          <Polaroid image={sides.give.image} label={`Your ${lowerFirst(give)}`} tilt="4deg" />
        </View>
        <Text style={s.title} numberOfLines={3}>{sentence}</Text>
        {bracketLine ? <Text style={s.bracket}>{bracketLine}</Text> : null}
        <Text style={[s.state, { color: tone }]} numberOfLines={1}>
          {flow.unavailable ? "Item no longer available" : chip.label}
        </Text>
      </Tappable>

      {message ? <Text style={s.note} numberOfLines={3}>{`“${message}”`}</Text> : null}

      {pendingDecision && !flow.unavailable ? (
        <View style={s.actions}>
          {flow.receiverPays ? <Text style={s.fee}>{copy.waiting.youWouldPay(flow.fee)}</Text> : null}
          <FailurePopup message={flow.failure} title="Could not finish that" />
          <Ticket label="See offer" onPress={onOpen} height={46} cutFrom={rd.white} accessibilityLabel={`See ${partner}'s offer`} />
        </View>
      ) : settled && toTrade ? (
        <View style={s.actions}>
          <Ticket label={copy.chatOffer.openTrade} tone="white" onPress={() => onOpenTrade(toTrade)} height={42} cutFrom={rd.white} />
        </View>
      ) : null}

      {flow.sheet}
    </View>
  );
}

function Polaroid({ image, label, tilt }: { image: string | null; label: string; tilt: string }) {
  return (
    <View style={[s.pol, { transform: [{ rotate: tilt }] }]}>
      <View style={s.polPhoto}>
        {image ? <Image source={{ uri: sizedImage(image, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
      </View>
      <Text style={s.polLabel} numberOfLines={1}>{label}</Text>
    </View>
  );
}

const lowerFirst = (t: string) => (t ? t.charAt(0).toLowerCase() + t.slice(1) : t);

function sentenceCase(raw: string): string {
  const lower = raw.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

const s = StyleSheet.create({
  card: {
    width: 262,
    maxWidth: "100%",
    marginTop: 10,
    borderRadius: 3,
    backgroundColor: NOTE,
    paddingTop: 16,
    paddingBottom: 12,
    paddingHorizontal: 12,
    shadowColor: "#503c14",
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  tape: { position: "absolute", top: -8, left: "50%", marginLeft: -24, width: 48, height: 16, backgroundColor: "rgba(240,190,40,0.85)", transform: [{ rotate: "-3deg" }], zIndex: 2 },
  stamp: { position: "absolute", right: 8, top: 10, zIndex: 3 },
  kicker: { fontFamily: rf.bold, fontSize: 11, letterSpacing: 1.6, color: "#c8361d" },
  pair: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10, marginBottom: 10 },
  pol: { width: 80, backgroundColor: rd.white, padding: 5, paddingBottom: 6, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  polPhoto: { width: 70, height: 62, overflow: "hidden", backgroundColor: rd.field },
  polLabel: { fontFamily: rf.bold, fontSize: 11, color: rd.ink, textAlign: "center", marginTop: 4 },
  swap: { width: 28, height: 28, borderRadius: 14, backgroundColor: rd.green, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: rf.bold, fontSize: 14, lineHeight: 19, color: rd.ink, textAlign: "center" },
  bracket: { fontFamily: rf.bold, fontSize: 12.5, color: rd.green, marginTop: 3, textAlign: "center" },
  state: { fontFamily: rf.semi, fontSize: 12.5, marginTop: 3, textAlign: "center" },
  note: { paddingTop: 8, fontFamily: rf.regular, fontSize: 13, color: rd.ink2, textAlign: "center" },
  actions: { gap: 6, marginTop: 12 },
  fee: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted, textAlign: "center" },
});
