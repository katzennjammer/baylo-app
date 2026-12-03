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
import { Sticker } from "../home/Scrapbook";
import { Stamp, Ticket } from "../paper-kit";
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
/** Chiggy waving, cut close (the Home band's sticker). */
const WAVING = require("../../../assets/mascots/Chiggy_waving_cut.png");
/** The pointing poses, for the step cards. */
const POSE = {
  up: require("../../../assets/mascots/Tour_duck_pointing_up.webp"),
  down: require("../../../assets/mascots/Tour_duck_pointing_down.webp"),
} as const;
/** The paper the cards are cut from. */
const CARD = "#fffdf6";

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
          <View style={[s.bigCard, { paddingTop: 66, transform: [{ rotate: "-1.5deg" }] }]}>
            <View style={[s.tape, { backgroundColor: TAPE.pink }]} />
            <Sticker source={WAVING} width={110} height={143} style={s.bigChiggy} />
            <Sparkles />
            <MarkedTitle title={step.title} word="Chiggy" />
            <Text style={[s.body, { textAlign: "center", marginTop: 6, fontSize: 15 }]}>{step.body}</Text>
            <Ticket label="Show me around" onPress={nextTourStep} cutFrom={CARD} style={{ marginTop: 18 }} />
            <Tappable onPress={finish} accessibilityRole="button" style={s.later} pressedStyle={s.pressed}>
              <Text style={s.laterText}>Maybe later</Text>
            </Tappable>
          </View>
        </View>
      ) : last ? (
        // Board TourDone: three first steps.
        <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, s.centre]}>
          <View style={[s.bigCard, { paddingTop: 22, paddingHorizontal: 18, paddingBottom: 16, transform: [{ rotate: "1deg" }] }]}>
            <View style={[s.tape, { backgroundColor: TAPE.blue }]} />
            <Image source={MASCOT.celebrateTrimmed} contentFit="contain" style={[s.doneChiggy]} accessible={false} />
            <Sparkles />
            <MarkedTitle title={step.title} word="set" size={23} />
            <Text style={[s.body, { textAlign: "center", marginTop: 4 }]}>{step.body}</Text>
            <View style={s.choices}>
              <Choice label="Post your first item" badge={reward ? `+${reward}` : null} onPress={() => go("/post-item")} />
              <Choice label="Browse the Market" onPress={() => go("/marketplace")} />
              <Choice label="See today's quests" onPress={() => go("/quests")} />
            </View>
            <Ticket label="Done" tone="green" onPress={finish} cutFrom={CARD} style={{ marginTop: 14 }} />
          </View>
        </View>
      ) : (
        // Boards TourSearch, TourTabs, TourPost, TourPoints.
        <View
          onLayout={(e) => setCardHeight(e.nativeEvent.layout.height)}
          style={[s.stepCard, hole ? cardPos : { top: Math.round(win.height * 0.3) }]}
        >
          <View style={[s.tape, { backgroundColor: TAPE.mint }]} />
          <Image source={step.pose === "up" || step.pose === "down" ? POSE[step.pose] : WAVING} contentFit="contain" style={s.peek} accessible={false} />
          <View style={s.progress}>
            <Dots index={index} />
            <Stamp label={`${index + 1} OF ${TOUR_STEPS.length}`} rotate={-4} />
          </View>
          <Text style={s.title} accessibilityRole="header">{step.title}</Text>
          <Text style={[s.body, { marginTop: 4 }]}>{step.body}</Text>
          {step.id === "tabs" ? (
            <View style={s.tabChips}>
              {["Home", "Market", "Trades", "Quests", "Profile"].map((t) => (
                <Text key={t} style={s.tabChip}>{t}</Text>
              ))}
            </View>
          ) : null}
          <View style={s.buttons}>
            <Tappable onPress={finish} accessibilityRole="button" hitSlop={8} pressedStyle={s.pressed}>
              <Text style={s.skip}>Skip tour</Text>
            </Tappable>
            <View style={{ flex: 1 }} />
            <Ticket label="Back" tone="white" onPress={prevTourStep} height={38} cutFrom={CARD} style={{ paddingHorizontal: 20 }} textStyle={{ fontSize: 14.5 }} />
            <Ticket label="Next" onPress={nextTourStep} height={38} cutFrom={CARD} style={{ paddingHorizontal: 22, marginLeft: 8 }} textStyle={{ fontSize: 14.5 }} />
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

const TAPE = { pink: "rgba(246,170,190,0.85)", mint: "rgba(150,205,160,0.85)", blue: "rgba(160,190,235,0.85)" } as const;

/** The title with one word under a yellow highlighter stroke, centred. */
function MarkedTitle({ title, word, size = 24 }: { title: string; word: string; size?: number }) {
  const at = title.indexOf(word);
  const style = [s.bigTitle, { fontSize: size, marginTop: 0 }];
  if (at < 0) return <Text style={[style, { marginTop: 4 }]} accessibilityRole="header">{title}</Text>;
  return (
    <View style={s.marked} accessible accessibilityRole="header" accessibilityLabel={title}>
      <Text style={style}>{title.slice(0, at)}</Text>
      <View>
        <View style={s.marker} />
        <Text style={style}>{word}</Text>
      </View>
      <Text style={style}>{title.slice(at + word.length)}</Text>
    </View>
  );
}

/** Three yellow four-point sparkles around a big card's Chiggy. */
function Sparkles() {
  const d = "M12 1 C12.8 8 16 11.2 23 12 C16 12.8 12.8 16 12 23 C11.2 16 8 12.8 1 12 C8 11.2 11.2 8 12 1 Z";
  return (
    <>
      {[{ left: 30, top: -40, size: 18 }, { right: 36, top: -64, size: 13 }, { right: 22, top: -12, size: 10 }].map(({ size, ...at }, i) => (
        <Svg key={i} width={size} height={size} viewBox="0 0 24 24" style={[{ position: "absolute", zIndex: 4 }, at]} pointerEvents="none">
          <Path d={d} fill="#f6d35a" />
        </Svg>
      ))}
    </>
  );
}

const shadow = { shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 15, shadowOffset: { width: 0, height: 12 }, elevation: 14 };

const s = StyleSheet.create({
  outline: { position: "absolute", borderWidth: 2.5, borderStyle: "dashed", borderColor: rd.white },
  halo: { position: "absolute", borderWidth: 2, borderColor: "rgba(255,255,255,0.45)" },
  // A little above centre, as the boards place the welcome and done cards
  // (design gap closed 30 Nov 2026).
  centre: { justifyContent: "center", paddingHorizontal: 20, paddingBottom: 96 },
  bigCard: { backgroundColor: CARD, borderRadius: 3, paddingHorizontal: 20, paddingBottom: 18, alignItems: "stretch", ...shadow },
  // The tape sits at the card's top-left corner, clear of Chiggy standing
  // in the middle (round 3, john: it was taped across him).
  tape: { position: "absolute", top: -8, left: 18, width: 56, height: 17, transform: [{ rotate: "-8deg" }], zIndex: 3 },
  bigChiggy: { position: "absolute", top: -96, left: "50%", marginLeft: -55, transform: [{ rotate: "-4deg" }], zIndex: 4, elevation: 16 },
  marked: { flexDirection: "row", justifyContent: "center", alignItems: "flex-end", flexWrap: "wrap" },
  marker: { position: "absolute", left: -2, right: -2, bottom: 3, height: "40%", backgroundColor: "#ffe27a" },
  doneChiggy: { width: 130, height: 130, alignSelf: "center", marginTop: -86, zIndex: 4, elevation: 16 },
  bigTitle: { fontFamily: rf.display, fontSize: 24, color: rd.ink, textAlign: "center", marginTop: 4 },
  later: { marginTop: 6, paddingVertical: 10, alignItems: "center" },
  laterText: { fontFamily: rf.semi, fontSize: 14.5, color: rd.muted },
  choices: { gap: 8, marginTop: 16 },
  choice: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1.5, borderStyle: "dashed", borderColor: "#d9cfb8", backgroundColor: rd.white, borderRadius: 10, padding: 12 },
  choiceText: { flex: 1, fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  badge: { backgroundColor: "#c8361d", borderRadius: 999, overflow: "hidden", paddingHorizontal: 9, paddingVertical: 3, fontFamily: rf.bold, fontSize: 12.5, color: rd.white },
  chev: { fontFamily: rf.regular, fontSize: 18, color: rd.muted },
  stepCard: { position: "absolute", left: 14, right: 14, backgroundColor: CARD, borderRadius: 3, paddingTop: 18, paddingHorizontal: 16, paddingBottom: 12, transform: [{ rotate: "-1deg" }], ...shadow },
  peek: { position: "absolute", right: 8, top: -62, width: 90, height: 90, transform: [{ rotate: "4deg" }] },
  progress: { flexDirection: "row", alignItems: "center", gap: 10 },
  dots: { flexDirection: "row", gap: 5 },
  // Leaf-shaped, as the intro's page dots.
  dot: { width: 9, height: 9, borderTopRightRadius: 9, borderBottomLeftRadius: 9, backgroundColor: DOT_OFF, transform: [{ rotate: "-10deg" }] },
  dotOn: { width: 20, backgroundColor: "#0f6a24" },
  title: { fontFamily: rf.display, fontSize: 20, color: rd.ink, marginTop: 10, paddingRight: 60 },
  body: { fontFamily: rf.regular, fontSize: 14.5, lineHeight: 21, color: rd.ink2 },
  tabChips: { flexDirection: "row", gap: 4, marginTop: 10 },
  tabChip: { flex: 1, textAlign: "center", backgroundColor: rd.white, borderWidth: 1.5, borderStyle: "dashed", borderColor: "#cfc6b3", borderRadius: 6, overflow: "hidden", paddingVertical: 4, fontFamily: rf.bold, fontSize: 11, color: rd.ink },
  buttons: { flexDirection: "row", alignItems: "center", marginTop: 12 },
  skip: { fontFamily: rf.semi, fontSize: 14, color: "#8a8f85" },
  pressed: { opacity: 0.8 },
});
