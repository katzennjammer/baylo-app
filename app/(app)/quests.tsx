import { Image } from "expo-image";
import { MascotEmptyState } from "../../src/components/MascotEmptyState";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle as SvgCircle, Path } from "react-native-svg";

import { useHome } from "../../src/api/home";
import { rd, rf } from "../../src/theme/redesign";

import { useQuests, type Quest, type QuestTier } from "../../src/api/quests";
import { CheckIcon, ChevronLeftIcon, LeafIcon } from "../../src/components/icons";
import { MASCOT } from "../../src/media/mascots";
import { Tappable } from "../../src/components/Tappable";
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
  const { width } = useWindowDimensions();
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
            {/* The summary: a ring of points earned, then the day in words. */}
            <View style={s.summary}>
              <PointsRing earned={earned} total={total} />
              <View style={{ flex: 1 }}>
                <Text style={s.trailTitle}>{done === quests.length ? "Trail complete!" : "Today\'s trail"}</Text>
                <Text style={s.trailSub}>
                  {`${done} of ${quests.length} quests done · ${total - earned > 0 ? `${total - earned} points left` : `all ${total} points earned`}`}
                </Text>
                {resetsIn && resetsIn !== "now" ? (
                  <View style={s.resetChip}>
                    <ClockGlyph />
                    <Text style={s.resetText}>{`New trail in ${resetsIn}`}</Text>
                  </View>
                ) : null}
              </View>
            </View>
            <Trail quests={quests} width={width} onNavigate={(route) => router.push(route as never)} />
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
    <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={rd.ink} strokeWidth={2.4} strokeLinecap="round">
      <SvgCircle cx={12} cy={12} r={9} />
      <Path d="M12 7v5l3 2" />
    </Svg>
  );
}

const STEP = 112;
const CALLOUT = 112;

/**
 * Board 1g's trail: the five quests as stops on a winding path, done ones
 * green with a tick, the next one big and yellow with Chiggy beside it and a
 * dark "UP NEXT" card under it, the rest white and waiting.
 */
function Trail({ quests, width, onNavigate }: { quests: Quest[]; width: number; onNavigate: (route: string) => void }) {
  const nextIdx = quests.findIndex((q) => !q.completed);
  const xs = [0.2, 0.66, 0.24, 0.6, 0.28, 0.64];
  const stops = quests.map((q, i) => {
    const size = i === nextIdx ? 64 : 52;
    const cx = Math.round(width * xs[i % xs.length]!);
    const cy = 40 + i * STEP + (nextIdx !== -1 && i > nextIdx ? CALLOUT : 0) + size / 2 - 26;
    return { q, i, size, cx, cy };
  });
  const height = (stops[stops.length - 1]?.cy ?? 0) + 70;
  const path = stops
    .map((p, k) => {
      if (k === 0) return `M ${p.cx} ${p.cy}`;
      const prev = stops[k - 1]!;
      const midY = (prev.cy + p.cy) / 2;
      return `C ${prev.cx} ${midY}, ${p.cx} ${midY}, ${p.cx} ${p.cy}`;
    })
    .join(" ");

  return (
    <View style={{ height }}>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Path d={path} stroke="#d5dbd0" strokeWidth={6} strokeDasharray="2 12" strokeLinecap="round" fill="none" />
      </Svg>
      {stops.map(({ q, i, size, cx, cy }) => {
        const action = q.completed ? undefined : QUEST_ACTION[q.quest];
        const isNext = i === nextIdx;
        const labelLeft = cx < width / 2;
        const label = (
          <View
            key={`${q.quest}-label`}
            style={[
              s.stopLabel,
              { top: cy - 22, opacity: q.completed ? 0.55 : 1 },
              labelLeft ? { left: cx + size / 2 + 14, right: 16 } : { left: 16, right: width - cx + size / 2 + 14, alignItems: "flex-end" },
            ]}
          >
            <Text style={s.stopTier}>{TIER_LABEL[q.tier].toUpperCase()}</Text>
            <Text style={[s.stopTitle, !labelLeft && { textAlign: "right" }]}>{q.label}</Text>
            <Text style={[s.stopSub, !labelLeft && { textAlign: "right" }]} numberOfLines={2}>
              {q.completed ? `Done · +${q.rewardLeaves} points` : q.description}
            </Text>
          </View>
        );
        return [
          <Tappable
            key={q.quest}
            onPress={action ? () => onNavigate(action.route) : undefined}
            disabled={!action}
            accessibilityRole={action ? "button" : undefined}
            accessibilityLabel={`${TIER_LABEL[q.tier]} quest: ${q.label}. ${q.completed ? "Done" : `${q.rewardLeaves} points`}.`}
            style={[
              s.stop,
              { width: size, height: size, borderRadius: size / 2, left: cx - size / 2, top: cy - size / 2 },
              q.completed ? s.stopDone : isNext ? s.stopNext : s.stopTodo,
            ]}
          >
            {q.completed ? (
              <CheckIcon size={24} stroke={3} color="#ffffff" />
            ) : (
              <Text style={isNext ? s.stopNextText : s.stopTodoText}>{`+${q.rewardLeaves}`}</Text>
            )}
          </Tappable>,
          isNext ? null : label,
          isNext ? (
            <Image
              key={`${q.quest}-duck`}
              source={MASCOT.search}
              contentFit="contain"
              accessible={false}
              style={{ position: "absolute", width: 84, height: 84, top: cy - 42, left: cx < width / 2 ? cx + 44 : cx - 128 }}
            />
          ) : null,
          isNext ? (
            <View key={`${q.quest}-callout`} style={[s.callout, { top: cy + size / 2 + 14 }]}>
              <View style={{ flex: 1 }}>
                <Text style={s.calloutEyebrow}>{`UP NEXT · ${TIER_LABEL[q.tier].toUpperCase()} · +${q.rewardLeaves} POINTS`}</Text>
                <Text style={s.calloutTitle}>{q.label}</Text>
                <Text style={s.calloutSub} numberOfLines={2}>{q.description}</Text>
              </View>
              {action ? (
                <Tappable onPress={() => onNavigate(action.route)} accessibilityRole="button" style={s.calloutBtn} pressedStyle={{ opacity: 0.85 }}>
                  <Text style={s.calloutBtnText}>{action.label.split(" ")[0]}</Text>
                </Tappable>
              ) : null}
            </View>
          ) : null,
        ];
      })}
    </View>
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
  screen: { flex: 1, backgroundColor: "#fbfaf6" },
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
  summary: { flexDirection: "row", alignItems: "center", gap: 14, paddingTop: 6, paddingHorizontal: 18, paddingBottom: 10 },
  ringBig: { fontFamily: rf.display, fontSize: 22, color: rd.ink, lineHeight: 24 },
  ringSmall: { fontFamily: rf.regular, fontSize: 11, color: rd.muted },
  trailTitle: { fontFamily: rf.display, fontSize: 22, color: rd.ink },
  trailSub: { fontFamily: rf.regular, fontSize: 13.5, color: rd.ink2, marginTop: 4 },
  resetChip: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8, backgroundColor: rd.white, borderWidth: 1, borderColor: rd.line, borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10 },
  resetText: { fontFamily: rf.semi, fontSize: 12.5, color: rd.ink },
  stop: { position: "absolute", alignItems: "center", justifyContent: "center" },
  stopDone: { backgroundColor: rd.green, shadowColor: "#0a4a18", shadowOpacity: 1, shadowRadius: 0, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  stopNext: { backgroundColor: rd.yellow, borderWidth: 8, borderColor: "rgba(246,211,90,0.35)", elevation: 4 },
  stopTodo: { backgroundColor: rd.white, borderWidth: 3, borderColor: "#d5dbd0" },
  stopNextText: { fontFamily: rf.display, fontSize: 18, color: rd.ink },
  stopTodoText: { fontFamily: rf.bold, fontSize: 15, color: "#8a8f85" },
  stopLabel: { position: "absolute" },
  stopTier: { fontFamily: rf.bold, fontSize: 11, letterSpacing: 0.5, color: rd.muted },
  stopTitle: { fontFamily: rf.bold, fontSize: 14.5, lineHeight: 18, color: rd.ink },
  stopSub: { fontFamily: rf.regular, fontSize: 12, color: rd.muted },
  callout: { position: "absolute", left: 16, right: 16, flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: rd.ink, borderRadius: 14, padding: 14 },
  calloutEyebrow: { fontFamily: rf.bold, fontSize: 11, letterSpacing: 0.6, color: rd.yellow },
  calloutTitle: { fontFamily: rf.bold, fontSize: 16, color: rd.white, marginTop: 2 },
  calloutSub: { fontFamily: rf.regular, fontSize: 12.5, color: "#c9cec4" },
  calloutBtn: { backgroundColor: rd.yellow, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14 },
  calloutBtnText: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },
});
