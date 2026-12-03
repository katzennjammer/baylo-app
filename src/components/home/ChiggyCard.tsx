import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { useQuests } from "../../api/quests";
import { useNeedsTodayCount } from "../../api/trades";
import { MASCOT } from "../../media/mascots";
import { rd, rf } from "../../theme/redesign";
import { Tappable } from "../Tappable";

/** Morning before noon, afternoon before six, evening after. */
function greeting(now = new Date()): string {
  const h = now.getHours();
  return h < 12 ? "Morning" : h < 18 ? "Afternoon" : "Evening";
}

/**
 * Board 1b, option B (john's pick, 30 Nov 2026): Chiggy's daily card on Home.
 * White like every other card, Chiggy cropped at the edge, and real actions
 * instead of a slogan: what needs you, and today's quests.
 */
export function ChiggyCard({ name }: { name: string | null | undefined }) {
  const router = useRouter();
  const needs = useNeedsTodayCount();
  const quests = useQuests();
  const left = quests.data ? quests.data.quests.filter((q) => !q.completed).length : null;
  const first = name?.trim().split(/\s+/)[0];

  const facts = [
    needs > 0 ? `${needs} ${needs === 1 ? "offer" : "offers"} to answer` : "Nothing waiting on you",
    left === null ? null : left === 0 ? "all quests done today" : `${left} ${left === 1 ? "quest" : "quests"} left today`,
  ].filter(Boolean);

  return (
    <View style={s.card}>
      <Text style={s.title} numberOfLines={1}>{first ? `${greeting()}, ${first}` : greeting()}</Text>
      <Text style={s.body}>{facts.join(" · ")}</Text>
      <View style={s.actions}>
        {needs > 0 ? (
          <Tappable onPress={() => router.push("/trades")} accessibilityRole="button" style={[s.btn, s.primary]} pressedStyle={{ opacity: 0.85 }}>
            <Text style={s.btnText}>{needs === 1 ? "See offer" : "See offers"}</Text>
          </Tappable>
        ) : (
          <Tappable onPress={() => router.push("/marketplace")} accessibilityRole="button" style={[s.btn, s.primary]} pressedStyle={{ opacity: 0.85 }}>
            <Text style={s.btnText}>Browse Market</Text>
          </Tappable>
        )}
        <Tappable onPress={() => router.push("/quests")} accessibilityRole="button" style={[s.btn, s.secondary]} pressedStyle={{ opacity: 0.85 }}>
          <Text style={s.btnText}>Quests</Text>
        </Tappable>
      </View>
      <Image source={MASCOT.celebrateTrimmed} contentFit="contain" style={s.duck} accessible={false} />
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    marginHorizontal: 10,
    marginVertical: 8,
    height: 132,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: rd.white,
    overflow: "hidden",
    shadowColor: rd.ink,
    shadowOpacity: 0.08,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: rd.line,
  },
  title: { fontFamily: rf.display, fontSize: 21, color: rd.ink, maxWidth: "70%" },
  body: { fontFamily: rf.regular, fontSize: 13.5, color: rd.ink2, marginTop: 4, maxWidth: 220 },
  actions: { flexDirection: "row", gap: 8, marginTop: 12, zIndex: 1 },
  btn: { borderRadius: 8, paddingVertical: 7, paddingHorizontal: 12 },
  primary: { backgroundColor: rd.yellow },
  secondary: { backgroundColor: rd.white, borderWidth: 1.5, borderStyle: "dashed", borderColor: "#e0d3b8", paddingVertical: 5.5 },
  btnText: { fontFamily: rf.bold, fontSize: 13.5, color: rd.ink },
  duck: { position: "absolute", right: -10, bottom: -26, width: 128, height: 140 },
});
