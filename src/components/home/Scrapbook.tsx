import { Image } from "expo-image";
import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet, Text, View, useWindowDimensions, type ImageSourcePropType } from "react-native";
import Svg, { Circle, Defs, Path, Pattern, Rect } from "react-native-svg";

import { useBrowse } from "../../api/browse";
import { useHome } from "../../api/home";
import type { Item } from "../../api/types";
import { useListingPlace } from "../../lib/listing-distance";
import { marketplaceWithFilters } from "../../lib/marketplace-link";
import { sizedImage } from "../../media/image-url";
import { MASCOT } from "../../media/mascots";
import { rd, rf } from "../../theme/redesign";
import { useClosing } from "../market/food";
import { RdClock } from "../market/glyphs";
import { Tappable } from "../Tappable";

/**
 * THE SCRAPBOOK HOME (design "Scrapbook", john, 1 Dec 2026).
 *
 * Board: "Home: scrapbook and six more paper ideas", option 1, and "Scrapbook
 * Home with lots of listings", option A (the stack). Every number below is read
 * off that board, which is drawn for a 360 px phone; the Going fast board scales
 * with the screen so the polaroids keep their places on a wider one.
 *
 * Only the space between the top bar and the feed is new. The top bar, the
 * dock, the feed card, the Stories ring sizes and the Going fast heading are
 * the existing ones.
 */

export const PAPER = "#fbf7ee";
/** The board's waving Chiggy: a still frame, not the animated Duck_wave. */
const WAVING = require("../../../assets/mascots/Tour_duck_waving.webp");
const DOT = "#e3dccb";
const HAND = "#c8361d";
const TAPES = ["rgba(246,211,90,0.72)", "rgba(246,170,190,0.72)", "rgba(150,205,160,0.72)", "rgba(160,190,235,0.72)"];

/** The dotted journal paper. Sits behind the whole feed, fixed, so it costs one view. */
export function PaperDots() {
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: PAPER }]} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id="dots" width={18} height={18} patternUnits="userSpaceOnUse">
            <Circle cx={9} cy={9} r={1.2} fill={DOT} />
          </Pattern>
        </Defs>
        <Rect x={0} y={0} width="100%" height="100%" fill="url(#dots)" />
      </Svg>
    </View>
  );
}

/**
 * A die-cut sticker: the picture with a white outline and a soft shadow.
 * React Native has no outline-following shadow, so the outline is the same
 * picture tinted white and nudged 2 px each way, and the shadow is one tinted
 * dark and dropped 4 px.
 */
export function Sticker({ source, width, height, style }: { source: ImageSourcePropType; width: number; height: number; style?: object }) {
  const box = { width, height };
  const OFF = [
    [2, 0], [-2, 0], [0, 2], [0, -2], [1.5, 1.5], [-1.5, 1.5], [1.5, -1.5], [-1.5, -1.5],
  ];
  return (
    <View style={[box, style]} pointerEvents="none">
      <Image source={source} contentFit="contain" tintColor="rgba(0,0,0,0.14)" style={[StyleSheet.absoluteFill, { transform: [{ translateY: 4 }] }]} accessible={false} />
      {OFF.map(([x, y], i) => (
        <Image key={i} source={source} contentFit="contain" tintColor="#ffffff" style={[StyleSheet.absoluteFill, { transform: [{ translateX: x }, { translateY: y }] }]} accessible={false} />
      ))}
      <Image source={source} contentFit="contain" style={StyleSheet.absoluteFill} accessible={false} />
    </View>
  );
}

function greeting(now: Date): string {
  const h = now.getHours();
  return h < 12 ? "Morning" : h < 18 ? "Afternoon" : "Evening";
}

/** Date, greeting with the name highlighted, the points chip, and Chiggy with the leaf. */
export function ScrapbookTop({ children }: { children?: ReactNode }) {
  const { viewer, acting } = useHome();
  const now = new Date();
  const date = now
    .toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })
    .replace(",", " ·")
    .toUpperCase();
  const name = (acting?.name ?? viewer?.name ?? "").trim();
  const first = acting ? acting.name : name.split(/\s+/)[0];
  const points = acting ? acting.leaves : viewer?.leaves;

  // Board 1 (3 Dec 2026): a green gingham band with a wave, Chiggy waving.
  // Round 2 (john, 3 Dec 2026), matched to the board: the waving Chiggy,
  // smaller so his feet show; a gold underline on the name; points in a
  // rounded yellow pill; the dashed stitch line and yellow sparkles.
  return (
    <View>
      <View style={s.hero}>
        <Gingham />
        <Sparkle size={16} style={{ position: "absolute", left: 150, top: 14 }} />
        <Sparkle size={11} style={{ position: "absolute", left: 196, top: 88 }} />
        <View style={s.stitch} />
        <View style={s.top}>
          <Text style={s.date}>{date}</Text>
          <Text style={s.hello} accessibilityRole="header" accessibilityLabel={first ? `${greeting(now)}, ${first}` : greeting(now)}>
            {first ? `${greeting(now)},` : greeting(now)}
          </Text>
          {first ? (
            <View style={s.nameWrap} importantForAccessibility="no-hide-descendants">
              <View style={s.nameLine} />
              <Text style={s.hello} numberOfLines={1}>{first}</Text>
            </View>
          ) : null}
          {points !== undefined ? (
            <View style={s.pointsWrap} accessible accessibilityLabel={`You've got ${points.toLocaleString()} points ready for your next trade`}>
              <View style={s.pointsRow}>
                <Text style={s.points}>{"You've got "}</Text>
                <View style={s.chip}>
                  <Text style={s.chipText}>{`${points.toLocaleString()} points`}</Text>
                </View>
              </View>
              <Text style={s.points}>ready for your next trade</Text>
            </View>
          ) : null}
        </View>
        <Sticker source={WAVING} width={88} height={114} style={s.chiggy} />
        <Svg width="100%" height={30} viewBox="0 0 360 30" preserveAspectRatio="none" style={s.wave}>
          <Path d="M0 8 C60 26 120 26 180 14 C240 2 300 2 360 16 L360 30 L0 30 Z" fill="#9fd3a8" />
          <Path d="M0 16 C60 32 120 32 180 22 C240 12 300 12 360 24 L360 30 L0 30 Z" fill={PAPER} />
        </Svg>
      </View>
      {children}
    </View>
  );
}

/** Green gingham: two washes of white stripes crossing on the brand green. */
export function Gingham() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id="gingham" width={28} height={28} patternUnits="userSpaceOnUse">
            <Rect x={0} y={0} width={28} height={28} fill="#1f6b3a" />
            <Rect x={0} y={0} width={14} height={28} fill="rgba(255,255,255,0.10)" />
            <Rect x={0} y={0} width={28} height={14} fill="rgba(255,255,255,0.10)" />
          </Pattern>
        </Defs>
        <Rect x={0} y={0} width="100%" height="100%" fill="url(#gingham)" />
      </Svg>
    </View>
  );
}

/** A small yellow four-point sparkle for the gingham band. */
export function Sparkle({ size, style }: { size: number; style?: object }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" style={style} pointerEvents="none">
      <Path d="M12 1 C12.8 8 16 11.2 23 12 C16 12.8 12.8 16 12 23 C11.2 16 8 12.8 1 12 C8 11.2 11.2 8 12 1 Z" fill="#f6d35a" />
    </Svg>
  );
}

/** The heading the old rail used, word for word in style. */
function Heading({ onSeeAll }: { onSeeAll?: () => void }) {
  return (
    <View style={s.head}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.h2} accessibilityRole="header">Going fast</Text>
        <Text style={s.h2Sub}>Listings that close soon</Text>
      </View>
      {onSeeAll ? (
        <Tappable onPress={onSeeAll} accessibilityRole="link" hitSlop={8}>
          <Text style={s.link}>See all</Text>
        </Tappable>
      ) : null}
    </View>
  );
}

function HandNote({ children }: { children: string }) {
  return (
    <View style={s.hand}>
      <Text style={s.handText}>{children}</Text>
      <Svg width={40} height={22} viewBox="0 0 44 26">
        <Path d="M2 6 C16 2 30 6 36 20" fill="none" stroke={HAND} strokeWidth={2.2} strokeLinecap="round" />
        <Path d="M30 18 L36 21 L39 14" fill="none" stroke={HAND} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

function Tape({ color, rotate = -4, style }: { color: string; rotate?: number; style?: object }) {
  return <View style={[s.tape, { backgroundColor: color, transform: [{ rotate: `${rotate}deg` }] }, style]} pointerEvents="none" />;
}

/** The time pill, exactly the rail's: red under an hour, yellow otherwise. */
function TimePill({ item }: { item: Item }) {
  const closing = useClosing(item.perishable);
  if (closing.ended) return null;
  const left = closing.label.replace(/^Closes in /, "").replace(/ h$/, "h");
  return (
    <View style={[s.pill, !closing.urgent && s.pillCalm]}>
      <RdClock size={12} color={closing.urgent ? rd.white : rd.ink} />
      <Text style={[s.pillText, !closing.urgent && { color: rd.ink }]}>{left}</Text>
    </View>
  );
}

type Spot = { left: number; top: number; rotate: number; width: number; photo: number };

function Polaroid({ item, spot, k, tape, onPress, big }: { item: Item; spot: Spot; k: number; tape: string; onPress: () => void; big?: boolean }) {
  const area = useListingPlace(item);
  const closing = useClosing(item.perishable);
  const cover = item.images[0];
  return (
    <Tappable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}. ${closing.label}.`}
      pressedStyle={{ opacity: 0.9 }}
      style={[s.pol, { left: spot.left * k, top: spot.top * k, width: spot.width * k, transform: [{ rotate: `${spot.rotate}deg` }] }]}
    >
      <View style={[s.polPhoto, { height: spot.photo * k }]}>
        {cover ? <Image source={{ uri: sizedImage(cover, "card") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
        <TimePill item={item} />
      </View>
      <Text style={[s.polTitle, big && { fontSize: 15 }]} numberOfLines={1}>{item.title}</Text>
      {area ? <Text style={s.polMeta} numberOfLines={1}>{area}</Text> : null}
      <Tape color={tape} style={s.polTape} />
    </Tappable>
  );
}

function Stack({ rest, more, k, onPress }: { rest: Item[]; more: string; k: number; onPress: () => void }) {
  const thumbs = rest.slice(0, 4);
  return (
    <Tappable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${more} closing soon. See all`}
      pressedStyle={{ opacity: 0.9 }}
      style={[s.stack, { left: 186 * k, top: 214 * k, width: 150 * k, height: 170 * k }]}
    >
      <View style={[s.stackCard, { transform: [{ translateX: 6 }, { translateY: 2 }, { rotate: "8deg" }] }]} />
      <View style={[s.stackCard, { transform: [{ translateX: -4 }, { translateY: 4 }, { rotate: "-6deg" }] }]} />
      <View style={[s.stackCard, s.stackFront]}>
        <View style={[s.thumbs, { height: 100 * k }]}>
          {thumbs.map((it) => (
            <View key={it.id} style={[s.thumb, thumbs.length === 1 && { width: "100%", height: "100%" }]}>
              {it.images[0] ? <Image source={{ uri: sizedImage(it.images[0], "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
            </View>
          ))}
        </View>
        <Text style={s.more} numberOfLines={1}>{more}</Text>
        <Text style={s.polMeta}>closing soon</Text>
        <Tape color={TAPES[3]} rotate={3} style={s.polTape} />
      </View>
      <Text style={s.stackNote}>tap to see all</Text>
    </Tappable>
  );
}

/** Spots on the 344 px board (the 360 phone less 8 a side), by how many there are. */
const SPOTS: Record<number, { height: number; spots: Spot[] }> = {
  1: { height: 330, spots: [{ left: 44, top: 22, rotate: -3, width: 220, photo: 200 }] },
  2: {
    height: 290,
    spots: [
      { left: 14, top: 24, rotate: -4, width: 158, photo: 150 },
      { left: 184, top: 44, rotate: 3, width: 158, photo: 150 },
    ],
  },
  3: {
    height: 340,
    spots: [
      { left: 10, top: 20, rotate: -5, width: 150, photo: 120 },
      { left: 178, top: 34, rotate: 4, width: 150, photo: 120 },
      { left: 92, top: 190, rotate: -2, width: 140, photo: 84 },
    ],
  },
  4: {
    height: 440,
    spots: [
      { left: 10, top: 20, rotate: -5, width: 150, photo: 120 },
      { left: 178, top: 34, rotate: 4, width: 150, photo: 120 },
      { left: 14, top: 206, rotate: 3, width: 140, photo: 96 },
    ],
  },
};

/**
 * Going fast as a scrapbook page. Perishables only (Food, Plants, Other with a
 * trade-by time), closing soonest first.
 *
 *   0       a taped note saying nothing is closing, with a way to post
 *   1, 2    bigger polaroids, no stack
 *   3       three polaroids
 *   4+      the three closest taped down, the rest in a "+N more" stack
 */
export function ScrapbookFast() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const browse = useBrowse({ perishable: true, sort: "expiring" });
  const items = browse.items.filter((i) => i.perishable && !i.perishable.expired);
  const k = Math.min(1.25, (width - 16) / 344);

  // Nothing drawn until the first answer: no empty note flashing on arrival.
  if (browse.isPending) return null;

  const seeAll = () => router.push(marketplaceWithFilters({ perishable: true }));
  const open = (it: Item) => router.push({ pathname: "/item", params: { id: it.id } });

  if (items.length === 0) {
    return (
      <View>
        <Heading />
        <View style={s.emptyWrap}>
          <View style={s.empty}>
            <Tape color={TAPES[0]} rotate={-3} style={s.polTape} />
            <Text style={s.emptyTitle}>Nothing's closing soon</Text>
            <Text style={s.emptyBody}>Food, plants and other things with a trade-by time show up here, soonest first.</Text>
            <Tappable onPress={() => router.push("/post-item")} accessibilityRole="button" hitSlop={8} style={s.emptyLinkWrap}>
              <Text style={s.link}>Post something</Text>
            </Tappable>
          </View>
          <Sticker source={MASCOT.box} width={62} height={100} style={s.emptyDuck} />
        </View>
      </View>
    );
  }

  const n = Math.min(items.length, 4);
  const layout = SPOTS[n];
  const shown = items.slice(0, n === 4 ? 3 : n);
  const rest = items.slice(3);
  const more = `+${rest.length}${browse.hasNextPage ? "+" : ""} more`;

  return (
    <View>
      <Heading onSeeAll={seeAll} />
      <HandNote>{items.length === 1 ? "only one closing today, grab it!" : "grab these before they go!"}</HandNote>
      <View style={[s.board, { height: layout.height * k }]}>
        {shown.map((it, i) => (
          <Polaroid key={it.id} item={it} spot={layout.spots[i]} k={k} tape={TAPES[i % 3]} onPress={() => open(it)} big={n === 1} />
        ))}
        {n === 4 ? <Stack rest={rest} more={more} k={k} onPress={seeAll} /> : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  hero: { overflow: "hidden", paddingBottom: 44 },
  top: { paddingTop: 16, paddingHorizontal: 18, paddingRight: 112 },
  date: { fontFamily: rf.bold, fontSize: 11, letterSpacing: 1.5, color: "rgba(255,255,255,0.75)" },
  hello: { fontFamily: rf.display, fontSize: 29, lineHeight: 31, color: "#ffffff", letterSpacing: -0.3 },
  nameWrap: { alignSelf: "flex-start", maxWidth: "100%" },
  nameLine: { position: "absolute", left: -2, right: -2, bottom: 1, height: "40%", backgroundColor: "#e9b93a" },
  pointsWrap: { marginTop: 8 },
  pointsRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap" },
  points: { fontFamily: rf.regular, fontSize: 13, lineHeight: 19, color: "rgba(255,255,255,0.9)" },
  chip: { backgroundColor: rd.yellow, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 1 },
  chipText: { fontFamily: rf.bold, fontSize: 13, lineHeight: 18, color: rd.ink },
  chiggy: { position: "absolute", right: 12, top: 8 },
  stitch: { position: "absolute", left: 10, right: 10, bottom: 30, borderTopWidth: 2, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.45)" },
  wave: { position: "absolute", left: 0, right: 0, bottom: 0 },

  head: { flexDirection: "row", alignItems: "flex-end", gap: 10, paddingTop: 14, paddingHorizontal: 14 },
  h2: { fontFamily: rf.display, fontSize: 21, lineHeight: 25, color: rd.ink },
  h2Sub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted, marginTop: 1 },
  link: { fontFamily: rf.semi, fontSize: 14, color: rd.green, paddingBottom: 2 },

  hand: { flexDirection: "row", alignItems: "center", gap: 6, paddingTop: 6, paddingHorizontal: 16 },
  handText: { fontFamily: rf.semi, fontSize: 12.5, color: HAND },

  board: { marginHorizontal: 8 },
  pol: {
    position: "absolute",
    backgroundColor: rd.white,
    paddingTop: 8,
    paddingHorizontal: 8,
    paddingBottom: 12,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  polPhoto: { backgroundColor: rd.control, overflow: "hidden" },
  polTitle: { fontFamily: rf.bold, fontSize: 13, color: rd.ink, marginTop: 8 },
  polMeta: { fontFamily: rf.regular, fontSize: 11, color: rd.muted, marginTop: 1 },
  tape: { position: "absolute", width: 56, height: 18 },
  polTape: { top: -10, alignSelf: "center", left: "50%", marginLeft: -28 },

  pill: { position: "absolute", left: 8, top: 8, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: rd.red, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 },
  pillCalm: { backgroundColor: rd.yellow },
  pillText: { fontFamily: rf.bold, fontSize: 11.5, color: rd.white },

  stack: { position: "absolute" },
  stackCard: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: rd.white,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  stackFront: { padding: 8, transform: [{ rotate: "2deg" }], shadowOpacity: 0.14, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 5 },
  thumbs: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  thumb: { width: "48.5%", height: "48%", backgroundColor: rd.control, overflow: "hidden" },
  more: { fontFamily: rf.display, fontSize: 20, color: rd.ink, marginTop: 8 },
  stackNote: { position: "absolute", left: -6, bottom: -24, fontFamily: rf.semi, fontSize: 12, color: HAND, transform: [{ rotate: "-3deg" }] },

  emptyWrap: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6, paddingRight: 84 },
  empty: {
    backgroundColor: "#fffdf6",
    padding: 12,
    paddingTop: 14,
    transform: [{ rotate: "-1.5deg" }],
    shadowColor: "#503c14",
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  emptyTitle: { fontFamily: rf.display, fontSize: 16, color: rd.ink },
  emptyBody: { fontFamily: rf.regular, fontSize: 12.5, lineHeight: 18, color: rd.ink2, marginTop: 4 },
  emptyLinkWrap: { marginTop: 10, alignSelf: "flex-start" },
  emptyDuck: { position: "absolute", right: 12, top: 12, transform: [{ rotate: "6deg" }] },
});
