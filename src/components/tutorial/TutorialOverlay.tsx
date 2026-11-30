import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  BackHandler,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Svg, { Path } from "react-native-svg";

import { useSession } from "../../auth/session";
import { rd, rf } from "../../theme/redesign";
import { MASCOT } from "../../media/mascots";
import { useFirstListingReward } from "../post/RdStepReview";
import { holeFor, isUsable, scrimPath, unionRect, type Hole, type Rect } from "../../tutorial/layout";
import { TOUR_STEPS, type TourStep } from "../../tutorial/steps";
import {
  endTour,
  measureTarget,
  nextTourStep,
  prevTourStep,
  resetTour,
  useTourState,
} from "../../tutorial/store";
import { Tappable } from "../Tappable";

/**
 * The first-time tour, drawn over the tabs.
 *
 * ── A VIEW OVER THE NAVIGATOR, NOT A Modal ──────────────────────────────────
 *
 * Every other overlay in the app is a `Modal`, and this one deliberately is
 * not. The whole job here is to cut a hole exactly around a real control, and
 * the control's position comes from `measureInWindow`. A Modal is its own
 * native window, and on Android whether that window starts under the status
 * bar or below it depends on flags that have changed between releases — so a
 * hole drawn in one would be off by the status bar's height on some phones
 * and not others. A plain view in the same window as the thing it points at
 * has no such gap: this measures its own origin the same way and subtracts.
 *
 * It is mounted in the (app) layout, as a sibling after <Tabs>, so it covers
 * the header and the tab bar and exists only behind the session gate. Root
 * routes pushed over the tabs (the post wizard, settings) cover IT, which is
 * the right way round: the last step's "Post my first item" ends the tour and
 * then pushes the wizard.
 *
 * ── WHAT A STEP DOES WHEN ITS TARGET IS NOT THERE ───────────────────────────
 *
 * Targets are measured fresh at each step. One that is missing, zero-sized or
 * off screen (Home scrolled down before a replay, a header variant without
 * Quests) gets no hole: the step shows as a centred card over a full scrim,
 * and the words still say what to look for. See `isUsable`.
 *
 * ── TOUCHES ─────────────────────────────────────────────────────────────────
 *
 * The scrim swallows every touch, the hole included. Letting the highlighted
 * control through would turn "this is where you post" into the post wizard
 * opening mid-tour. Only the card's buttons do anything. Android's back
 * button is the card's Back — and Skip on the first step, where there is
 * nothing to go back to.
 *
 * ── THE LOOK (Phase 8, boards TourWelcome to TourDone) ──────────────────────
 *
 * A warm-black scrim; the hole gets a white outline and a soft halo. Steps 2
 * to 5 are a white card under (or over) the hole with the progress dots and
 * "2 of 6", Chiggy peeking over its top-right corner, and Skip tour / Back /
 * Next. The welcome and the last step are centred cards with a big Chiggy
 * standing on them; the last one offers three first steps.
 */

/** Board scrim: warm black at 58%. */
const SCRIM = "rgba(18,20,15,0.58)";
/** The white outline hugs the hole; the halo sits this far outside it. */
const HALO = 7;
/** Room above a step card for Chiggy peeking over its corner. */
const PEEK = 60;
const DOT_OFF = "#d5dbd0";
/** Chiggy waving, as a still cut-out (MASCOT.wave is the video). */
const WAVING = require("../../../assets/mascots/Tour_duck_waving.webp");

export function TutorialOverlay() {
  const tour = useTourState();

  // The host goes when the session does. A tour left "running" in module
  // state would otherwise resume mid-step for the next person to sign in.
  useEffect(() => resetTour, []);

  if (!tour.active) return null;
  return <ActiveTour index={tour.index} />;
}

function ActiveTour({ index }: { index: number }) {
  const router = useRouter();
  const { session } = useSession();
  const userId = session?.user.id ?? null;
  const reward = useFirstListingReward();

  const step = TOUR_STEPS[index] ?? TOUR_STEPS[0];
  const first = index === 0;
  const last = index === TOUR_STEPS.length - 1;

  const root = useRef<View>(null);
  /** This overlay's own box, in the window coordinates the targets answer in. */
  const [frame, setFrame] = useState<Rect | null>(null);
  /** The hole for the step it was measured for. Stale until `index` matches. */
  const [measured, setMeasured] = useState<{ index: number; hole: Hole | null } | null>(null);
  const [cardHeight, setCardHeight] = useState(0);

  const onLayout = () => {
    root.current?.measureInWindow((x, y, width, height) => setFrame({ x, y, width, height }));
  };

  useEffect(() => {
    if (!frame) return;
    if (step.targets.length === 0) {
      setMeasured({ index, hole: null });
      return;
    }
    let cancelled = false;
    void locate(step, frame).then((hole) => {
      if (!cancelled) setMeasured({ index, hole });
    });
    return () => {
      cancelled = true;
    };
  }, [index, step, frame]);

  // Registered last, so it wins over the tab navigator.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (first) endTour(userId);
      else prevTourStep();
      return true;
    });
    return () => sub.remove();
  }, [userId, first]);

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(`${step.title} ${step.body}`);
  }, [step]);

  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 200, useNativeDriver: true }).start();
  }, [fade]);

  const ready = frame !== null && measured !== null && measured.index === index;
  const hole = ready ? measured.hole : null;
  const win = frame ?? { width: 0, height: 0 };

  const finish = () => endTour(userId);
  const go = (href: string) => {
    endTour(userId);
    router.push(href as never);
  };

  // A step card sits under its hole, with room for Chiggy above it, or over
  // the hole when there isn't room below.
  let cardPos: { top?: number; bottom?: number } = {};
  if (hole) {
    const below = hole.y + hole.height + HALO + PEEK;
    cardPos = below + Math.max(cardHeight, 200) < win.height - 16 ? { top: below } : { bottom: win.height - hole.y + HALO + 16 };
  }

  return (
    <Animated.View
      ref={root}
      onLayout={onLayout}
      style={[StyleSheet.absoluteFill, { opacity: fade }]}
      accessibilityViewIsModal
      importantForAccessibility="yes"
    >
      {/* Swallows every touch that is not one of the card's buttons. */}
      <Pressable style={StyleSheet.absoluteFill} onPress={() => {}} accessible={false}>
        {frame ? (
          <Svg width={frame.width} height={frame.height}>
            <Path d={scrimPath(frame, hole)} fill={SCRIM} fillRule="evenodd" />
          </Svg>
        ) : null}
      </Pressable>

      {hole ? (
        <>
          <View
            pointerEvents="none"
            style={[s.outline, { left: hole.x, top: hole.y, width: hole.width, height: hole.height, borderRadius: hole.radius }]}
          />
          <View
            pointerEvents="none"
            style={[
              s.halo,
              { left: hole.x - HALO, top: hole.y - HALO, width: hole.width + HALO * 2, height: hole.height + HALO * 2, borderRadius: hole.radius + HALO },
            ]}
          />
        </>
      ) : null}

      {!ready ? null : first ? (
        // Board TourWelcome.
        <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, s.centre]}>
          <View style={[s.bigCard, { paddingTop: 24 }]}>
            <Image source={WAVING} contentFit="contain" style={[s.bigChiggy, { marginTop: -90 }]} accessible={false} />
            <Text style={s.bigTitle} accessibilityRole="header">{step.title}</Text>
            <Text style={[s.body, { textAlign: "center", marginTop: 6, fontSize: 15 }]}>{step.body}</Text>
            <Tappable onPress={nextTourStep} accessibilityRole="button" style={s.wideGreen} pressedStyle={s.pressed}>
              <Text style={s.wideGreenText}>Show me around</Text>
            </Tappable>
            <Tappable onPress={finish} accessibilityRole="button" style={s.later} pressedStyle={s.pressed}>
              <Text style={s.laterText}>Maybe later</Text>
            </Tappable>
          </View>
        </View>
      ) : last ? (
        // Board TourDone: three first steps.
        <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, s.centre]}>
          <View style={[s.bigCard, { paddingTop: 22, paddingHorizontal: 18, paddingBottom: 16 }]}>
            <Image source={MASCOT.celebrateTrimmed} contentFit="contain" style={[s.doneChiggy]} accessible={false} />
            <Text style={[s.bigTitle, { fontSize: 23, marginTop: 2 }]} accessibilityRole="header">{step.title}</Text>
            <Text style={[s.body, { textAlign: "center", marginTop: 4 }]}>{step.body}</Text>
            <View style={s.choices}>
              <Choice label="Post your first item" badge={reward ? `+${reward}` : null} onPress={() => go("/post-item")} />
              <Choice label="Browse the Market" onPress={() => go("/marketplace")} />
              <Choice label="See today's quests" onPress={() => go("/quests")} />
            </View>
            <Tappable onPress={finish} accessibilityRole="button" style={s.later} pressedStyle={s.pressed}>
              <Text style={[s.laterText, { color: rd.green, fontFamily: rf.bold }]}>Done</Text>
            </Tappable>
          </View>
        </View>
      ) : (
        // Boards TourSearch, TourTabs, TourPost, TourPoints.
        <View
          onLayout={(e) => setCardHeight(e.nativeEvent.layout.height)}
          style={[s.stepCard, hole ? cardPos : { top: Math.round(win.height * 0.3) }]}
        >
          <Image source={WAVING} contentFit="contain" style={s.peek} accessible={false} />
          <View style={s.progress}>
            <Dots index={index} />
            <Text style={s.count}>{`${index + 1} of ${TOUR_STEPS.length}`}</Text>
          </View>
          <Text style={s.title} accessibilityRole="header">{step.title}</Text>
          <Text style={[s.body, { marginTop: 4 }]}>{step.body}</Text>
          {step.id === "tabs" ? (
            <View style={s.tabChips}>
              {["Home", "People", "Market", "Trades", "Alerts", "Menu"].map((t) => (
                <Text key={t} style={s.tabChip}>{t}</Text>
              ))}
            </View>
          ) : null}
          <View style={s.buttons}>
            <Tappable onPress={finish} accessibilityRole="button" hitSlop={8} pressedStyle={s.pressed}>
              <Text style={s.skip}>Skip tour</Text>
            </Tappable>
            <View style={{ flex: 1 }} />
            <Tappable onPress={prevTourStep} accessibilityRole="button" style={s.back} pressedStyle={s.pressed}>
              <Text style={s.backText}>Back</Text>
            </Tappable>
            <Tappable onPress={nextTourStep} accessibilityRole="button" style={s.next} pressedStyle={s.pressed}>
              <Text style={s.nextText}>Next</Text>
            </Tappable>
          </View>
        </View>
      )}
    </Animated.View>
  );
}

/** The first usable rect for each of the step's targets, as one hole in `frame`'s space. */
async function locate(step: TourStep, frame: Rect): Promise<Hole | null> {
  const found: Rect[] = [];
  for (const id of step.targets) {
    const rects = await measureTarget(id);
    const local = rects
      .map((r) => ({ ...r, x: r.x - frame.x, y: r.y - frame.y }))
      .find((r) => isUsable(r, frame));
    if (local) found.push(local);
  }
  const box = unionRect(found);
  return box ? holeFor(box, step.shape, frame) : null;
}

/** Six dots, the current one stretched green. */
function Dots({ index }: { index: number }) {
  return (
    <View style={s.dots} accessible accessibilityRole="text" accessibilityLabel={`Step ${index + 1} of ${TOUR_STEPS.length}`}>
      {TOUR_STEPS.map((st, i) => (
        <View key={st.id} style={[s.dot, i === index && s.dotOn]} />
      ))}
    </View>
  );
}

function Choice({ label, badge, onPress }: { label: string; badge?: string | null; onPress: () => void }) {
  return (
    <Tappable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={s.choice} pressedStyle={s.pressed}>
      <Text style={s.choiceText}>{label}</Text>
      {badge ? <Text style={s.badge}>{badge}</Text> : <Text style={s.chev}>›</Text>}
    </Tappable>
  );
}

const shadow = { shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 15, shadowOffset: { width: 0, height: 12 }, elevation: 14 };

const s = StyleSheet.create({
  outline: { position: "absolute", borderWidth: 3, borderColor: rd.white },
  halo: { position: "absolute", borderWidth: 2, borderColor: "rgba(255,255,255,0.45)" },
  // A little above centre, as the boards place the welcome and done cards
  // (design gap closed 30 Nov 2026).
  centre: { justifyContent: "center", paddingHorizontal: 20, paddingBottom: 96 },
  bigCard: { backgroundColor: rd.white, borderRadius: 22, paddingHorizontal: 20, paddingBottom: 18, alignItems: "stretch", ...shadow },
  bigChiggy: { width: 140, height: 140, alignSelf: "center" },
  doneChiggy: { width: 130, height: 130, alignSelf: "center", marginTop: -86 },
  bigTitle: { fontFamily: rf.display, fontSize: 24, color: rd.ink, textAlign: "center", marginTop: 4 },
  wideGreen: { marginTop: 18, backgroundColor: rd.green, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  wideGreenText: { fontFamily: rf.bold, fontSize: 16, color: rd.white },
  later: { marginTop: 6, paddingVertical: 10, alignItems: "center" },
  laterText: { fontFamily: rf.semi, fontSize: 14.5, color: rd.muted },
  choices: { gap: 8, marginTop: 16 },
  choice: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: rd.line, borderRadius: 12, padding: 12 },
  choiceText: { flex: 1, fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  badge: { backgroundColor: rd.yellow, borderRadius: 999, overflow: "hidden", paddingHorizontal: 9, paddingVertical: 3, fontFamily: rf.bold, fontSize: 12.5, color: rd.ink },
  chev: { fontFamily: rf.regular, fontSize: 18, color: rd.muted },
  stepCard: { position: "absolute", left: 16, right: 16, backgroundColor: rd.white, borderRadius: 18, paddingTop: 16, paddingHorizontal: 16, paddingBottom: 12, ...shadow },
  peek: { position: "absolute", right: 8, top: -58, width: 84, height: 84 },
  progress: { flexDirection: "row", alignItems: "center", gap: 10 },
  dots: { flexDirection: "row", gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: DOT_OFF },
  dotOn: { width: 18, backgroundColor: rd.green },
  count: { fontFamily: rf.semi, fontSize: 12, color: "#8a8f85" },
  title: { fontFamily: rf.display, fontSize: 20, color: rd.ink, marginTop: 10, paddingRight: 60 },
  body: { fontFamily: rf.regular, fontSize: 14.5, lineHeight: 21, color: rd.ink2 },
  tabChips: { flexDirection: "row", gap: 4, marginTop: 10 },
  tabChip: { flex: 1, textAlign: "center", backgroundColor: rd.lineSoft, borderRadius: 6, overflow: "hidden", paddingVertical: 5, fontFamily: rf.bold, fontSize: 11.5, color: rd.ink },
  buttons: { flexDirection: "row", alignItems: "center", marginTop: 12 },
  skip: { fontFamily: rf.semi, fontSize: 14, color: "#8a8f85" },
  back: { paddingVertical: 10, paddingHorizontal: 14 },
  backText: { fontFamily: rf.bold, fontSize: 14.5, color: rd.ink2 },
  next: { backgroundColor: rd.green, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 18 },
  nextText: { fontFamily: rf.bold, fontSize: 14.5, color: rd.white },
  pressed: { opacity: 0.8 },
});
