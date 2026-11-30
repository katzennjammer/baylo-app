import { Image } from "expo-image";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Svg, { Path } from "react-native-svg";

import { useHome } from "../../api/home";
import { MASCOT } from "../../media/mascots";
import { videoKit } from "../../media/video-kit";
import { VideoFallback } from "../../media/VideoFallback";
import { rd, rf } from "../../theme/redesign";
import { color } from "../../theme/tokens";
import { useMascotMotion, WaveVideo } from "../home-redesign/HeroBanner";

/**
 * THE HOME HEADER (30 Nov 2026, the "soft wave" pick on the live mockup).
 *
 * A full-width green band at the top of Home: the date, a big greeting, your
 * points in yellow, and Chiggy waving on the right -- the same wave video the
 * old Home banner played (HeroBanner), with the same rules: it plays only
 * while Home is focused and the app is in front, and never under reduced
 * motion or power saving, where the still celebrating Chiggy stands in. The
 * bottom edge is a soft wave into the page.
 *
 * No buttons: Market is in the dock and Quests is in the top bar.
 *
 * The band's green is sampled from the video's own backdrop, so Chiggy's
 * square sits in it without a visible edge.
 */

/** The wave video's backdrop, sampled from its frames. */
const BAND = "#25603f";
const WAVE_H = 40;

/** Morning before noon, afternoon before six, evening after. */
function greeting(now: Date): string {
  const h = now.getHours();
  return h < 12 ? "Morning" : h < 18 ? "Afternoon" : "Evening";
}

export function HomeHeader() {
  const { viewer, acting } = useHome();
  const { width } = useWindowDimensions();
  const { focused, foreground, reduceMotion, powerSaver } = useMascotMotion();
  const [videoFailed, setVideoFailed] = useState(false);
  const failVideo = useCallback(() => setVideoFailed(true), []);

  const now = new Date();
  const date = now
    .toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })
    .replace(",", " ·")
    .toUpperCase();
  const name = (acting?.name ?? viewer?.name ?? "").trim();
  const first = acting ? acting.name : name.split(/\s+/)[0];
  const points = acting ? acting.leaves : viewer?.leaves;

  const videoOn = reduceMotion === false && powerSaver === false && !videoFailed && !!videoKit;
  const stillOn = !videoOn && (videoFailed || reduceMotion === true || powerSaver === true || !videoKit);
  const duck = Math.min(150, Math.round(width * 0.38));

  return (
    <View style={s.band}>
      <View style={[s.text, { paddingRight: duck - 12 }]}>
        <Text style={s.date}>{date}</Text>
        <Text style={s.hello} numberOfLines={2} accessibilityRole="header">
          {first ? `${greeting(now)},\n${first}` : greeting(now)}
        </Text>
        {points !== undefined ? (
          <Text style={s.points}>
            You've got <Text style={s.pointsNum}>{points.toLocaleString()}</Text> points ready for your next trade
          </Text>
        ) : null}
      </View>

      <View style={[s.duck, { width: duck, height: duck }]} pointerEvents="none">
        {videoOn ? (
          <VideoFallback what="Home header mascot video" fallback={<Still />}>
            <WaveVideo focused={focused && foreground} onFailure={failVideo} />
          </VideoFallback>
        ) : stillOn ? (
          <Still />
        ) : null}
      </View>

      <Svg
        width={width}
        height={WAVE_H}
        viewBox="0 0 370 44"
        preserveAspectRatio="none"
        style={s.wave}
        pointerEvents="none"
      >
        <Path d="M0 0 Q90 40 185 22 T370 40 V44 H0 Z" fill={color.surface} />
      </Svg>
    </View>
  );
}

function Still() {
  return <Image source={MASCOT.celebrateTrimmed} contentFit="contain" style={StyleSheet.absoluteFill} accessible={false} />;
}

const s = StyleSheet.create({
  band: { backgroundColor: BAND, paddingTop: 16, paddingHorizontal: 20, paddingBottom: WAVE_H + 14, overflow: "hidden" },
  text: { zIndex: 1 },
  date: { fontFamily: rf.bold, fontSize: 11.5, letterSpacing: 1.6, color: "#b9d7bf" },
  hello: { fontFamily: rf.display, fontSize: 34, lineHeight: 36, color: rd.white, marginTop: 8, marginBottom: 10 },
  points: { fontFamily: rf.regular, fontSize: 14, lineHeight: 20, color: "#dce9de" },
  pointsNum: { fontFamily: rf.bold, fontSize: 16, color: rd.yellow },
  duck: { position: "absolute", right: 0, bottom: WAVE_H - 6, overflow: "hidden" },
  wave: { position: "absolute", left: 0, bottom: -1 },
});
