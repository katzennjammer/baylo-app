import { Image } from "expo-image";
import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";

import { RETENTION_LINE } from "../../post/draft";
import { draftProgress, isVisible, type PostState } from "../../post/state";
import { draftSheetShadow, postColor, postLines } from "../../theme/post-tokens";
import { MASCOT } from "../../media/mascots";
import { rd, rf } from "../../theme/redesign";
import { TrashIcon } from "../icons";
import { PAPER, PaperDots, Ticket } from "../paper-kit";

/**
 * The sheet that appears when someone leaves mid-flow.
 *
 * ── THE DECISION IS "YES, THERE IS A DRAFT" ─────────────────────────────────
 *
 * The alternative — losing the work — is not defensible in a flow whose first
 * step is uploading photographs over a phone connection. So the question this
 * sheet asks is not "shall we save it" but "you are leaving; the work is safe;
 * what did you mean to do". `Keep draft and leave` is the primary and it is the
 * unsurprising answer.
 *
 * ── DISCARD ASKS TWICE, AND THE SECOND ASK REPLACES THE FIRST ───────────────
 *
 * Not a second modal on top of a modal. The three buttons are replaced in place
 * by "Yes, discard it" and "No, keep it", so there is exactly one thing on
 * screen to decide about. The confirming button is the only warm-filled control
 * in the whole flow and the only white label — both because it is the one
 * action here that destroys something.
 *
 * The retention line is not fine print. "Drafts are kept for 30 days. You can
 * have one draft at a time." is the answer to the two questions somebody
 * leaving actually has, and it is the reason discard is a rare choice rather
 * than a nervous one.
 */

export function DraftSheet({
  open,
  state,
  onKeepAndLeave,
  onCarryOn,
  onDiscard,
  onClose,
}: {
  open: boolean;
  state: PostState;
  onKeepAndLeave: () => void;
  onCarryOn: () => void;
  onDiscard: () => void;
  onClose: () => void;
}) {
  const [confirming, setConfirming] = useState(false);

  // `isVisible`, not `isPostable`: the draft sheet shows what the draft HAS,
  // and a photo whose duplicate check is still in flight is in the draft. It
  // would be shown, vanish for the second the check takes, and come back.
  const photos = state.photos.filter(isVisible);
  const thumb = state.photos[0]?.localUri ?? null;
  const meta = `${draftProgress(state)} of 7 steps · ${photos.length} photo${
    photos.length === 1 ? "" : "s"
  }`;

  const close = () => {
    setConfirming(false);
    onClose();
  };

  // Board 3 (3 Dec 2026): paper, Chiggy, the draft on a taped card, and
  // ticket buttons -- yellow to keep, white to carry on, red to discard.
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={close}>
      <Pressable
        onPress={close}
        accessibilityRole="button"
        accessibilityLabel="Close"
        style={{ flex: 1, backgroundColor: postColor.scrim, justifyContent: "flex-end" }}
      >
        <Pressable onPress={() => {}} style={d.sheet}>
          <PaperDots />
          <View style={d.grab} />
          <Image
            source={confirming ? MASCOT.worry : MASCOT.box}
            contentFit="contain"
            style={d.duck}
            accessible={false}
          />
          <Text style={d.heading} accessibilityRole="header">
            {confirming ? "Discard this draft?" : "Your draft is saved"}
          </Text>
          <Text style={d.body}>
            {confirming
              ? "Your photos and answers will be deleted."
              : "We kept your photos and everything you filled in. Pick it up from the Post tab whenever you are ready."}
          </Text>

          <View style={d.card}>
            <View style={d.tape} />
            <View style={d.thumb}>
              {thumb ? <Image source={{ uri: thumb }} style={{ width: "100%", height: "100%" }} contentFit="cover" /> : null}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={d.cardTitle} numberOfLines={postLines.draftRowTitle}>
                {state.title.trim() || "Untitled item"}
              </Text>
              <Text style={d.cardMeta}>{meta}</Text>
            </View>
          </View>

          {confirming ? (
            <View style={d.actions}>
              <Ticket label="Yes, discard it" tone="red" icon={<TrashIcon size={15} stroke={2.6} color="#ffffff" />} onPress={onDiscard} height={52} cutFrom={PAPER} />
              <Ticket label="No, keep it" tone="white" onPress={() => setConfirming(false)} height={48} cutFrom={PAPER} />
            </View>
          ) : (
            <View style={d.actions}>
              <Ticket label="Keep draft and leave" onPress={onKeepAndLeave} height={52} cutFrom={PAPER} />
              <Ticket label="Carry on posting" tone="white" onPress={onCarryOn} height={48} cutFrom={PAPER} />
              <Pressable onPress={() => setConfirming(true)} accessibilityRole="button" style={{ alignSelf: "center", padding: 8 }}>
                <Text style={d.discard}>Discard this draft</Text>
              </Pressable>
            </View>
          )}

          <Text style={d.retention}>{RETENTION_LINE}</Text>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const d = StyleSheet.create({
  sheet: { backgroundColor: PAPER, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 22, overflow: "hidden", ...draftSheetShadow },
  grab: { width: 40, height: 4, borderRadius: 2, backgroundColor: "#e0d3b8", alignSelf: "center", marginBottom: 6 },
  duck: { width: 92, height: 100, alignSelf: "center" },
  heading: { fontFamily: rf.display, fontSize: 22, color: rd.ink, textAlign: "center", marginTop: 4 },
  body: { fontFamily: rf.regular, fontSize: 14, lineHeight: 20, color: rd.ink2, textAlign: "center", marginTop: 6, paddingHorizontal: 6 },
  card: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: rd.white, padding: 10, marginTop: 18, transform: [{ rotate: "-0.8deg" }], shadowColor: "#503c14", shadowOpacity: 0.1, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  tape: { position: "absolute", top: -9, alignSelf: "center", left: "45%", width: 50, height: 16, backgroundColor: "rgba(246,211,90,0.85)", transform: [{ rotate: "-3deg" }] },
  thumb: { width: 54, height: 54, overflow: "hidden", backgroundColor: rd.field },
  cardTitle: { fontFamily: rf.display, fontSize: 16, color: rd.ink },
  cardMeta: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted, marginTop: 3 },
  actions: { marginTop: 18, gap: 10 },
  discard: { fontFamily: rf.bold, fontSize: 15, color: rd.red },
  retention: { fontFamily: rf.regular, fontSize: 12, lineHeight: 17, color: rd.muted, textAlign: "center", marginTop: 12 },
});
