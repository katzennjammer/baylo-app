import * as SecureStore from "expo-secure-store";
import { useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Path } from "react-native-svg";

import { withTimeout } from "../api/timeout";
import { MASCOT } from "../media/mascots";
import { rd, rf } from "../theme/redesign";
import { CHIGGY, MINT, MINT_INK, PAPER, PAPER_INK2, PaperDots, StickerBadge, Ticket } from "./paper-kit";
import { Tappable } from "./Tappable";

/**
 * THE THREE INTRO PAGES (style C, john, 2 Dec 2026).
 *
 * What Baylo is, why brackets keep swaps fair, and Safe Hubs with swap codes,
 * each on Chiggy's sticker badge. Shown once, to someone signed out, before the
 * sign-in screen; Skip and "Get started" both go to sign in. The opening film
 * (intro.tsx) still plays first on a new tier.
 */

const SEEN_KEY = "baylo.introPagesSeen";

let cached: boolean | null = null;

/** Whether the pages still need showing. Read failures count as seen: never block sign-in. */
export async function introPagesNeeded(): Promise<boolean> {
  if (cached !== null) return !cached;
  try {
    const seen = await withTimeout(SecureStore.getItemAsync(SEEN_KEY), 800, "Reading the intro pages record");
    cached = seen === "1";
  } catch {
    cached = true;
  }
  return !cached;
}

export function markIntroPagesSeen(): void {
  cached = true;
  void SecureStore.setItemAsync(SEEN_KEY, "1").catch(() => undefined);
}

type Page = { head: string[]; sub: string; button: string; art: "wave" | "brackets" | "hub" };

const PAGES: Page[] = [
  {
    head: ["Trade what you don't use for what you ", "need"],
    sub: "No money needed. Swap things of about the same value at a Safe Hub near you.",
    button: "Let's start",
    art: "wave",
  },
  {
    head: ["Every item gets a ", "bracket"],
    sub: "Baylo looks at your photo and suggests a value. You swap within one bracket, so every trade stays fair.",
    button: "Next",
    art: "brackets",
  },
  {
    head: ["Meet at a ", "Safe Hub", ", swap codes"],
    sub: "Pick a mall, barangay hall or police station. Read your codes out loud, and you both earn points.",
    button: "Get started",
    art: "hub",
  },
];

function Bubble({ label, big, style }: { label: string; big?: boolean; style: object }) {
  const size = big ? 64 : 54;
  return (
    <View style={[s.bubble, { width: size, height: size, borderRadius: size / 2, backgroundColor: big ? MINT : "#fff" }, style]}>
      <View style={[s.bubbleStitch, { borderRadius: size / 2 - 7 }]} />
      <Text style={{ fontFamily: rf.display, fontSize: big ? 22 : 18, color: big ? MINT_INK : PAPER_INK2 }}>{label}</Text>
    </View>
  );
}

function Codes() {
  return (
    <View style={{ position: "absolute", left: 0, right: 0, bottom: -4, flexDirection: "row", justifyContent: "center", gap: 7 }}>
      {["4", "8", "1", "7"].map((d, i) => (
        <View key={i} style={[s.code, { transform: [{ rotate: i % 2 ? "3deg" : "-3deg" }] }]}>
          <Text style={{ fontFamily: rf.display, fontSize: 26, color: rd.ink }}>{d}</Text>
        </View>
      ))}
    </View>
  );
}

function Art({ kind }: { kind: Page["art"] }) {
  if (kind === "wave") return <StickerBadge source={CHIGGY.wave} size={230} />;
  if (kind === "brackets") {
    return (
      <StickerBadge
        source={CHIGGY.point}
        size={230}
        extra={
          <>
            <Bubble label="B1" style={{ left: -18, top: 40, transform: [{ rotate: "-14deg" }] }} />
            <Bubble label="B2" big style={{ right: -22, top: 20, transform: [{ rotate: "10deg" }] }} />
            <Bubble label="B3" style={{ right: -10, bottom: 10, transform: [{ rotate: "-6deg" }] }} />
          </>
        }
      />
    );
  }
  return (
    <StickerBadge
      source={MASCOT.celebrate}
      size={230}
      extra={
        <>
          <View style={[s.bubble, { width: 54, height: 54, borderRadius: 27, left: -16, top: 30, transform: [{ rotate: "-10deg" }] }]}>
            <Svg width={26} height={26} viewBox="0 0 24 24">
              <Path d="M12 22s7-7 7-12a7 7 0 0 0-14 0c0 5 7 12 7 12Z" fill={rd.red} />
              <Circle cx={12} cy={10} r={2.6} fill="#fff" />
            </Svg>
          </View>
          <Codes />
        </>
      }
    />
  );
}

function LeafDots({ on }: { on: number }) {
  return (
    <View style={{ flexDirection: "row", gap: 8, justifyContent: "center", marginTop: 22 }}>
      {PAGES.map((_, i) => (
        <View
          key={i}
          style={{
            width: i === on ? 22 : 10,
            height: 10,
            borderTopRightRadius: 10,
            borderBottomLeftRadius: 10,
            backgroundColor: i === on ? rd.green : "#cfd8c9",
            transform: [{ rotate: "-10deg" }],
          }}
        />
      ))}
    </View>
  );
}

export function IntroPages({ onDone }: { onDone: () => void }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState(0);
  const scroller = useRef<ScrollView>(null);

  const finish = () => {
    markIntroPagesSeen();
    onDone();
  };
  const next = () => {
    if (page >= PAGES.length - 1) return finish();
    scroller.current?.scrollTo({ x: (page + 1) * width, animated: true });
    setPage(page + 1);
  };
  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setPage(Math.round(e.nativeEvent.contentOffset.x / width));
  };

  return (
    <View style={{ flex: 1, backgroundColor: PAPER }}>
      <PaperDots />
      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScrollEnd}
        style={{ flex: 1 }}
      >
        {PAGES.map((p, i) => {
          const parts = p.head;
          return (
            <View key={i} style={{ width, paddingTop: insets.top + 72, alignItems: "center" }} accessibilityLabel={parts.join("")}>
              <Art kind={p.art} />
              <Text style={s.head}>
                {parts.map((t, k) =>
                  k === 1 ? (
                    <Text key={k} style={{ backgroundColor: "#ffe27a" }}>
                      {t}
                    </Text>
                  ) : (
                    t
                  ),
                )}
              </Text>
              <Text style={s.sub}>{p.sub}</Text>
              <LeafDots on={i} />
            </View>
          );
        })}
      </ScrollView>

      <Tappable
        onPress={finish}
        accessibilityRole="button"
        accessibilityLabel="Skip the intro"
        hitSlop={10}
        style={[s.skip, { top: insets.top + 14 }]}
      >
        <View style={s.skipHole} />
        <Text style={{ fontFamily: rf.bold, fontSize: 13, color: rd.ink }}>Skip</Text>
      </Tappable>

      <View style={{ paddingHorizontal: 22, paddingTop: 16, paddingBottom: insets.bottom + 30 }}>
        <Ticket label={`${PAGES[page].button} ›`} onPress={next} accessibilityLabel={PAGES[page].button} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  head: { fontFamily: rf.display, fontSize: 28, lineHeight: 32, color: rd.ink, textAlign: "center", marginTop: 22, marginHorizontal: 28 },
  sub: { fontFamily: rf.regular, fontSize: 14, lineHeight: 20, color: rd.ink2, textAlign: "center", marginTop: 10, marginHorizontal: 34 },
  bubble: {
    position: "absolute",
    backgroundColor: "#fff",
    borderWidth: 3,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  bubbleStitch: { position: "absolute", left: 4, top: 4, right: 4, bottom: 4, borderWidth: 2, borderStyle: "dashed", borderColor: "#d9cfb8" },
  code: {
    width: 40,
    height: 48,
    borderRadius: 8,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#d9cfb8",
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  skip: {
    position: "absolute",
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#fffdf6",
    paddingLeft: 10,
    paddingRight: 12,
    paddingVertical: 6,
    borderRadius: 4,
    transform: [{ rotate: "4deg" }],
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  skipHole: { width: 5, height: 5, borderRadius: 3, backgroundColor: "#d8cfba" },
});
