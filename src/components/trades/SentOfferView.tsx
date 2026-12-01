import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";

import type { LiveOffer } from "../../api/types";
import { bracketOf } from "../../lib/brackets";
import { sizedImage } from "../../media/image-url";
import { rd, rf } from "../../theme/redesign";
import { firstName, replyBy } from "../offer/copy";
import { Tappable } from "../Tappable";
import { offerDaysLeft } from "./present";

/**
 * Your sent offer, design O2 (john, 30 Nov 2026).
 *
 * One picture of the swap with a sentence under it, then a timeline that only
 * shows what has happened and what is happening now. It does not assume the
 * other person will accept: while they decide, two boxes say what happens
 * either way. Withdraw is a red outlined button. No message box here; the chat
 * is in the ··· menu.
 *
 *   PENDING                 sent → [name] is deciding, both outcomes, Withdraw
 *   REJECTED / EXPIRED / …  sent → [name] said no (or time ran out), your item
 *                           is free again, Find something similar
 */
export function SentOfferView({
  offer,
  onWithdraw,
  onFindSimilar,
}: {
  offer: LiveOffer;
  onWithdraw: () => void;
  onFindSimilar: () => void;
}) {
  const name = firstName(offer.counterparty.name);
  const give = offer.offeredItems[0] ?? null;
  const giveTitle = give ? lowerFirst(short(give.title)) : offer.offeredLeaves ? `${offer.offeredLeaves} points` : "offer";
  const getTitle = short(offer.post.title);
  const pending = offer.status === "PENDING";
  const expired = offer.status === "EXPIRED";
  const accepted = offer.status === "ACCEPTED";
  const days = offerDaysLeft(offer.createdAt);
  const gb = offer.offeredBracket ?? (give?.valueLeaves != null ? bracketOf(give.valueLeaves) : null);
  const tb = offer.targetBracket;
  const fee =
    offer.bridgeFeeLeaves && offer.bridgeFeeLeaves > 0
      ? offer.bridgeFeePayer === "proposer"
        ? `you pay a ${offer.bridgeFeeLeaves}-point fee`
        : `${name} pays the fee`
      : "no fee";
  const sub =
    pending || accepted
      ? [gb != null && tb != null ? `Bracket ${gb} for ${tb}` : null, fee].filter(Boolean).join(" · ")
      : "Not accepted";

  return (
    <View>
      <View style={s.hero} accessible accessibilityLabel={`Your ${giveTitle} for ${name}'s ${getTitle}. ${sub}`}>
        <View style={s.pics}>
          <Pic uri={give?.image ?? null} tilt="-5deg" />
          <View style={s.swap}>
            <Text style={s.swapText}>⇄</Text>
          </View>
          <Pic uri={offer.post.image} tilt="5deg" />
        </View>
        <Text style={s.title}>{`Your ${giveTitle} for ${name}'s ${getTitle}`}</Text>
        <Text style={s.sub}>{sub}</Text>
      </View>

      <View style={s.timeline}>
        <Step tone="done" title="Offer sent" sub={when(offer.createdAt)} last={false} />
        {pending ? (
          <Step tone="now" title={`${name} is deciding`} sub={`Until ${replyBy(offer.createdAt)} · ${days <= 0 ? "last day" : days === 1 ? "1 day left" : `${days} days left`}`} last />
        ) : accepted ? (
          <Step tone="done" title={`${name} accepted`} sub="Open it from Trades to plan the meetup" last />
        ) : (
          <Step tone="off" title={expired ? "Time ran out" : `${name} said no`} sub={expired ? `${name} didn't answer in time` : "This offer wasn't picked"} last />
        )}
      </View>

      {pending ? (
        <>
          <View style={[s.box, s.boxYes]}>
            <Text style={[s.boxTitle, { color: rd.green }]}>{`If ${name} accepts`}</Text>
            <Text style={s.boxBody}>You pick a Safe Hub together, meet, and swap codes to earn points.</Text>
          </View>
          <View style={[s.box, s.boxNo]}>
            <Text style={s.boxTitle}>{`If ${name} says no or time runs out`}</Text>
            <Text style={s.boxBody}>{`Your ${giveTitle} is free again for other offers. Nothing is lost.`}</Text>
          </View>
          <Tappable onPress={onWithdraw} accessibilityRole="button" accessibilityLabel={`Withdraw your offer to ${name}`} style={s.withdraw} pressedStyle={{ opacity: 0.8 }}>
            <Text style={s.withdrawText}>Withdraw offer</Text>
          </Tappable>
        </>
      ) : accepted ? null : (
        <>
          <View style={[s.box, s.free]}>
            <Text style={[s.boxTitle, { color: rd.green }]}>{`Your ${giveTitle} is free again`}</Text>
            <Text style={s.boxBody}>It's back on the Market and you can offer it for something else.</Text>
          </View>
          <Tappable onPress={onFindSimilar} accessibilityRole="button" style={s.primary} pressedStyle={{ opacity: 0.85 }}>
            <Text style={s.primaryText}>Find something similar</Text>
          </Tappable>
        </>
      )}
    </View>
  );
}

function Pic({ uri, tilt }: { uri: string | null; tilt: string }) {
  return (
    <View style={[s.pic, { transform: [{ rotate: tilt }] }]}>
      {uri ? <Image source={{ uri: sizedImage(uri, "card") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
    </View>
  );
}

function Step({ tone, title, sub, last }: { tone: "done" | "now" | "off"; title: string; sub: string; last: boolean }) {
  return (
    <View style={s.step}>
      <View style={s.rail}>
        <View
          style={[
            s.dot,
            tone === "done" && { backgroundColor: rd.green },
            tone === "now" && { backgroundColor: rd.yellow, borderWidth: 4, borderColor: "#fff1c2", width: 22, height: 22, borderRadius: 11, marginLeft: -4 },
            tone === "off" && { backgroundColor: "#8a8f85" },
          ]}
        >
          {tone === "off" ? <Text style={s.x}>✕</Text> : null}
        </View>
        {last ? null : <View style={s.line} />}
      </View>
      <View style={{ flex: 1, paddingBottom: last ? 0 : 16 }}>
        <Text style={[s.stepTitle, tone === "off" && { color: rd.ink2 }]}>{title}</Text>
        <Text style={s.stepSub}>{sub}</Text>
      </View>
    </View>
  );
}

/** "Yesterday, 2:15 AM", "Today, 9:40 PM", "Nov 26, 3:00 PM". */
function when(iso: string): string {
  const d = new Date(iso);
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86_400_000);
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (days === 0) return `Today, ${time}`;
  if (days === 1) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${time}`;
}

const short = (t: string) => t.split(/[,(]/)[0]!.trim() || t;
const lowerFirst = (t: string) => (t ? t.charAt(0).toLowerCase() + t.slice(1) : t);

const s = StyleSheet.create({
  hero: { alignItems: "center", paddingTop: 8 },
  pics: { flexDirection: "row", alignItems: "center", justifyContent: "center" },
  pic: { width: 116, height: 116, borderRadius: 18, overflow: "hidden", backgroundColor: rd.field },
  swap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    marginHorizontal: -14,
    zIndex: 1,
    backgroundColor: rd.yellow,
    borderWidth: 3,
    borderColor: rd.white,
    alignItems: "center",
    justifyContent: "center",
  },
  swapText: { fontFamily: rf.bold, fontSize: 16, color: rd.ink },
  title: { fontFamily: rf.display, fontSize: 21, lineHeight: 25, color: rd.ink, textAlign: "center", marginTop: 14, paddingHorizontal: 8 },
  sub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted, marginTop: 3, textAlign: "center" },
  timeline: { marginTop: 20, marginBottom: 14, paddingLeft: 4 },
  step: { flexDirection: "row", gap: 12 },
  rail: { width: 14, alignItems: "center" },
  dot: { width: 14, height: 14, borderRadius: 7, backgroundColor: rd.field, marginTop: 2, alignItems: "center", justifyContent: "center" },
  x: { fontSize: 8, lineHeight: 10, color: rd.white, fontFamily: rf.bold },
  line: { flex: 1, width: 2, backgroundColor: "#e6e9e2", marginTop: 2 },
  stepTitle: { fontFamily: rf.bold, fontSize: 14.5, color: rd.ink },
  stepSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted, marginTop: 1 },
  box: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 8 },
  boxYes: { backgroundColor: "#f2f8f3", borderColor: "#cfe3c8" },
  boxNo: { backgroundColor: "#f7f8f3", borderColor: "#e1e5dc" },
  free: { backgroundColor: "#e7f3e9", borderColor: "#e7f3e9" },
  boxTitle: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  boxBody: { fontFamily: rf.regular, fontSize: 12.5, lineHeight: 17, color: rd.ink2, marginTop: 2 },
  withdraw: { marginTop: 8, borderRadius: 12, borderWidth: 1.5, borderColor: "#e8b8ae", backgroundColor: rd.white, paddingVertical: 13, alignItems: "center" },
  withdrawText: { fontFamily: rf.bold, fontSize: 15, color: rd.red },
  primary: { marginTop: 8, borderRadius: 12, backgroundColor: rd.green, paddingVertical: 13, alignItems: "center" },
  primaryText: { fontFamily: rf.bold, fontSize: 15, color: rd.white },
});
