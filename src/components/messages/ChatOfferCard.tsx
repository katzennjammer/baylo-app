import { Image } from "expo-image";
import { Text, View, StyleSheet } from "react-native";

import { sizedImage } from "../../media/image-url";

import type { ActiveTrade, LiveOffer } from "../../api/types";
import { Tappable } from "../Tappable";
import { ChevronRightIcon } from "../icons";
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
          : { label: sentenceCase(effective), tone: "grey" };

  const pendingDecision = canDecide && !flow.decided;
  const settled = !!tradeChip || effective !== "PENDING";

  const short = (t: string) => t.split(/[,(]/)[0]!.trim();
  const tone = flow.unavailable ? rd.muted : chip.tone === "green" ? rd.green : chip.tone === "amber" ? "#b8860b" : rd.muted;

  /*
   * Redesign (Nov 2026): a deal card, like the trade room's strip. Both
   * photos, "X for Y", where it stands, the note; and when it is yours to
   * answer, one green "Review offer" that opens the compare screen, where
   * Accept and Decline live with the full facts.
   */
  return (
    <View style={s.card}>
      <Tappable
        onPress={toTrade ? () => onOpenTrade(toTrade) : onOpen}
        accessibilityRole="button"
        accessibilityLabel={`${mine ? copy.chatOffer.fromYou : copy.chatOffer.from(partner)}. ${chip.label}. Open`}
        pressedStyle={{ opacity: 0.85 }}
        style={s.head}
      >
        <View style={s.thumb}>
          {sides.give.image ? <Image source={{ uri: sizedImage(sides.give.image, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
        </View>
        <View style={s.thumb}>
          {sides.get.image ? <Image source={{ uri: sizedImage(sides.get.image, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.title} numberOfLines={2}>{`${short(sides.give.title)} for ${short(sides.get.title)}`}</Text>
          <Text style={[s.state, { color: tone }]} numberOfLines={1}>
            {flow.unavailable ? "Item no longer available" : chip.label}
          </Text>
        </View>
      </Tappable>

      {message ? <Text style={s.note} numberOfLines={3}>{`“${message}”`}</Text> : null}

      {pendingDecision && !flow.unavailable ? (
        <View style={s.actions}>
          {flow.receiverPays ? <Text style={s.fee}>{copy.waiting.youWouldPay(flow.fee)}</Text> : null}
          <FailurePopup message={flow.failure} title="Could not finish that" />
          <Tappable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Review ${partner}'s offer`} style={s.btn} pressedStyle={{ opacity: 0.85 }}>
            <Text style={s.btnText}>Review offer</Text>
          </Tappable>
        </View>
      ) : settled && toTrade ? (
        <Tappable onPress={() => onOpenTrade(toTrade)} accessibilityRole="button" accessibilityLabel={copy.chatOffer.openTrade} style={s.openRow} pressedStyle={{ backgroundColor: rd.lineSoft }}>
          <Text style={s.openText}>{copy.chatOffer.openTrade}</Text>
          <ChevronRightIcon size={16} stroke={1.8} color={rd.green} />
        </Tappable>
      ) : null}

      {flow.sheet}
    </View>
  );
}

function sentenceCase(raw: string): string {
  const lower = raw.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

const s = StyleSheet.create({
  card: { width: 262, maxWidth: "100%", borderRadius: 16, borderWidth: 1, borderColor: rd.line, backgroundColor: rd.white, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 10, paddingHorizontal: 12, backgroundColor: "#f7f9f5" },
  thumb: { width: 40, height: 40, borderRadius: 8, overflow: "hidden", backgroundColor: rd.field },
  title: { fontFamily: rf.bold, fontSize: 13.5, color: rd.ink },
  state: { fontFamily: rf.semi, fontSize: 12, marginTop: 1 },
  note: { paddingHorizontal: 12, paddingTop: 8, fontFamily: rf.regular, fontSize: 13, color: rd.ink2 },
  actions: { gap: 6, padding: 12, borderTopWidth: 1, borderTopColor: rd.line },
  fee: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  btn: { backgroundColor: rd.green, borderRadius: 10, paddingVertical: 9, alignItems: "center" },
  btnText: { fontFamily: rf.bold, fontSize: 13.5, color: rd.white },
  openRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 12, borderTopWidth: 1, borderTopColor: rd.line },
  openText: { flex: 1, fontFamily: rf.bold, fontSize: 13.5, color: rd.green },
});
