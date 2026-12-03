import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View, type ImageSourcePropType } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MASCOT } from "../media/mascots";
import { rd, rf } from "../theme/redesign";
import { RdBack, RdClose } from "./market/glyphs";
import { MINT, MINT_INK, PAPER, PAPER_INK2, PaperDots, Stamp, StickerBadge, Ticket } from "./paper-kit";
import { Tappable } from "./Tappable";

/**
 * The ID screens in the paper look (3 Dec 2026).
 *
 * /verify-id and the Post screen's ID gate were still on the old flat theme
 * (bright green button, plain white page) after the rest of the app moved to
 * the scrapbook paper. These are the two pieces both use, so the gate and the
 * form read as the same place: the dotted page with a white round back
 * button, and the duck-on-a-sticker status card with a ticket button.
 */

export function IdPaperScreen({
  onClose,
  kind = "back",
  title,
  children,
  center = false,
}: {
  onClose: () => void;
  /** "close" for the Post gate, which was opened over the tab bar. */
  kind?: "back" | "close";
  title?: string;
  children: ReactNode;
  /** A status screen: the content sits in the middle of the page. */
  center?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={p.screen}>
      <PaperDots />
      <View style={[p.top, { paddingTop: insets.top + 8 }]}>
        <Tappable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={kind === "close" ? "Close" : "Back"}
          hitSlop={6}
          style={p.round}
        >
          {kind === "close" ? <RdClose size={20} color={rd.ink} /> : <RdBack size={22} color={rd.ink} />}
        </Tappable>
        {title ? (
          <Text style={p.title} accessibilityRole="header" numberOfLines={1}>
            {title}
          </Text>
        ) : null}
      </View>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[
          { paddingHorizontal: 18, paddingBottom: insets.bottom + 28 },
          center && { flexGrow: 1, justifyContent: "center" },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </View>
  );
}

/** "What still works", on a mint sticky note. The sentence that keeps people in the app. */
export function StillOpenNote({ title = "Still open without an ID" }: { title?: string }) {
  return (
    <View style={p.note}>
      <Text style={p.noteTitle}>{title}</Text>
      <Text style={p.noteBody}>Browsing, searching, messaging, liking, commenting, and accepting a trade someone offers you.</Text>
    </View>
  );
}

const POSE: Record<"idCard" | "celebrate" | "worry", ImageSourcePropType> = {
  idCard: MASCOT.idCard,
  celebrate: MASCOT.celebrate,
  worry: MASCOT.worry,
};

const STAMP_TONE = { green: rd.green, gold: "#8a6a10", red: rd.red } as const;

/** One status: the duck on its sticker, a stamp, a heading, a line, the note, the ticket. */
export function IdDuckState({
  pose,
  stamp,
  title,
  body,
  stillOpen = true,
  cta,
  secondary,
}: {
  pose: "idCard" | "celebrate" | "worry";
  stamp?: { label: string; tone: keyof typeof STAMP_TONE };
  title: string;
  body: string;
  stillOpen?: boolean;
  cta?: { label: string; onPress: () => void };
  secondary?: ReactNode;
}) {
  return (
    <View style={{ alignItems: "center", paddingVertical: 12 }}>
      <StickerBadge
        source={POSE[pose]}
        size={176}
        color={pose === "worry" ? "#f3c9bd" : pose === "celebrate" ? MINT : rd.yellow}
        extra={
          stamp ? (
            <Stamp
              label={stamp.label}
              color={STAMP_TONE[stamp.tone]}
              rotate={-8}
              size={12}
              style={{ position: "absolute", right: -18, bottom: 14 }}
            />
          ) : undefined
        }
      />
      <Text style={p.heading} accessibilityRole="header">
        {title}
      </Text>
      <Text style={p.body}>{body}</Text>
      {stillOpen ? <StillOpenNote /> : null}
      {cta ? <Ticket label={cta.label} onPress={cta.onPress} style={{ alignSelf: "stretch", marginTop: 22 }} /> : null}
      {secondary}
    </View>
  );
}

const p = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PAPER },
  top: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingBottom: 8 },
  round: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: rd.white,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#503c14",
    shadowOpacity: 0.12,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  title: { flex: 1, fontFamily: rf.display, fontSize: 20, color: rd.ink },
  heading: { marginTop: 18, fontFamily: rf.display, fontSize: 26, lineHeight: 31, color: rd.ink, textAlign: "center" },
  body: { marginTop: 8, fontFamily: rf.regular, fontSize: 15, lineHeight: 22, color: PAPER_INK2, textAlign: "center" },
  note: {
    alignSelf: "stretch",
    marginTop: 20,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: "#e3f3e5",
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: MINT,
    gap: 2,
  },
  noteTitle: { fontFamily: rf.bold, fontSize: 13, color: MINT_INK },
  noteBody: { fontFamily: rf.regular, fontSize: 13, lineHeight: 18, color: PAPER_INK2 },
});
