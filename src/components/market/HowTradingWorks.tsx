import { Image } from "expo-image";
import { Animated, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MASCOT } from "../../media/mascots";
import { sizedImage } from "../../media/image-url";
import { rd, rf } from "../../theme/redesign";
import { useDragToClose } from "../../lib/drag-to-close";
import { NOTE, PAPER, PaperNote, Ticket } from "../paper-kit";

const RULES: readonly { title: string; body: string }[] = [
  {
    title: "Every item has a bracket",
    body:
      "Baylo puts each listing in a bracket from 1 to 10 based on its value. You see other people's brackets, " +
      "never their exact value, and they see yours the same way.",
  },
  {
    title: "Offer within one bracket",
    body:
      "You can offer an item in the same bracket as the listing, one below, or one above. Two or more brackets " +
      "apart is not allowed.",
  },
  {
    title: "Trading up costs a bridging fee",
    body:
      "When the two items are one bracket apart, the trade includes a bridging fee in points. Whoever ends up " +
      "with the higher-bracket item pays it.",
  },
];

/** Round 3 (john, 3 Dec 2026): each rule is a taped note, in its own colour. */
const NOTES: readonly { bg: string; tape: string; rotate: string }[] = [
  { bg: NOTE, tape: "rgba(240,190,40,0.85)", rotate: "-1deg" },
  { bg: "#e3f2e1", tape: "rgba(150,205,160,0.85)", rotate: "0.8deg" },
  { bg: "#e3ecfb", tape: "rgba(160,190,235,0.85)", rotate: "-0.6deg" },
];

/**
 * Board 2b, "How trading works": the sheet over Market the first time a
 * faded tile is on screen. Same three rules and "Got it" as the app always
 * had; the example thumbnails are real tiles from the grid behind it, one
 * within reach and one faded, when the grid has both.
 */
export function HowTradingWorks({
  onGotIt,
  reachablePhoto,
  fadedPhoto,
}: {
  onGotIt: () => void;
  reachablePhoto: string | null;
  fadedPhoto: string | null;
}) {
  const insets = useSafeAreaInsets();
  const drag = useDragToClose(onGotIt);
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onGotIt} statusBarTranslucent>
      <Pressable style={s.scrim} onPress={onGotIt} accessibilityLabel="Close" />
      <Animated.View style={[s.sheet, { paddingBottom: 18 + insets.bottom }, drag.style]} accessibilityViewIsModal>
        <View style={s.grab} {...drag.panHandlers} accessibilityLabel="Drag down to close"><View style={s.handle} /></View>
        <View style={s.head}>
          <Text style={s.title} accessibilityRole="header">
            How trading works
          </Text>
          <Image source={MASCOT.waveWebp} contentFit="contain" style={s.duck} accessibilityLabel="Chiggy waving" />
        </View>
        {RULES.map((r, i) => (
          <PaperNote key={r.title} color={NOTES[i].bg} style={[s.note, { transform: [{ rotate: NOTES[i].rotate }] }]}>
            <View style={[s.tape, { backgroundColor: NOTES[i].tape }]} />
            <Text style={s.num}>{i + 1}</Text>
            <View style={[s.rule, { flex: 1 }]}>
              <Text style={s.ruleTitle}>{r.title}</Text>
              <Text style={s.ruleBody}>{r.body}</Text>
            </View>
          </PaperNote>
        ))}
        <View style={s.faded}>
          {/* From Settings there is no grid behind the sheet, so no examples. */}
          {reachablePhoto || fadedPhoto ? (
            <View style={s.examples}>
              <Example uri={reachablePhoto} label="within reach" />
              <Example uri={fadedPhoto} label="faded" faded />
            </View>
          ) : null}
          <View style={[s.rule, { flex: 1 }]}>
            <Text style={s.ruleTitle}>Why some listings look faded</Text>
            <Text style={s.ruleBody}>More than one bracket above your best item. They still open, but you can't offer yet.</Text>
          </View>
        </View>
        <Ticket label="Got it" onPress={onGotIt} cutFrom={PAPER} />
      </Animated.View>
    </Modal>
  );
}

function Example({ uri, label, faded }: { uri: string | null; label: string; faded?: boolean }) {
  return (
    <View style={s.example}>
      <View style={[s.thumb, faded && { opacity: 0.45 }]}>
        {uri ? <Image source={{ uri: sizedImage(uri, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
      </View>
      <Text style={s.exampleLabel}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: rd.sheetScrim },
  sheet: {
    backgroundColor: PAPER,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingTop: 8,
    paddingHorizontal: 18,
    gap: 14,
  },
  grab: { alignSelf: "stretch", alignItems: "center", paddingVertical: 10, marginVertical: -10 },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: rd.chipLine },
  head: { flexDirection: "row", alignItems: "flex-end", gap: 10 },
  title: { flex: 1, fontFamily: rf.display, fontSize: 24, color: rd.ink },
  duck: { width: 64, height: 64, marginBottom: -6 },
  rule: { gap: 3 },
  note: { flexDirection: "row", gap: 12, paddingVertical: 12, paddingHorizontal: 14, marginTop: 4 },
  tape: { position: "absolute", top: -8, left: "50%", marginLeft: -26, width: 52, height: 16, transform: [{ rotate: "-3deg" }] },
  num: { fontFamily: rf.display, fontSize: 24, lineHeight: 26, color: "#7a5a00" },
  ruleTitle: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  ruleBody: { fontFamily: rf.regular, fontSize: 14, lineHeight: 19.6, color: rd.ink2 },
  faded: {
    paddingTop: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  examples: { flexDirection: "row", gap: 6 },
  example: { alignItems: "center", gap: 3 },
  thumb: { width: 52, height: 52, borderWidth: 3, borderColor: rd.white, overflow: "hidden", backgroundColor: rd.control },
  exampleLabel: { fontFamily: rf.regular, fontSize: 11, color: rd.ink2 },
});
