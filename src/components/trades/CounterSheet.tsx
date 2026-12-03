import { useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError } from "../../api/client";
import { currentConsent } from "../../api/offer";
import { usePublicProfile } from "../../api/profile";
import { useCounterOffer } from "../../api/trades";
import type { LiveOffer } from "../../api/types";
import { Ionicons } from "@expo/vector-icons";
import { BRACKET_COUNT, bracketLabel, bracketOf, bracketsWord } from "../../lib/brackets";
import { offerTerms } from "../../lib/trade-rules";
import { sizedImage } from "../../media/image-url";
import { rd, rf } from "../../theme/redesign";
import { showDialog } from "../dialog";
import { DASH, NOTE, PAPER } from "../paper-kit";
import { Tappable } from "../Tappable";
import { firstName } from "./listing-ui";

/**
 * Counter-offer (1 Dec 2026): "I'd rather have your storage bins." Lists the
 * other person's live listings (not the one they already offered); picking
 * one sends the counter. The server makes it a normal offer the other way and
 * declines the original, so the usual fee and consent rules apply: when the
 * counter carries a fee you pay, it asks first and sends again with consent.
 */
export function CounterSheet({ offer, open, onClose, onSent }: { offer: LiveOffer; open: boolean; onClose: () => void; onSent: () => void }) {
  const insets = useSafeAreaInsets();
  const partner = firstName(offer.counterparty.name);
  const profile = usePublicProfile(open ? offer.counterparty.id : undefined);
  const counter = useCounterOffer();
  const [sending, setSending] = useState<string | null>(null);
  const alreadyOffered = offer.offeredItems[0]?.id;
  const items = (profile.data?.items ?? []).filter((i) => i.status === "AVAILABLE" && i.id !== alreadyOffered);

  // The bracket rule (1 Dec 2026): a swap crosses at most one bracket, so
  // only their items within one of your listing's bracket can be asked for.
  // The rest stay listed, greyed and locked, with the reason. Your item is
  // the one you give, so offerTerms(yours, theirs) says who pays any fee.
  const mine = offer.post.valueLeaves != null ? bracketOf(offer.post.valueLeaves) : null;
  const yourShort = shortTitle(offer.post.title);
  const rows = items.map((it) => {
    const theirs = it.valueLeaves != null ? bracketOf(it.valueLeaves) : null;
    if (mine === null) return { it, ok: true, line: theirs !== null ? bracketLabel(theirs) : "Value being checked", tone: "muted" as const, gap: 0 };
    if (theirs === null) return { it, ok: false, line: "Value being checked", tone: "muted" as const, gap: 99 };
    const terms = offerTerms(mine, theirs);
    const gap = Math.abs(theirs - mine);
    if (!terms.allowed) {
      return { it, ok: false, line: `${bracketLabel(theirs)} · ${bracketsWord(gap)} ${theirs > mine ? "above" : "below"} your ${yourShort}`, tone: "muted" as const, gap };
    }
    if (terms.fee === 0) return { it, ok: true, line: `${bracketLabel(theirs)} · same bracket, no fee`, tone: "green" as const, gap };
    const who = terms.payer === "proposer" ? "You pay" : `${partner} pays`;
    return { it, ok: true, line: `${bracketLabel(theirs)} · ${who} a ${terms.fee}-point fee`, tone: "muted" as const, gap };
  });
  const inRange = rows.filter((r) => r.ok).sort((a, b) => a.gap - b.gap);
  const outOfRange = rows.filter((r) => !r.ok).sort((a, b) => a.gap - b.gap);

  const send = (itemId: string, title: string, consent = false) => {
    setSending(itemId);
    counter.mutate(
      { offerId: offer.id, itemId, consent: consent ? currentConsent() : null },
      {
        onSuccess: () => {
          setSending(null);
          onSent();
          showDialog("Counter sent", `${partner} can now accept your ${offer.post.title} for their ${title}, or decline it. Their first offer was declined.`, [{ text: "Got it" }], { pose: "celebrate" });
        },
        onError: (e) => {
          setSending(null);
          if (e instanceof ApiError && e.code === "CONSENT_REQUIRED" && !consent) {
            showDialog(
              "This counter has a fee",
              `Their ${title} is in a higher bracket than your ${offer.post.title}, so you pay the bridging fee if the trade happens. It comes back if it doesn't.`,
              [
                { text: "Not now", style: "cancel" },
                { text: "Agree and send", onPress: () => send(itemId, title, true) },
              ],
            );
            return;
          }
          showDialog("Could not send that counter", e instanceof ApiError ? e.message : "Check your connection and try again.", [{ text: "Got it" }], { pose: "worry" });
        },
      },
    );
  };

  const confirm = (itemId: string, title: string) =>
    showDialog(`Ask for their ${title}?`, `This declines ${partner}'s offer and sends them a counter: your ${offer.post.title} for their ${title}.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Send counter", onPress: () => send(itemId, title) },
    ]);

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.scrim} onPress={onClose} accessibilityLabel="Close" />
      <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <View style={s.grab} />
        <Text style={s.title}>{`Counter ${partner}'s offer`}</Text>
        <Text style={s.sub}>{`Pick what you'd rather have from ${partner} for your ${offer.post.title}.`}</Text>
        {profile.isPending ? (
          <View style={s.center}><ActivityIndicator color={rd.green} /></View>
        ) : items.length === 0 ? (
          <Text style={[s.sub, { paddingVertical: 24, textAlign: "center" }]}>{`${partner} has nothing else listed right now.`}</Text>
        ) : (
          <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ paddingTop: 6, paddingBottom: 4 }}>
            {mine !== null ? (
              <View style={s.range}>
                <View style={s.rangeTape} />
                <View style={s.rangePhoto}>
                  {offer.post.image ? <Image source={{ uri: sizedImage(offer.post.image, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.rangeTitle}>{`Your ${yourShort} is ${bracketLabel(mine)}`}</Text>
                  <Text style={s.rowSub}>{`You can ask for ${bracketLabel(Math.max(1, mine - 1))} to ${Math.min(BRACKET_COUNT, mine + 1)}`}</Text>
                  <View style={s.bar} importantForAccessibility="no-hide-descendants">
                    {Array.from({ length: BRACKET_COUNT }, (_, i) => i + 1).map((b) => (
                      <View key={b} style={[s.barSeg, b === mine ? s.barMine : Math.abs(b - mine) === 1 ? s.barOk : null]} />
                    ))}
                  </View>
                </View>
              </View>
            ) : null}
            {inRange.length === 0 ? (
              <Text style={[s.sub, { paddingVertical: 16, textAlign: "center" }]}>{`Nothing of ${partner}'s is within range of your ${yourShort} right now.`}</Text>
            ) : (
              <>
                {mine !== null ? <Text style={s.section}>{`WITHIN RANGE · ${inRange.length}`}</Text> : null}
                {inRange.map(({ it, line, tone }) => (
                  <View key={it.id} style={s.row}>
                    <View style={s.photo}>
                      {it.images[0] ? <Image source={{ uri: sizedImage(it.images[0], "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={s.rowTitle} numberOfLines={2}>{it.title}</Text>
                      <Text style={[s.rowSub, tone === "green" && s.rowSubGreen]} numberOfLines={2}>{line}</Text>
                    </View>
                    {sending === it.id ? (
                      <ActivityIndicator color={rd.green} />
                    ) : (
                      <Tappable
                        onPress={() => confirm(it.id, it.title)}
                        disabled={sending !== null}
                        accessibilityRole="button"
                        accessibilityLabel={`Ask for ${it.title}`}
                        style={s.askBtn}
                        pressedStyle={{ opacity: 0.85 }}
                      >
                        <Text style={s.askText}>Ask</Text>
                      </Tappable>
                    )}
                  </View>
                ))}
              </>
            )}
            {outOfRange.length > 0 ? (
              <>
                <Text style={s.section}>{`OUT OF RANGE · ${outOfRange.length}`}</Text>
                {outOfRange.map(({ it, line }) => (
                  <View key={it.id} style={s.row} accessibilityLabel={`${it.title}, locked: ${line}`}>
                    <View style={[s.photo, s.photoOff]}>
                      {it.images[0] ? <Image source={{ uri: sizedImage(it.images[0], "thumb") }} contentFit="cover" style={[StyleSheet.absoluteFill, { opacity: 0.45 }]} /> : null}
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[s.rowTitle, s.off]} numberOfLines={2}>{it.title}</Text>
                      <Text style={[s.rowSub, s.off]} numberOfLines={2}>{line}</Text>
                    </View>
                    <View style={s.lock}>
                      <Ionicons name="lock-closed-outline" size={12} color={OFF} />
                      <Text style={s.lockText}>Locked</Text>
                    </View>
                  </View>
                ))}
              </>
            ) : null}
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

/** Greyed text and icons on a locked row. */
const OFF = "#9a9e95";

const s = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: rd.sheetScrim },
  sheet: { backgroundColor: PAPER, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 16, paddingTop: 8 },
  grab: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: rd.line, marginBottom: 12 },
  title: { fontFamily: rf.display, fontSize: 21, color: rd.ink },
  sub: { fontFamily: rf.regular, fontSize: 13.5, color: rd.muted, marginTop: 4 },
  center: { paddingVertical: 32, alignItems: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 10, marginTop: 8, borderRadius: 10, backgroundColor: rd.white, shadowColor: "#503c14", shadowOpacity: 0.08, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  photo: { width: 52, height: 52, borderWidth: 3, borderColor: rd.white, overflow: "hidden", backgroundColor: rd.field, transform: [{ rotate: "-3deg" }], shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  rowTitle: { fontFamily: rf.semi, fontSize: 15, color: rd.ink },
  rowSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  rowSubGreen: { color: rd.green, fontFamily: rf.semi },
  range: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12, marginBottom: 2, padding: 12, borderRadius: 3, backgroundColor: NOTE, transform: [{ rotate: "-0.8deg" }], shadowColor: "#503c14", shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  rangeTape: { position: "absolute", top: -8, left: "50%", marginLeft: -24, width: 48, height: 15, backgroundColor: "rgba(240,190,40,0.85)", transform: [{ rotate: "-3deg" }] },
  rangePhoto: { width: 36, height: 36, borderRadius: 8, overflow: "hidden", backgroundColor: rd.field },
  rangeTitle: { fontFamily: rf.bold, fontSize: 13.5, color: rd.ink },
  bar: { flexDirection: "row", gap: 3, marginTop: 6 },
  barSeg: { flex: 1, height: 6, borderRadius: 3, backgroundColor: "#e3e7df" },
  barOk: { backgroundColor: "#9cc7a5" },
  barMine: { backgroundColor: rd.green },
  section: { fontFamily: rf.bold, fontSize: 11.5, letterSpacing: 0.7, color: rd.muted, marginTop: 14, marginBottom: 2, marginHorizontal: 4 },
  askBtn: { backgroundColor: rd.yellow, borderRadius: 8, borderWidth: 1.5, borderStyle: "dashed", borderColor: "rgba(122,90,0,0.45)", paddingVertical: 6, paddingHorizontal: 14 },
  askText: { fontFamily: rf.bold, fontSize: 13.5, color: rd.ink },
  photoOff: { backgroundColor: rd.lineSoft },
  off: { color: OFF },
  lock: { flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1.5, borderStyle: "dashed", borderColor: DASH, borderRadius: 999, paddingVertical: 5, paddingHorizontal: 9 },
  lockText: { fontFamily: rf.semi, fontSize: 12, color: OFF },
});

/** "Black oversized pullover hoodie, size L" -> "black oversized pullover hoodie". */
function shortTitle(t: string): string {
  const head = t.split(/[,(]/)[0]!.trim();
  // "ASUS VivoBook" and "iPhone" keep their capitals.
  return /^[A-Z][a-z]/.test(head) ? head.charAt(0).toLowerCase() + head.slice(1) : head;
}
