import { Image } from "expo-image";
import type { ReactNode } from "react";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Svg, { Path } from "react-native-svg";

import { useHome } from "../../api/home";
import { MASCOT } from "../../media/mascots";
import { rd, rf } from "../../theme/redesign";
import { useMascotMotion } from "../home-redesign/HeroBanner";

/**
 * THE HOME HEADER (30 Nov 2026, the "soft wave" pick on the live mockup).
 *
 * A full-width green band at the top of Home: the date, a big greeting, your
 * points in yellow, and Chiggy waving on the right. The wave is the
 * transparent animated WebP (Duck_wave.webp), not the old banner's MP4: the
 * MP4 carries its own green backdrop, which showed as a box on the phone. It
 * animates only while Home is focused and the app is in front, and never
 * under reduced motion or power saving, where the still Chiggy stands in. The
 * bottom edge is a soft wave into the page.
 *
 * No buttons: Market is in the dock and Quests is in the top bar.
 *
 * Design H3 (john, 30 Nov 2026): the stories row lives inside the band, under
 * the greeting (passed as children). Chiggy is smaller and stands beside the
 * greeting, so its feet stay clear of the story circles.
 */

const BAND = "#25603f";
const WAVE_H = 40;

/** Morning before noon, afternoon before six, evening after. */
function greeting(now: Date): string {
  const h = now.getHours();
  return h < 12 ? "Morning" : h < 18 ? "Afternoon" : "Evening";
}

export function HomeHeader({ children }: { children?: ReactNode }) {
  const { viewer, acting } = useHome();
  const { width } = useWindowDimensions();
  const { focused, foreground, reduceMotion, powerSaver } = useMascotMotion();

  const now = new Date();
  const date = now
    .toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })
    .replace(",", " ·")
    .toUpperCase();
  const name = (acting?.name ?? viewer?.name ?? "").trim();
  const first = acting ? acting.name : name.split(/\s+/)[0];
  const points = acting ? acting.leaves : viewer?.leaves;

  const animate = focused && foreground && reduceMotion === false && powerSaver === false;
  // Beside the greeting, clear of the stories under it (design H3).
  const duck = Math.min(124, Math.round(width * 0.31));

  return (
    <View style={s.band}>
      <View style={[s.text, { paddingRight: duck - 18 }]}>
        <Text style={s.date}>{date}</Text>
        <Text style={s.hello} numberOfLines={2} accessibilityRole="header">
          {first ? `${greeting(now)}, ${first}` : greeting(now)}
        </Text>
        {points !== undefined ? (
          <Text style={s.points}>
            You've got <Text style={s.pointsNum}>{points.toLocaleString()}</Text> points ready for your next trade
          </Text>
        ) : null}
      </View>

      {children ? <View style={s.stories}>{children}</View> : null}

      <View style={[s.duck, { width: duck, height: duck }]} pointerEvents="none">
        <Image
          source={animate ? MASCOT.waveWebp : MASCOT.celebrateTrimmed}
          contentFit="contain"
          style={StyleSheet.absoluteFill}
          accessible={false}
        />
      </View>

      <Svg
        width={width}
        height={WAVE_H}
        viewBox="0 0 370 44"
        preserveAspectRatio="none"
        style={s.wave}
        pointerEvents="none"
      >
        <Path d="M0 0 Q90 40 185 22 T370 40 V44 H0 Z" fill={rd.white} />
      </Svg>
    </View>
  );
}

const s = StyleSheet.create({
  band: { backgroundColor: BAND, paddingTop: 22, paddingHorizontal: 20, paddingBottom: WAVE_H + 6, overflow: "hidden" },
  text: { zIndex: 1 },
  date: { fontFamily: rf.bold, fontSize: 11.5, letterSpacing: 1.6, color: "#b9d7bf" },
  hello: { fontFamily: rf.display, fontSize: 28, lineHeight: 31, color: rd.white, marginTop: 6, marginBottom: 6 },
  points: { fontFamily: rf.regular, fontSize: 14, lineHeight: 20, color: "#dce9de" },
  pointsNum: { fontFamily: rf.bold, fontSize: 16, color: rd.yellow },
  duck: { position: "absolute", right: 4, top: 6 },
  stories: { marginTop: 14, marginHorizontal: -20, zIndex: 1 },
  wave: { position: "absolute", left: 0, bottom: -1 },
});
