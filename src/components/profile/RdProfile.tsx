import { useRef, useState, type ReactNode } from "react";
import { Image } from "expo-image";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { ProfileReview } from "../../api/reviews";
import { sizedImage } from "../../media/image-url";
import { MASCOT } from "../../media/mascots";
import { rd, rf } from "../../theme/redesign";
import { OnlineDot } from "../OnlineDot";
import { activeLabel, isOnline } from "../../lib/presence";
import { RdBack, RdCheckBadge, RdPin, RdSearch } from "../market/glyphs";
import { Tappable } from "../Tappable";
import { RdCamera, RdForward, RdGear, RdLeaf, RdStars } from "./glyphs";

/**
 * THE REDESIGNED PROFILE (boards 7, 7b and 8, phase 5).
 *
 * Someone's profile, a shop's profile and your own are one layout: a bar of
 * round buttons, a cover with a big centred avatar, the name with its check
 * and PREMIUM tag, one line of counts, the bio, a row of chips, two buttons
 * and a "···", the badges, then pill tabs. Each screen passes its own data
 * and buttons; everything below the tabs is the screen's.
 */

/** Initials circles take one of the boards' soft tints, picked from the name. */
const TINTS = ["#cfe3c8", "#f6d35a", "#e7d3f5", "#d8e7f7", "#f4efe4", "#ffe0cc"];
export function tintFor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length]!;
}

export function initialsOf(name: string, letters = 1): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  return words.slice(0, letters).map((w) => w.charAt(0).toUpperCase()).join("");
}

/** A photo, or the first letter on a tint. */
export function RdFace({ uri, name, size, bg, ink = rd.ink, letters = 1, fontSize }: {
  uri: string | null | undefined;
  name: string;
  size: number;
  bg?: string;
  ink?: string;
  letters?: number;
  fontSize?: number;
}) {
  const round = { width: size, height: size, borderRadius: size / 2 };
  if (uri) {
    return <Image source={{ uri: sizedImage(uri, size > 64 ? "card" : "thumb") }} contentFit="cover" style={[round, { backgroundColor: rd.control }]} accessibilityIgnoresInvertColors />;
  }
  return (
    <View style={[round, s.faceFallback, { backgroundColor: bg ?? tintFor(name) }]}>
      <Text style={{ fontFamily: size > 64 ? rf.display : rf.bold, fontSize: fontSize ?? Math.round(size * 0.42), color: ink }}>{initialsOf(name, letters)}</Text>
    </View>
  );
}

/** The flat gold PREMIUM tag the boards use beside a name. */
export function RdPremiumTag({ small = false }: { small?: boolean }) {
  return (
    <View style={[s.premium, small && s.premiumSmall]} accessible accessibilityLabel="Premium member">
      <Text style={s.premiumText}>PREMIUM</Text>
    </View>
  );
}

/* ───────────────────────────── the bar ───────────────────────────── */

export type BarButton = "search" | "more" | "settings" | "share";

export function RdProfileBar({ onBack, backLabel = "Back", buttons }: {
  onBack: () => void;
  backLabel?: string;
  buttons: { kind: BarButton; label: string; onPress: () => void }[];
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.bar, { paddingTop: insets.top + 8 }]}>
      <Tappable onPress={onBack} accessibilityRole="button" accessibilityLabel={backLabel} style={s.barButton}>
        <RdBack size={22} color={rd.ink} />
      </Tappable>
      <View style={{ flex: 1 }} />
      {buttons.map((b) => (
        <Tappable key={b.kind} onPress={b.onPress} accessibilityRole="button" accessibilityLabel={b.label} style={s.barButton}>
          {b.kind === "search" ? <RdSearch size={22} color={rd.ink} />
            : b.kind === "settings" ? <RdGear size={22} color={rd.ink} />
            : b.kind === "share" ? <RdForward size={22} color={rd.ink} />
            : <Text style={s.barDots}>···</Text>}
        </Tappable>
      ))}
    </View>
  );
}

/* ──────────────────────────── the header ─────────────────────────── */

export type RdChipSpec = { key: string; label: string; icon?: "check" | "pin" | "none"; gold?: boolean };
export type RdButtonSpec = { label: string; onPress: () => void; filled?: boolean; disabled?: boolean };
export type RdBadgeSpec = { id: string; name: string; imageUrl: string | null; icon?: string };

export function RdProfileHeader({
  cover,
  avatar,
  name,
  verified,
  premium,
  stats,
  bio,
  chips,
  actions,
  badges,
  tabs,
  inline,
  ribbon,
  since,
  lastSeenAt,
  verifiedNote = "This account is ID verified",
}: {
  cover: { uri?: string | null; bg?: string; chiggy?: boolean; note?: string | null; onEdit?: () => void };
  avatar: { uri: string | null; name: string; bg?: string; ink?: string; letters?: number; onEdit?: () => void };
  name: string;
  verified: boolean;
  premium: boolean;
  stats: { trades: number; rating: number | null; followers: number; onFollowers?: () => void; following?: number; onFollowing?: () => void };
  /** Drawn right under the stats line: the inline followers / following list. */
  inline?: ReactNode;
  bio: string | null;
  chips: RdChipSpec[];
  actions: { left: RdButtonSpec; right: RdButtonSpec; moreLabel: string; onMore: () => void };
  badges?: { title: string; titleMeta?: string; action: string; list: RdBadgeSpec[]; onPress?: () => void } | null;
  tabs: { items: { key: string; label: string }[]; active: string; onChange: (key: string) => void };
  /** The trader level ("Rising trader") on a ribbon across the bottom of the photo (design R2). */
  ribbon?: string | null;
  /** "Aug 2026", for "since Aug 2026" on the rating line. */
  since?: string | null;
  /** Someone else's profile: the online dot and "Active 2h ago". Leave out for your own. */
  lastSeenAt?: string | null;
  /** What the blue check says when tapped. */
  verifiedNote?: string;
}) {
  // Design C2 + R2 (john, 30 Nov 2026): one rating line (★ 4.2 from traders ·
  // 5 trades · since Aug 2026), then the bio, then "4 followers · 5 following"
  // in green. No ID verified chip: the blue check says so when tapped.
  const rated = stats.rating !== null && stats.rating > 0;
  const tradesText = `${stats.trades} ${stats.trades === 1 ? "trade" : "trades"}`;
  const checkRef = useRef<View>(null);
  const [tip, setTip] = useState<{ x: number; y: number } | null>(null);
  const openTip = () =>
    checkRef.current?.measureInWindow((x, y, w) => setTip({ x: x + w / 2, y }));
  return (
    <View>
      {/* cover + avatar */}
      <View style={s.coverWrap}>
        <View style={[s.cover, { backgroundColor: cover.bg ?? rd.green }]}>
          {cover.uri ? <Image source={{ uri: sizedImage(cover.uri, "card") }} contentFit="cover" style={StyleSheet.absoluteFill} accessibilityLabel="Cover photo" /> : null}
          {!cover.uri && cover.chiggy ? <Image source={MASCOT.leaf} contentFit="contain" style={s.coverChiggy} accessibilityLabel="Chiggy on the cover" /> : null}
          {cover.note ? <Text style={s.coverNote}>{cover.note}</Text> : null}
          {cover.onEdit ? (
            <Tappable onPress={cover.onEdit} accessibilityRole="button" accessibilityLabel="Edit cover photo" style={s.coverEdit}>
              <RdCamera size={18} color={rd.ink} w={2} />
            </Tappable>
          ) : null}
        </View>
        <View style={s.avatarRing}>
          <RdFace uri={avatar.uri} name={avatar.name} size={122} bg={avatar.bg} ink={avatar.ink} letters={avatar.letters} fontSize={avatar.letters === 2 ? 46 : 54} />
          {/* Clear of the ribbon at the bottom, like the camera. */}
          <OnlineDot lastSeenAt={lastSeenAt} size={24} inset={8} top />
          {ribbon ? (
            <View style={s.ribbon} pointerEvents="none">
              <RdLeaf size={12} color={rd.white} />
              <Text style={s.ribbonText} numberOfLines={1}>{ribbon}</Text>
            </View>
          ) : null}
          {avatar.onEdit ? (
            <Tappable onPress={avatar.onEdit} accessibilityRole="button" accessibilityLabel="Edit profile photo" style={s.avatarEdit}>
              <RdCamera size={16} color={rd.ink} />
            </Tappable>
          ) : null}
        </View>
      </View>

      {/* who */}
      <View style={s.who}>
        <View style={s.nameRow}>
          <Text style={s.name} accessibilityRole="header" numberOfLines={2}>{name}</Text>
          {verified ? (
            <Pressable ref={checkRef} onPress={openTip} hitSlop={10} accessibilityRole="button" accessibilityLabel={verifiedNote} style={{ marginLeft: -4 }}>
              <RdCheckBadge size={20} />
            </Pressable>
          ) : null}
          {premium ? <RdPremiumTag /> : null}
        </View>
        <Text style={s.rateLine}>
          <Text style={s.rateStar}>★ </Text>
          {rated ? (
            <>
              <Text style={s.rateNum}>{stats.rating!.toFixed(1)}</Text>
              {" from traders"}
            </>
          ) : (
            "No rating yet"
          )}
          {` · ${tradesText}`}
          {since ? ` · since ${since}` : ""}
        </Text>
        {activeLabel(lastSeenAt) ? (
          <Text style={[s.activeLine, isOnline(lastSeenAt) && s.activeNow]}>{activeLabel(lastSeenAt)}</Text>
        ) : null}
        {/* Chips (the place) above the bio, so the bio sits last, right over
            the followers line (john, 1 Dec 2026). */}
        {chips.length > 0 ? (
          <View style={s.chips}>
            {chips.map((c) => (
              <View key={c.key} style={[s.chip, c.gold && s.chipGold]}>
                {c.icon === "check" ? <RdCheckBadge size={13} /> : c.icon === "pin" ? <RdPin size={13} color={rd.ink} w={2.4} /> : null}
                <Text style={s.chipText} numberOfLines={1}>{c.label}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {bio ? <Text style={s.bio}>{bio}</Text> : null}
        <Text style={s.followLine}>
          <Text onPress={stats.onFollowers} accessibilityRole={stats.onFollowers ? "link" : undefined}>
            <Text style={s.followNum}>{stats.followers}</Text>
            {stats.followers === 1 ? " follower" : " followers"}
          </Text>
          {stats.following !== undefined ? (
            <>
              <Text style={s.followDot}>{"  ·  "}</Text>
              <Text onPress={stats.onFollowing} accessibilityRole={stats.onFollowing ? "link" : undefined}>
                <Text style={s.followNum}>{stats.following}</Text>
                {" following"}
              </Text>
            </>
          ) : null}
        </Text>
      </View>

      {inline}

      {/* The blue check's note: closes on any tap. */}
      <Modal visible={tip !== null} transparent animationType="fade" onRequestClose={() => setTip(null)} statusBarTranslucent>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setTip(null)} accessibilityLabel="Close">
          {tip ? (
            <View style={[s.tipWrap, { top: tip.y - 44, left: tip.x - 110 }]} pointerEvents="none">
              <View style={s.tip}>
                <Text style={s.tipText} numberOfLines={1}>{verifiedNote}</Text>
              </View>
              <View style={s.tipArrow} />
            </View>
          ) : null}
        </Pressable>
      </Modal>

      {/* buttons */}
      <View style={s.actions}>
        <RdButton {...actions.left} />
        <RdButton {...actions.right} />
        <Tappable onPress={actions.onMore} accessibilityRole="button" accessibilityLabel={actions.moreLabel} style={s.moreButton}>
          <Text style={s.moreDots}>···</Text>
        </Tappable>
      </View>

      {/* badges */}
      {badges && badges.list.length > 0 ? (
        <Tappable onPress={badges.onPress} disabled={!badges.onPress} accessibilityRole={badges.onPress ? "button" : undefined} accessibilityLabel={`${badges.title}. ${badges.action}`} style={s.badges}>
          <View style={s.badgesHead}>
            <Text style={s.badgesTitle}>
              {badges.title}
              {badges.titleMeta ? <Text style={s.badgesTitleMeta}>{` · ${badges.titleMeta}`}</Text> : null}
            </Text>
            <Text style={[s.badgesAction, !badges.onPress && { color: rd.muted }]}>{badges.action}</Text>
          </View>
          <View style={s.badgeRow}>
            {badges.list.slice(0, 4).map((b, i) => (
              <View key={b.id} style={s.badgeCol}>
                <RdBadgeCircle badge={b} index={i} size={52} />
                <Text style={s.badgeName} numberOfLines={2}>{b.name}</Text>
              </View>
            ))}
            {/* Fewer than four: keep the spacing the board's four have. */}
            {Array.from({ length: Math.max(0, 4 - badges.list.length) }).map((_, i) => <View key={`gap${i}`} style={s.badgeCol} />)}
          </View>
        </Tappable>
      ) : null}

      {/* tabs */}
      <View style={s.tabs} accessibilityRole="tablist">
        {tabs.items.map((t) => {
          const on = t.key === tabs.active;
          return (
            <Tappable key={t.key} onPress={() => tabs.onChange(t.key)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={on ? s.tabOn : s.tab}>
              <Text style={on ? s.tabOnText : s.tabText}>{t.label}</Text>
            </Tappable>
          );
        })}
      </View>
    </View>
  );
}

function RdButton({ label, onPress, filled, disabled }: RdButtonSpec) {
  return (
    <Tappable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} style={[s.button, filled ? s.buttonFilled : null, disabled && { opacity: 0.6 }]}>
      <Text style={[s.buttonText, filled && { color: rd.white }]} numberOfLines={1}>{label}</Text>
    </Tappable>
  );
}

/* ───────────────────────────── badges ────────────────────────────── */

const BADGE_TINTS = ["#fbf0c8", "#cfe0f7", "#e7d3f5", "#f6d35a", "#ffe0cc", "#d8ecd0"];
const BADGE_EMOJI: Record<string, string> = { check: "✓", id: "🪪", list: "📋", swap: "🔁" };

/** A badge in its gold ring: the art if it has some, its icon if not. */
export function RdBadgeCircle({ badge, index, size, locked = false }: { badge: RdBadgeSpec; index: number; size: number; locked?: boolean }) {
  const ring = size + 4;
  const inner = size - 6;
  const emoji = badge.icon ? (BADGE_EMOJI[badge.icon] ?? (/\p{Extended_Pictographic}/u.test(badge.icon) ? badge.icon : "🏆")) : "🏆";
  return (
    <View style={[{ width: ring, height: ring, borderRadius: ring / 2, backgroundColor: "#e2a91b", alignItems: "center", justifyContent: "center" }, locked && { opacity: 0.45 }]}>
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: rd.white, alignItems: "center", justifyContent: "center" }}>
        <View style={{ width: inner, height: inner, borderRadius: inner / 2, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: locked ? rd.lineSoft : BADGE_TINTS[index % BADGE_TINTS.length] }}>
          {badge.imageUrl ? (
            <Image source={{ uri: sizedImage(badge.imageUrl, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
          ) : (
            <Text style={{ fontSize: Math.round(size * 0.4) }}>{emoji}</Text>
          )}
        </View>
      </View>
    </View>
  );
}

/* ──────────────────────────── the shelf ──────────────────────────── */

export type RdTile = { key: string; uri: string | null; label: string | null; yellow?: boolean; dim?: boolean; title: string; onPress: () => void };

/** "Trading now · 6  See all" and a three-across grid of photos. */
export function RdShelf({ title, action, onAction, tiles, empty }: { title: string; action?: string; onAction?: () => void; tiles: RdTile[]; empty?: ReactNode }) {
  return (
    <View>
      <View style={s.shelfHead}>
        <Text style={s.shelfTitle}>{title}</Text>
        {action && onAction ? (
          <Tappable onPress={onAction} accessibilityRole="button" hitSlop={8}>
            <Text style={s.shelfAction}>{action}</Text>
          </Tappable>
        ) : null}
      </View>
      {tiles.length === 0 ? empty ?? null : (
        <View style={s.grid}>
          {tiles.map((t) => (
            <Tappable key={t.key} onPress={t.onPress} accessibilityRole="button" accessibilityLabel={t.label ? `${t.title}, ${t.label}` : t.title} style={s.tile}>
              {t.uri ? <Image source={{ uri: sizedImage(t.uri, "card") }} contentFit="cover" style={[s.tileImage, t.dim && { opacity: 0.55 }]} /> : <View style={[s.tileImage, { backgroundColor: rd.control }]} />}
              {t.label ? (
                <View style={[s.tileLabel, t.yellow && { backgroundColor: rd.yellow }]}>
                  <Text style={[s.tileLabelText, t.yellow && { color: rd.ink }]} numberOfLines={1}>{t.label}</Text>
                </View>
              ) : null}
            </Tappable>
          ))}
          {/* Keep the last row's tiles a third wide. */}
          {Array.from({ length: (3 - (tiles.length % 3)) % 3 }).map((_, i) => <View key={`pad${i}`} style={s.tile} />)}
        </View>
      )}
    </View>
  );
}

/* ───────────────────────────── about ─────────────────────────────── */

/** "Mar 2026" from an ISO date. */
export function joinedLabel(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "–" : `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** A person's About tab: their bio, then a card of facts. */
export function RdPersonAbout({ bio, rows }: { bio: string | null | undefined; rows: [string, string][] }) {
  return (
    <View style={s.about}>
      {bio?.trim() ? <Text style={s.aboutBio}>{bio.trim()}</Text> : null}
      <View style={s.aboutCard}>
        {rows.map(([label, value], i) => (
          <View key={label} style={[s.aboutRow, i > 0 && s.aboutRowLine]}>
            <Text style={s.aboutLabel}>{label}</Text>
            <Text style={s.aboutValue}>{value}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/* ──────────────────────────── reviews ───────────────────────────── */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function monthOf(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : MONTHS[d.getMonth()]!;
}
export function dayOf(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}
/** "a road bike" from "Road bike"; plural-looking titles keep no article. */
export function tradedWhat(title: string): string {
  const t = title.trim();
  const lower = t.charAt(0).toLowerCase() + t.slice(1);
  if (/s$/i.test(t) && !/ss$/i.test(t)) return lower;
  return `${/^[aeiou]/i.test(t) ? "an" : "a"} ${lower}`;
}

/** "What traders say": the summary line and a sideways strip of quote cards. */
/** Review tags given to someone, "On time 5", most-given first (1 Dec 2026). */
export function RdTagCounts({ tags, pad = true }: { tags?: { tag: string; label: string; count: number }[]; pad?: boolean }) {
  if (!tags || tags.length === 0) return null;
  return (
    <View style={[s.tagCounts, pad && { paddingHorizontal: 16 }]}>
      {tags.map((t) => (
        <View key={t.tag} style={s.tagCount} accessibilityLabel={`${t.label}, ${t.count}`}>
          <Text style={s.tagCountText}>{t.label}</Text>
          <Text style={s.tagCountNum}>{t.count}</Text>
        </View>
      ))}
    </View>
  );
}

/** The tags on one review, small and quiet. */
function ReviewTags({ tags }: { tags?: { tag: string; label: string }[] }) {
  if (!tags || tags.length === 0) return null;
  return (
    <View style={s.reviewTags}>
      {tags.map((t) => (
        <View key={t.tag} style={s.reviewTag}><Text style={s.reviewTagText}>{t.label}</Text></View>
      ))}
    </View>
  );
}

export function RdReviewStrip({ rating, total, onSeeAll, reviews, onReviewer, tagCounts }: {
  rating: number | null;
  total: number;
  onSeeAll: () => void;
  reviews: ProfileReview[];
  onReviewer: (id: string) => void;
  /** counts.reviewTags: shown under the heading. */
  tagCounts?: { tag: string; label: string; count: number }[];
}) {
  const quoted = reviews.filter((r) => r.comment?.trim() || (r.tags?.length ?? 0) > 0).slice(0, 6);
  if (total === 0 && quoted.length === 0) return null;
  return (
    <View style={s.say}>
      <View style={s.sayHead}>
        <Text style={s.shelfTitle}>What traders say</Text>
        <Text style={s.sayMeta}>
          {`${rating ? rating.toFixed(1) : "–"} · ${total} ${total === 1 ? "review" : "reviews"} · `}
          <Text onPress={onSeeAll} accessibilityRole="link" style={{ color: rd.ink }}>See all</Text>
        </Text>
      </View>
      {tagCounts && tagCounts.length > 0 ? <View style={{ paddingBottom: 10 }}><RdTagCounts tags={tagCounts} /></View> : null}
      {quoted.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.sayRow}>
          {quoted.map((r) => (
            <View key={r.id} style={s.quote}>
              <View style={s.quoteTop}>
                <Text style={s.quoteMark}>{"“"}</Text>
                <RdStars rating={r.rating} size={14} />
              </View>
              {r.comment?.trim() ? <Text style={s.quoteText} numberOfLines={3}>{r.comment.trim()}</Text> : null}
              <ReviewTags tags={r.tags} />
              <Tappable onPress={() => onReviewer(r.reviewer.id)} accessibilityRole="button" style={s.quoteBy}>
                <RdFace uri={r.reviewer.avatar} name={r.reviewer.name} size={28} fontSize={12} />
                <View style={{ minWidth: 0, flex: 1 }}>
                  <Text style={s.quoteName} numberOfLines={1}>{r.reviewer.name}</Text>
                  <Text style={s.quoteSub} numberOfLines={1}>{r.item ? `Traded ${tradedWhat(r.item.title)} · ${monthOf(r.createdAt)}` : monthOf(r.createdAt)}</Text>
                </View>
              </Tappable>
            </View>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

/**
 * One review in the full list: the "What traders say" testimonial card,
 * stacked (john's pick, 30 Nov). Quote mark and stars, the words (or a quiet
 * line when there are none), then the reviewer with what was traded and the
 * item's photo beside them, with no grey box.
 */
export function RdReviewRow({ review, onReviewer, onItem }: { review: ProfileReview; onReviewer: () => void; onItem?: () => void }) {
  const words = review.comment?.trim();
  return (
    <View style={s.reviewCard}>
      <View style={s.quoteTop}>
        <Text style={s.quoteMark}>{"\u201c"}</Text>
        <RdStars rating={review.rating} size={14} />
      </View>
      {words ? (
        <Text style={s.quoteText}>{words}</Text>
      ) : (review.tags?.length ?? 0) > 0 ? null : (
        <Text style={s.reviewNoWords}>{`Rated ${review.rating} ${review.rating === 1 ? "star" : "stars"}, no words.`}</Text>
      )}
      <ReviewTags tags={review.tags} />
      <View style={s.reviewFoot}>
        <Tappable onPress={onReviewer} accessibilityRole="button" style={s.reviewBy}>
          <RdFace uri={review.reviewer.avatar} name={review.reviewer.name} size={28} fontSize={12} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.quoteName} numberOfLines={1}>{review.reviewer.name}</Text>
            <Text style={s.quoteSub} numberOfLines={2}>
              {review.item ? `Traded ${review.item.title} · ${dayOf(review.createdAt)}` : dayOf(review.createdAt)}
            </Text>
          </View>
        </Tappable>
        {review.item ? (
          <Tappable onPress={onItem} disabled={!onItem} accessibilityRole="button" accessibilityLabel={`Traded ${review.item.title}`} style={s.reviewPhoto}>
            {review.item.image ? (
              <Image source={{ uri: sizedImage(review.item.image, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
            ) : (
              <Image source={MASCOT.box} contentFit="contain" style={s.reviewItemMascot} accessibilityIgnoresInvertColors />
            )}
          </Tappable>
        ) : null}
      </View>
    </View>
  );
}

/** The big average, its stars, and the 5-to-1 bars (board 7c). */
export function RdReviewSummary({ average, total, counts, tags }: { average: number; total: number; counts: number[]; tags?: { tag: string; label: string; count: number }[] }) {
  const most = Math.max(1, counts.reduce((a, b) => a + b, 0));
  return (
    <View>
    <View style={s.summary}>
      <View style={s.summaryLeft}>
        <Text style={s.summaryBig}>{total > 0 ? average.toFixed(1) : "–"}</Text>
        <View style={{ marginTop: 4 }}><RdStars rating={average} size={13} /></View>
        <Text style={s.summaryCount}>{`${total} ${total === 1 ? "review" : "reviews"}`}</Text>
      </View>
      <View style={s.bars}>
        {[5, 4, 3, 2, 1].map((star) => {
          const n = counts[star - 1] ?? 0;
          return (
            <View key={star} style={s.barRow}>
              <Text style={[s.barLabel, { width: 8 }]}>{star}</Text>
              <View style={s.barTrack}><View style={[s.barFill, { width: `${Math.round((n / most) * 100)}%` }]} /></View>
              <Text style={[s.barLabel, { width: 22, textAlign: "right" }]}>{n}</Text>
            </View>
          );
        })}
      </View>
    </View>
    {tags && tags.length > 0 ? <View style={{ paddingBottom: 12 }}><RdTagCounts tags={tags} /></View> : null}
    </View>
  );
}

const s = StyleSheet.create({
  faceFallback: { alignItems: "center", justifyContent: "center" },
  premium: { backgroundColor: rd.yellow, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 3 },
  premiumSmall: { paddingHorizontal: 5, paddingVertical: 2 },
  premiumText: { fontFamily: rf.bold, fontSize: 10, letterSpacing: 0.4, color: rd.ink },

  bar: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingBottom: 8, backgroundColor: rd.white },
  barButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  barDots: { fontFamily: rf.display, fontSize: 18, color: rd.ink, letterSpacing: 1 },

  coverWrap: { height: 190 },
  cover: { height: 150, overflow: "hidden", justifyContent: "flex-end" },
  coverChiggy: { position: "absolute", right: 14, bottom: -16, width: 110, height: 136 },
  coverNote: { alignSelf: "flex-end", marginRight: 14, marginBottom: 10, color: "#e6ebe3", fontFamily: rf.semi, fontSize: 12 },
  coverEdit: { position: "absolute", left: 12, bottom: 10, width: 36, height: 36, borderRadius: 18, backgroundColor: rd.photoButton, alignItems: "center", justifyContent: "center" },
  avatarRing: { position: "absolute", top: 58, alignSelf: "center", width: 132, height: 132, borderRadius: 66, borderWidth: 5, borderColor: rd.white, backgroundColor: rd.white },
  // Above the ribbon, so it never covers the tier text (john, 1 Dec 2026).
  avatarEdit: { position: "absolute", right: -6, bottom: 22, width: 34, height: 34, borderRadius: 17, backgroundColor: rd.control, borderWidth: 3, borderColor: rd.white, alignItems: "center", justifyContent: "center" },

  who: { paddingTop: 16, paddingHorizontal: 16, alignItems: "center", gap: 4 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: "center" },
  name: { fontFamily: rf.bold, fontSize: 23, color: rd.ink, textAlign: "center" },
  rateLine: { fontFamily: rf.regular, fontSize: 13.5, color: rd.ink2, textAlign: "center" },
  activeLine: { fontFamily: rf.medium, fontSize: 12.5, color: rd.muted, textAlign: "center", marginTop: 2 },
  activeNow: { color: rd.green },
  rateStar: { color: "#e2b93b", fontSize: 14 },
  rateNum: { fontFamily: rf.bold, color: rd.ink },
  followLine: { fontFamily: rf.regular, fontSize: 14, color: rd.ink2, textAlign: "center", marginTop: 2 },
  followNum: { fontFamily: rf.bold, color: rd.green },
  followDot: { color: rd.muted },
  ribbon: { position: "absolute", bottom: -10, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: rd.green, borderRadius: 999, borderWidth: 2.5, borderColor: rd.white, paddingHorizontal: 10, paddingVertical: 3 },
  ribbonText: { fontFamily: rf.bold, fontSize: 12, color: rd.white },
  tipWrap: { position: "absolute", width: 220, alignItems: "center" },
  tip: { backgroundColor: rd.ink, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  tipText: { fontFamily: rf.bold, fontSize: 12.5, color: rd.white },
  tipArrow: { width: 0, height: 0, borderLeftWidth: 6, borderRightWidth: 6, borderTopWidth: 6, borderLeftColor: "transparent", borderRightColor: "transparent", borderTopColor: rd.ink },
  bio: { fontFamily: rf.regular, fontSize: 14, lineHeight: 20, color: rd.ink2, textAlign: "center" },
  chips: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6, marginTop: 2 },
  chip: { flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: rd.lineSoft, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  chipGold: { backgroundColor: "#fdf3cf" },
  chipText: { fontFamily: rf.semi, fontSize: 12.5, color: rd.ink },

  actions: { flexDirection: "row", gap: 8, paddingTop: 14, paddingHorizontal: 16 },
  button: { flex: 1, minWidth: 0, backgroundColor: rd.control, borderRadius: 10, paddingVertical: 11, alignItems: "center", justifyContent: "center" },
  buttonFilled: { backgroundColor: rd.green },
  buttonText: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  moreButton: { width: 52, backgroundColor: rd.control, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  moreDots: { fontFamily: rf.display, fontSize: 16, color: rd.ink, letterSpacing: 1 },

  badges: { paddingTop: 12, paddingHorizontal: 16 },
  badgesHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  badgesTitle: { fontFamily: rf.bold, fontSize: 16, color: rd.ink },
  badgesTitleMeta: { fontFamily: rf.regular, fontSize: 13, color: rd.muted },
  badgesAction: { fontFamily: rf.semi, fontSize: 13.5, color: rd.green },
  badgeRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 8 },
  badgeCol: { width: 74, alignItems: "center", gap: 4 },
  badgeName: { fontFamily: rf.semi, fontSize: 11, lineHeight: 13, textAlign: "center", color: rd.ink },

  tabs: { flexDirection: "row", gap: 8, paddingTop: 14, paddingHorizontal: 16 },
  tab: { paddingVertical: 8, paddingHorizontal: 12 },
  tabOn: { paddingVertical: 8, paddingHorizontal: 14, backgroundColor: rd.lineSoft, borderRadius: 999 },
  tabText: { fontFamily: rf.semi, fontSize: 14, color: rd.muted },
  tabOnText: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },

  shelfHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingTop: 12, paddingHorizontal: 16 },
  shelfTitle: { fontFamily: rf.bold, fontSize: 17, color: rd.ink },
  shelfAction: { fontFamily: rf.semi, fontSize: 14, color: rd.ink },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 6, paddingTop: 10, paddingHorizontal: 16 },
  tile: { width: "31.9%", flexGrow: 1, height: 112 },
  tileImage: { width: "100%", height: 112, borderRadius: 8 },
  tileLabel: { position: "absolute", left: 6, bottom: 6, maxWidth: "88%", backgroundColor: rd.scrimBadge, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  tileLabelText: { fontFamily: rf.bold, fontSize: 11, color: rd.white },

  about: { paddingTop: 14, paddingHorizontal: 16, gap: 12 },
  aboutBio: { fontFamily: rf.regular, fontSize: 15, lineHeight: 22, color: rd.ink },
  aboutCard: { borderWidth: 1, borderColor: rd.line, borderRadius: 14, overflow: "hidden" },
  aboutRow: { paddingVertical: 11, paddingHorizontal: 14, gap: 2 },
  aboutRowLine: { borderTopWidth: 1, borderTopColor: rd.lineSoft },
  aboutLabel: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  aboutValue: { fontFamily: rf.semi, fontSize: 15, color: rd.ink },

  say: { paddingTop: 16 },
  sayHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingHorizontal: 16, paddingBottom: 10, gap: 8 },
  sayMeta: { fontFamily: rf.semi, fontSize: 13.5, color: rd.ink2 },
  sayRow: { gap: 10, paddingHorizontal: 16 },
  quote: { width: 258, borderWidth: 1, borderColor: rd.line, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, gap: 8 },
  quoteTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  quoteMark: { fontFamily: rf.display, fontSize: 34, lineHeight: 30, height: 22, color: rd.chipLine, paddingTop: 2 },
  quoteText: { fontFamily: rf.medium, fontSize: 14.5, lineHeight: 20, color: rd.ink },
  tagCounts: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tagCount: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#e7f3e9", borderRadius: 999, paddingVertical: 5, paddingHorizontal: 11 },
  tagCountText: { fontFamily: rf.semi, fontSize: 12.5, color: rd.green },
  tagCountNum: { fontFamily: rf.bold, fontSize: 12.5, color: rd.green },
  reviewTags: { flexDirection: "row", flexWrap: "wrap", gap: 5, marginTop: 6 },
  reviewTag: { backgroundColor: rd.lineSoft, borderRadius: 999, paddingVertical: 3, paddingHorizontal: 9 },
  reviewTagText: { fontFamily: rf.medium, fontSize: 11.5, color: rd.ink2 },
  quoteBy: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: "auto" },
  quoteName: { fontFamily: rf.bold, fontSize: 13, color: rd.ink },
  quoteSub: { fontFamily: rf.regular, fontSize: 11.5, color: rd.muted },

  reviewCard: { marginHorizontal: 16, marginBottom: 10, borderWidth: 1, borderColor: rd.line, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, gap: 8, backgroundColor: rd.white },
  reviewNoWords: { fontFamily: rf.regular, fontStyle: "italic", fontSize: 13.5, color: rd.muted },
  reviewFoot: { flexDirection: "row", alignItems: "center", gap: 10 },
  reviewBy: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, minWidth: 0 },
  reviewPhoto: { width: 44, height: 44, borderRadius: 10, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  reviewItemMascot: { width: 34, height: 34 },

  summary: { flexDirection: "row", gap: 18, alignItems: "center", paddingVertical: 14, paddingHorizontal: 16 },
  summaryLeft: { alignItems: "center" },
  summaryBig: { fontFamily: rf.display, fontSize: 40, lineHeight: 44, color: rd.ink },
  summaryCount: { fontFamily: rf.regular, fontSize: 12, color: rd.muted, marginTop: 2 },
  bars: { flex: 1, gap: 4 },
  barRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  barLabel: { fontFamily: rf.regular, fontSize: 12, color: rd.muted },
  barTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: rd.lineSoft, overflow: "hidden" },
  barFill: { height: "100%", backgroundColor: "#e2a91b" },
});
