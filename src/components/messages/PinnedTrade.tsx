import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import type { ActiveTrade, LiveOffer } from "../../api/types";
import { sizedImage } from "../../media/image-url";
import { rd, rf } from "../../theme/redesign";
import { bracketOf } from "../../lib/brackets";
import { CheckIcon } from "../icons";
import { fromChat, offerHref, tradeHref, tradeProgress } from "../trades/present";
import { Tappable } from "../Tappable";

/**
 * PINNED under the chat header: the live trade with this person, so it stays
 * in reach however long the chat gets (4 Nov 2026). The newest open thing
 * wins -- a trade in progress before a pending offer. Nothing open, nothing
 * drawn.
 */
export function PinnedTrade({
  partnerId,
  partnerName,
  trades,
  offers,
}: {
  partnerId: string;
  partnerName: string;
  trades: ActiveTrade[];
  offers: LiveOffer[];
}) {
  const router = useRouter();
  const first = partnerName.split(/\s+/)[0] || partnerName;
  const trade = trades.find((t) => t.counterparty.id === partnerId);
  const offer = trade ? undefined : offers.find((o) => o.counterparty.id === partnerId && o.status === "PENDING");
  if (!trade && !offer) return null;

  const give = trade ? (trade.direction === "sent" ? trade.offeredItem : trade.requestedItem) : offer!.direction === "sent" ? offer!.offeredItems[0] : offer!.post;
  const get = trade ? (trade.direction === "sent" ? trade.requestedItem : trade.offeredItem) : offer!.direction === "sent" ? offer!.post : offer!.offeredItems[0];
  const status = trade
    ? trade.status === "PENDING"
      ? trade.direction === "sent"
        ? `request waiting on ${first}`
        : "request waiting on you"
      : "accepted"
    : offer!.direction === "sent"
      ? `offer waiting on ${first}`
      : "offer waiting on you";
  const short = (t: string) => t.split(/[,(]/)[0]!.trim();
  const title = give && get ? `${short(give.title)} for ${short(get.title)}` : short((get ?? give)?.title ?? "");
  const href = fromChat(trade ? tradeHref(trade.id) : offerHref(offer!.id));
  const bracket = (x: object | null | undefined) => {
    const v = x && "valueLeaves" in x ? (x as { valueLeaves?: number | null }).valueLeaves : null;
    return typeof v === "number" ? bracketOf(v) : null;
  };
  const bg = bracket(give);
  const bt = bracket(get);
  const sub = [bg && bt ? `Bracket ${bg} for ${bt}` : null, bg && bt && bg === bt ? "no fee" : null, status].filter(Boolean).join(" · ");
  // The four steps: an offer is step 1; a trade starts at Accepted.
  const progress = trade ? tradeProgress(trade) : null;
  const steps = trade ? ["Accepted", "Meetup set", "At the hub", "Swapped"] : ["Offer", "Accepted", "Meetup set", "Swapped"];
  const current = progress ? progress.current : 0;
  const done = progress ? progress.done : [false, false, false, false];

  // Board 7 (3 Dec 2026): a taped card on the paper, then the steps as ticks.
  return (
    <View style={s.wrap}>
      <Tappable onPress={() => router.push(href as never)} accessibilityRole="button" accessibilityLabel={`${title}. ${sub}. Open`} style={s.card} pressedStyle={{ opacity: 0.85 }}>
        <View style={s.tape} />
        <View style={s.thumb}>
          {(get ?? give)?.image ? <Image source={{ uri: sizedImage((get ?? give)!.image!, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.title} numberOfLines={1}>{title}</Text>
          <Text style={s.sub} numberOfLines={1}>{sub}</Text>
        </View>
      </Tappable>
      <View style={s.steps}>
        {steps.map((label, i) => {
          const on = done[i];
          const now = i === current && !on;
          return (
            <View key={label} style={s.stepItem}>
              <View style={[s.tick, on ? s.tickOn : now ? s.tickNow : null]}>
                {on ? <CheckIcon size={11} stroke={3} color={rd.white} /> : null}
              </View>
              <Text style={[s.step, { color: on ? rd.ink : now ? rd.green : rd.muted }]} numberOfLines={1}>{label}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { paddingTop: 14, paddingBottom: 8, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: "#ece3cf", gap: 10 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    backgroundColor: rd.white,
    borderRadius: 3,
    shadowColor: "#503c14",
    shadowOpacity: 0.1,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  tape: { position: "absolute", top: -8, left: "50%", marginLeft: -24, width: 48, height: 15, backgroundColor: "rgba(240,190,40,0.85)", transform: [{ rotate: "-3deg" }], zIndex: 2 },
  thumb: { width: 50, height: 50, borderRadius: 4, overflow: "hidden", backgroundColor: rd.field },
  title: { fontFamily: rf.bold, fontSize: 14.5, color: rd.ink },
  sub: { fontFamily: rf.semi, fontSize: 12.5, color: rd.green, marginTop: 2 },
  steps: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 2 },
  stepItem: { flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 1 },
  tick: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderStyle: "dashed", borderColor: "#c9c1ad", alignItems: "center", justifyContent: "center" },
  tickOn: { backgroundColor: rd.green, borderColor: rd.green, borderStyle: "solid" },
  tickNow: { borderColor: rd.green },
  step: { fontFamily: rf.semi, fontSize: 11.5 },
});
