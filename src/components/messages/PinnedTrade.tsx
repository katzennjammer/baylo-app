import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import type { ActiveTrade, LiveOffer } from "../../api/types";
import { sizedImage } from "../../media/image-url";
import { rd, rf } from "../../theme/redesign";
import { bracketOf } from "../../lib/brackets";
import { SwapIcon } from "../icons";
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

  return (
    <Tappable onPress={() => router.push(href as never)} accessibilityRole="button" accessibilityLabel={`${title}. ${sub}. Open`} style={s.bar} pressedStyle={{ opacity: 0.85 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={s.thumb}>
          {give?.image ? <Image source={{ uri: sizedImage(give.image, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
        </View>
        <SwapIcon size={16} stroke={2} color={rd.muted} />
        <View style={s.thumb}>
          {get?.image ? <Image source={{ uri: sizedImage(get.image, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.title} numberOfLines={1}>{title}</Text>
          <Text style={s.sub} numberOfLines={1}>{sub}</Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {steps.map((label, i) => {
          const on = done[i];
          const now = i === current && !on;
          return (
            <View key={label} style={{ flex: 1, gap: 4 }}>
              <View style={[s.bar4, { backgroundColor: on ? rd.green : now ? "#9fc796" : "#dfe4da" }]} />
              <Text style={[s.step, { color: on ? rd.ink : now ? rd.green : rd.muted }]} numberOfLines={1}>{label}</Text>
            </View>
          );
        })}
      </View>
    </Tappable>
  );
}

const s = StyleSheet.create({
  bar: { paddingVertical: 10, paddingHorizontal: 12, backgroundColor: "#f7f9f5", borderBottomWidth: 1, borderBottomColor: rd.line, gap: 10 },
  thumb: { width: 46, height: 46, borderRadius: 8, overflow: "hidden", backgroundColor: rd.field },
  title: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  sub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  bar4: { height: 4, borderRadius: 2 },
  step: { fontFamily: rf.semi, fontSize: 11.5, textAlign: "center" },
});
