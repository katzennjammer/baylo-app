import { Image } from "expo-image";
import { MascotEmptyState } from "../../src/components/MascotEmptyState";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle as SvgCircle, Path } from "react-native-svg";

import { useHome } from "../../src/api/home";
import { rd, rf } from "../../src/theme/redesign";

import { useQuests, type Quest, type QuestTier } from "../../src/api/quests";
import { CheckIcon, ChevronLeftIcon, LeafIcon } from "../../src/components/icons";
import { MASCOT } from "../../src/media/mascots";
import { Tappable } from "../../src/components/Tappable";
import { PAPER, PaperDots } from "../../src/components/paper-kit";
import { useRefetchOnFocus } from "../../src/lib/refetch-on-focus";
import { useDockScroll, useDockSpace } from "../../src/lib/dock";

/**
 * The Quests screen: today's five quests from GET /api/v1/quests.
 * Reached from the Quests icon in AppHeader, which only Home, Community and
 * Marketplace show (`showQuests`).
 *
 * ── COMPLETION SHOWS UP WHEN THIS SCREEN ASKS, NOT BEFORE ────────────────────
 *
 * The server does not mark a quest done when you send the offer or list the
 * item. reconcileQuests() in the server's @/lib/quests checks real rows and
 * pays the Leaves during the GET itself (see the header of src/api/quests.ts).
 * So this screen refetches every time it regains focus. It is a hidden tab
 * that stays mounted, so without that a quest finished elsewhere would still
 * read "not done" on the second visit.
 *
 * States follow Home: a spinner while there is nothing to show, and a plain
 * "Could not load" line with a Try again link on a failed first load. It is
 * never a blank screen. A failed REFETCH keeps the last list up.
 */
const TIER_LABEL: Record<QuestTier, string> = { EASY: "Easy", MEDIUM: "Medium", HARD: "Hard" };

/**
 * Where "go do this" sends someone for a quest they haven't finished yet.
 *
 * Nothing ON THIS SCREEN completes a quest -- every one is satisfied by doing
 * something elsewhere (posting, offering, trading) and credited on the next
 * GET -- so tapping an unfinished card is navigation, not a claim. A quest
 * key missing from this table (a new one the server added) renders as a
 * plain, untappable card rather than a button that goes nowhere.
 */
const QUEST_ACTION: Record<string, { route: string; label: string }> = {
  SEND_OFFER: { route: "/marketplace", label: "Browse listings" },
  SEND_BRIDGE_OFFER: { route: "/marketplace", label: "Browse listings" },
  FOLLOW_TRADER: { route: "/marketplace", label: "Find traders" },
  LEAVE_REVIEW: { route: "/trades-history", label: "Review a trade" },
  LIST_ITEM: { route: "/post-item", label: "List an item" },
  RECEIVE_OFFER: { route: "/me", label: "View your shelf" },
  COMPLETE_TRADE: { route: "/trades", label: "View your trades" },
  COMPLETE_BRIDGE_TRADE: { route: "/trades", label: "View your trades" },
  COMPLETE_SAFEZONE_TRADE: { route: "/trades", label: "View your trades" },
};

export default function QuestsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // A dock tab since 30 Nov 2026: the list clears the dock and hides it on scroll.
  const dockSpace = useDockSpace();
  const onDockScroll = useDockScroll();
  const home = useHome();
  const { data, isPending, isError, isRefetching, refetch } = useQuests();
  useRefetchOnFocus(refetch);

  const resetsIn = useCountdown(data?.resetsAt);

  // Past midnight UTC the list on screen is yesterday's. Ask for today's.
  useEffect(() => {
    if (resetsIn === "now") void refetch();
  }, [resetsIn, refetch]);

  const quests = data?.quests ?? [];
  const done = quests.filter((q) => q.completed).length;
  const earned = quests.reduce((n, q) => n + (q.completed ? q.rewardLeaves : 0), 0);
  const total = quests.reduce((n, q) => n + q.rewardLeaves, 0);
  const leaves = home.acting ? home.acting.leaves : home.viewer?.leaves ?? null;
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));

  return (
    <View style={[s.screen, { paddingTop: insets.top }]}>
      <PaperDots />
      {/* Board 1g's bar: back, the title, your points. */}
      <View style={s.bar}>
        <Tappable onPress={back} accessibilityRole="button" accessibilityLabel="Back" style={s.backBtn}>
          <ChevronLeftIcon size={24} stroke={2.4} color={rd.ink} />
        </Tappable>
        <Text style={s.barTitle} accessibilityRole="header">Daily quests</Text>
        {leaves !== null ? (
          <View style={s.pointsPill}>
            <LeafIcon size={14} stroke={2.4} color={rd.ink} />
            <Text style={s.pointsText}>{leaves.toLocaleString("en-US")}</Text>
          </View>
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: dockSpace + 32 }}
        onScroll={onDockScroll}
        scrollEventThrottle={16}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={rd.green} />}
      >
        {isPending ? (
          <ActivityIndicator color={rd.green} style={s.loading} />
        ) : isError && !data ? (
          <View style={s.stateBox}>
            <Text style={s.stateText}>Could not load today&apos;s quests.</Text>
            <Tappable onPress={() => void refetch()} accessibilityRole="button" style={s.retry}>
              <Text style={s.retryText}>Try again</Text>
            </Tappable>
          </View>
        ) : quests.length === 0 ? (
          data?.notice ? (
            <MascotEmptyState pose="box" size={100} title="Not yet" message={data.notice} />
          ) : (
            <MascotEmptyState pose="celebrate" size={100} title="No quests today" message="Check back tomorrow for new ones." />
          )
        ) : (
          <>
            {/* Board 4 (3 Dec 2026): a taped card with the ring and the day in words. */}
            <View style={s.summary}>
              <View style={s.summaryTape} />
              <PointsRing earned={earned} total={total} />
              <View style={{ flex: 1 }}>
                <Text style={s.trailTitle}>{done === quests.length ? "All done today!" : `${done} of ${quests.length} done today`}</Text>
                <Text style={s.trailSub}>
                  {total - earned > 0 ? `${earned} points earned · ${total - earned} points left` : `All ${total} points earned`}
                </Text>
                {done > 0 && done < quests.length ? <Text style={s.cheer}>keep going!</Text> : null}
              </View>
              <Image source={done > 0 ? MASCOT.celebrate : MASCOT.search} contentFit="contain" accessible={false} style={s.summaryDuck} />
            </View>
            <View style={s.list}>
              {quests.map((q) => (
                <QuestCard key={q.quest} q={q} onNavigate={(route) => router.push(route as never)} />
              ))}
            </View>
            {resetsIn && resetsIn !== "now" ? (
              <View style={s.reset}>
                <ClockGlyph />
                <Text style={s.resetText}>{`New quests in ${resetsIn}`}</Text>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

/** The ring around "2 of 15": points earned out of the day's total. */
function PointsRing({ earned, total }: { earned: number; total: number }) {
  const r = 36;
  const c = 2 * Math.PI * r;
  const f = total > 0 ? Math.min(1, earned / total) : 0;
  return (
    <View style={{ width: 84, height: 84 }}>
      <Svg width={84} height={84} viewBox="0 0 84 84">
        <SvgCircle cx={42} cy={42} r={r} stroke={rd.track} strokeWidth={8} fill="none" />
        <SvgCircle cx={42} cy={42} r={r} stroke={rd.green} strokeWidth={8} fill="none" strokeLinecap="round" strokeDasharray={`${c * f} ${c}`} transform="rotate(-90 42 42)" />
      </Svg>
      <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
        <Text style={s.ringBig}>{earned}</Text>
        <Text style={s.ringSmall}>{`of ${total}`}</Text>
      </View>
    </View>
  );
}

function ClockGlyph() {
  return (
    <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={rd.muted} strokeWidth={2.4} strokeLinecap="round">
      <SvgCircle cx={12} cy={12} r={9} />
      <Path d="M12 7v5l3 2" />
    </Svg>
  );
}

const TIER_TAG: Record<QuestTier, { bg: string; ink: string }> = {
  EASY: { bg: "#d8efd9", ink: "#1f6b2c" },
  MEDIUM: { bg: "#dbe7fb", ink: "#1d4fa0" },
  HARD: { bg: "#fbdcd6", ink: "#a32a14" },
};

/**
 * One quest as a checklist card. Done: mint card, ticked box, struck title.
 * Not done: white card, empty box, and a tap goes where the quest is done.
 */
function QuestCard({ q, onNavigate }: { q: Quest; onNavigate: (route: string) => void }) {
  const action = q.completed ? undefined : QUEST_ACTION[q.quest];
  const tag = TIER_TAG[q.tier];
  return (
    <Tappable
      onPress={action ? () => onNavigate(action.route) : undefined}
      disabled={!action}
      accessibilityRole={action ? "button" : undefined}
      accessibilityLabel={`${TIER_LABEL[q.tier]} quest: ${q.label}. ${q.completed ? "Done" : `${q.rewardLeaves} points. ${action ? action.label : ""}`}`}
      style={[s.card, q.completed && s.cardDone]}
      pressedStyle={{ opacity: 0.85 }}
    >
      <View style={[s.box, q.completed && s.boxDone]}>
        {q.completed ? <CheckIcon size={18} stroke={3} color="#ffffff" /> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={[s.tier, { backgroundColor: tag.bg }]}>
          <Text style={[s.tierText, { color: tag.ink }]}>{TIER_LABEL[q.tier].toUpperCase()}</Text>
        </View>
        <Text style={[s.cardTitle, q.completed && s.cardTitleDone]}>{q.label}</Text>
        <Text style={s.cardSub}>{q.description}</Text>
      </View>
      <View style={[s.reward, q.completed && s.rewardDone]}>
        {q.completed ? <CheckIcon size={12} stroke={2.8} color="#1f6b2c" /> : null}
        <Text style={[s.rewardText, q.completed && { color: "#1f6b2c" }]}>{`+${q.rewardLeaves}`}</Text>
      </View>
    </Tappable>
  );
}

function useCountdown(iso: string | undefined): string | undefined {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  if (!iso) return undefined;
  const ms = Date.parse(iso) - now;
  if (ms <= 0) return "now";
  const mins = Math.ceil(ms / 60_000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PAPER },
  bar: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 8, paddingRight: 12, paddingLeft: 4 },
  backBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  barTitle: { flex: 1, fontFamily: rf.bold, fontSize: 19, color: rd.ink },
  pointsPill: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: rd.yellow, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 11 },
  pointsText: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  loading: { marginTop: 40 },
  stateBox: { alignItems: "center", gap: 8, paddingTop: 40 },
  stateText: { fontFamily: rf.regular, fontSize: 15, color: rd.ink2 },
  retry: { paddingVertical: 6, paddingHorizontal: 10 },
  retryText: { fontFamily: rf.bold, fontSize: 15, color: rd.green },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 14,
    marginHorizontal: 16,
    marginBottom: 14,
    padding: 14,
    backgroundColor: rd.white,
    borderRadius: 4,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  summaryTape: { position: "absolute", top: -9, left: "50%", marginLeft: -24, width: 48, height: 16, backgroundColor: "rgba(240,190,40,0.85)", transform: [{ rotate: "-3deg" }] },
  summaryDuck: { width: 76, height: 76 },
  ringBig: { fontFamily: rf.display, fontSize: 22, color: rd.ink, lineHeight: 24 },
  ringSmall: { fontFamily: rf.regular, fontSize: 11, color: rd.muted },
  trailTitle: { fontFamily: rf.display, fontSize: 20, lineHeight: 24, color: rd.ink },
  trailSub: { fontFamily: rf.regular, fontSize: 13, color: rd.ink2, marginTop: 4 },
  cheer: { fontFamily: rf.bold, fontSize: 12.5, color: "#c8361d", marginTop: 3 },
  list: { gap: 10, paddingHorizontal: 16 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    backgroundColor: rd.white,
    borderRadius: 4,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  cardDone: { backgroundColor: "#eef6ec" },
  box: { width: 26, height: 26, borderRadius: 6, borderWidth: 2, borderColor: rd.ink, alignItems: "center", justifyContent: "center", backgroundColor: rd.white },
  boxDone: { backgroundColor: rd.green, borderColor: rd.green },
  tier: { alignSelf: "flex-start", borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1 },
  tierText: { fontFamily: rf.bold, fontSize: 10.5, letterSpacing: 0.6 },
  cardTitle: { fontFamily: rf.bold, fontSize: 15, color: rd.ink, marginTop: 3 },
  cardTitleDone: { textDecorationLine: "line-through", color: rd.ink2 },
  cardSub: { fontFamily: rf.regular, fontSize: 12.5, lineHeight: 17, color: rd.ink2, marginTop: 2 },
  reward: { flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: "#fdf0c4", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  rewardDone: { backgroundColor: "#d8efd9" },
  rewardText: { fontFamily: rf.bold, fontSize: 13.5, color: "#7a5a00" },
  reset: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingTop: 18 },
  resetText: { fontFamily: rf.semi, fontSize: 13, color: rd.muted },
});
