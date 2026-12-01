import { useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError } from "../../api/client";
import { currentConsent } from "../../api/offer";
import { usePublicProfile } from "../../api/profile";
import { useCounterOffer } from "../../api/trades";
import type { LiveOffer } from "../../api/types";
import { bracketLabel, bracketOf } from "../../lib/brackets";
import { sizedImage } from "../../media/image-url";
import { rd, rf } from "../../theme/redesign";
import { showDialog } from "../dialog";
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
          <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 2, paddingTop: 6 }}>
            {items.map((it) => (
              <Tappable
                key={it.id}
                onPress={() => confirm(it.id, it.title)}
                disabled={sending !== null}
                accessibilityRole="button"
                accessibilityLabel={`Ask for ${it.title}`}
                style={s.row}
                pressedStyle={{ backgroundColor: rd.lineSoft }}
              >
                <View style={s.photo}>
                  {it.images[0] ? <Image source={{ uri: sizedImage(it.images[0], "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.rowTitle} numberOfLines={2}>{it.title}</Text>
                  <Text style={s.rowSub} numberOfLines={1}>{it.valueLeaves != null ? bracketLabel(bracketOf(it.valueLeaves)) : "Value being checked"}</Text>
                </View>
                {sending === it.id ? <ActivityIndicator color={rd.green} /> : <Text style={s.ask}>Ask</Text>}
              </Tappable>
            ))}
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: rd.sheetScrim },
  sheet: { backgroundColor: rd.white, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 16, paddingTop: 8 },
  grab: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: rd.line, marginBottom: 12 },
  title: { fontFamily: rf.bold, fontSize: 18, color: rd.ink },
  sub: { fontFamily: rf.regular, fontSize: 13.5, color: rd.muted, marginTop: 4 },
  center: { paddingVertical: 32, alignItems: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 4, borderRadius: 10 },
  photo: { width: 52, height: 52, borderRadius: 10, overflow: "hidden", backgroundColor: rd.field },
  rowTitle: { fontFamily: rf.semi, fontSize: 15, color: rd.ink },
  rowSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  ask: { fontFamily: rf.bold, fontSize: 14, color: rd.green },
});
