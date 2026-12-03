import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Divider } from "../Divider";
import { rd, rf } from "../../theme/redesign";
import { useStories, type StoryAuthor } from "../../api/stories";
import { orgLogoUrl, useActingShop } from "../../api/organizations";
import { sizedImage } from "../../media/image-url";

/**
 * The stories row on Home (2 Oct 2026; tall cards from board 1, 30 Nov 2026).
 *
 * It used to be the `matches` block (suggested traders) drawn as stories, with
 * every ring permanently "unviewed" and nothing tappable. It is real stories
 * now: GET /api/v1/stories, one circle per author, in the server's order --
 * you first, then anyone with something unseen, then the fully seen.
 *
 *   "Your story"   always first while acting as yourself. No stories yet: the
 *                  card opens "Share a listing". With stories: it opens the
 *                  viewer, and the small + opens "Share a listing".
 *                  Acting as a VERIFIED shop it is the shop's circle (16 Nov
 *                  2026): shops post their own stories.
 *   an author      green ring = something unseen, grey = all seen. Opens the
 *                  viewer at that author.
 *
 * Design S3 / V1 (john, 30 Nov 2026): round circles instead of tall cards,
 * under a "Stories" title with "What traders are sharing today" (no place:
 * the row is not filtered by where you are). Each circle is the author's face
 * (or their newest listing photo, or their initial) in a ring: green =
 * something unseen, grey = all seen. Your own circle carries a green +.
 *
 * Design H3 (john, 30 Nov 2026): `onDark` draws the row inside Home's green
 * header: no title or divider, white names, a yellow ring for something new
 * and a faint white one for all seen.
 */
export function StoriesRow({
  viewer,
  actingAsShop,
  onDark = false,
  sticker = false,
}: {
  viewer: { id: string; name: string; avatar: string | null } | undefined;
  actingAsShop: boolean;
  onDark?: boolean;
  /** The scrapbook Home (1 Dec 2026): round stickers on the paper, a NEW tag on unseen. */
  sticker?: boolean;
}) {
  const router = useRouter();
  const { data: authors = [] } = useStories();
  // Whose circle leads the row: the shop's in shop mode, the person's otherwise.
  // An unverified shop cannot post (the server refuses), so it gets no circle.
  const shop = useActingShop();
  const me = actingAsShop
    ? shop?.orgUserId && shop.verified
      ? { id: shop.orgUserId, name: shop.name, avatar: orgLogoUrl(shop.logoUrl) }
      : undefined
    : viewer;

  const own = authors.find((a) => a.isOwn) ?? null;
  const others = authors.filter((a) => !a.isOwn);
  const openViewer = (authorId: string) => router.push({ pathname: "/story", params: { authorId } });
  const openShare = () => router.push("/share-story");

  // Nothing to post as (an unverified shop) and nobody else's stories: no empty band.
  if (!me && others.length === 0) return null;

  return (
    <View style={onDark ? s.onDarkWrap : sticker ? null : { backgroundColor: rd.white }}>
      {onDark || sticker ? null : (
        <View style={s.head}>
          <Text style={s.label} accessibilityRole="header">Stories</Text>
          <Text style={s.labelSub}>What traders are sharing today</Text>
        </View>
      )}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[s.rail, onDark && s.railDark]}
        accessibilityLabel={onDark ? "Stories" : undefined}
      >
        {me ? (
          <OwnCard
            me={me}
            own={own}
            onOpen={own && own.stories.length > 0 ? () => openViewer(own.user.id) : openShare}
            onAdd={openShare}
            dark={onDark}
            sticker={sticker}
          />
        ) : null}
        {sticker && others.length === 0 ? (
          // Nobody else has a story up: a hand-written nudge beside your own sticker.
          <View style={s.lonely}>
            <Text style={s.lonelyText}>{"No stories yet today.\nBe the first to share!"}</Text>
          </View>
        ) : null}
        {others.map((a) => (
          <AuthorCard key={a.user.id} author={a} onPress={() => openViewer(a.user.id)} dark={onDark} sticker={sticker} />
        ))}
      </ScrollView>
      {onDark || sticker ? null : <Divider />}
    </View>
  );
}

/** The newest story's listing photo. */
function coverOf(author: StoryAuthor | null): string | null {
  const last = author?.stories[author.stories.length - 1];
  return last?.item.images[0] ?? null;
}

/** Your circle: your face, a green + to add a story, "Your story" under it. */
function OwnCard({
  me,
  own,
  onOpen,
  onAdd,
  dark,
  sticker,
}: {
  me: { name: string; avatar: string | null };
  own: StoryAuthor | null;
  onOpen: () => void;
  onAdd: () => void;
  dark: boolean;
  sticker: boolean;
}) {
  const count = own?.stories.length ?? 0;
  const pic = me.avatar ?? coverOf(own);
  return (
    <View style={[s.item, sticker && s.itemSmall]}>
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={count > 0 ? `Your story, ${count} shared. Open` : "Create a story: share a listing"}
        style={sticker ? s.sticker : [s.ring, { borderColor: count > 0 ? (dark ? rd.yellow : GREEN) : dark ? SEEN_DARK : rd.chipLine }]}
      >
        <Face uri={pic} name={me.name} round={sticker} />
      </Pressable>
      <Pressable onPress={onAdd} accessibilityRole="button" accessibilityLabel="Share a listing to your story" hitSlop={8} style={[s.addBadge, dark && s.addBadgeDark, sticker && s.addBadgeSmall]}>
        <Text style={[s.plusText, dark && { color: rd.ink }, sticker && { fontSize: 14, lineHeight: 16 }]}>+</Text>
      </Pressable>
      <Text style={[s.name, dark && s.nameDark, sticker && s.nameSmall]} numberOfLines={1}>Your story</Text>
    </View>
  );
}

/** An author's circle: their face in a ring (green = something new), their first name. */
function AuthorCard({ author, onPress, dark, sticker }: { author: StoryAuthor; onPress: () => void; dark: boolean; sticker: boolean }) {
  const seen = author.allSeen;
  const pic = storyAvatar(author) ?? coverOf(author);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${author.user.name}'s story${seen ? "" : ", new"}. Open`}
      style={[s.item, sticker && s.itemSmall]}
    >
      {sticker ? (
        <View style={s.sticker}>
          <Face uri={pic} name={author.user.name} round />
          {seen ? null : (
            <View style={s.newTag}>
              <Text style={s.newText}>NEW</Text>
            </View>
          )}
        </View>
      ) : (
        <View style={[s.ring, { borderColor: seen ? (dark ? SEEN_DARK : rd.chipLine) : dark ? rd.yellow : GREEN }]}>
          <Face uri={pic} name={author.user.name} />
        </View>
      )}
      <Text style={[s.name, dark && s.nameDark, sticker && s.nameSmall]} numberOfLines={1}>{author.user.org ? author.user.name : author.user.name.trim().split(/\s+/)[0]}</Text>
    </Pressable>
  );
}

function Face({ uri, name, round }: { uri: string | null; name: string; round?: boolean }) {
  return uri ? (
    <Image source={{ uri: sizedImage(uri, "thumb") }} contentFit="cover" style={[s.face, round && s.faceRound]} />
  ) : (
    <View style={[s.face, s.faceFallback, round && s.faceRound]}>
      <Text style={s.faceInitial}>{name.trim().charAt(0).toUpperCase() || "?"}</Text>
    </View>
  );
}

const GREEN = "#2f8a1f";
/** An all-seen ring on the green header. */
const SEEN_DARK = "rgba(255,255,255,0.35)";

/** A shop author shows its logo; a person their photo. */
export function storyAvatar(author: StoryAuthor): string | null {
  return author.user.org ? orgLogoUrl(author.user.org.logoUrl) ?? author.user.avatar : author.user.avatar;
}

const s = StyleSheet.create({
  head: { paddingHorizontal: 14, paddingTop: 12 },
  label: { fontFamily: rf.display, fontSize: 21, lineHeight: 25, color: rd.ink },
  labelSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted, marginTop: 1 },
  rail: { paddingTop: 12, paddingBottom: 14, paddingHorizontal: 12, gap: 12 },
  item: { width: 68, alignItems: "center", gap: 5 },
  ring: { width: 66, height: 66, borderRadius: 33, borderWidth: 2.5, padding: 3 },
  face: { width: "100%", height: "100%", borderRadius: 30, backgroundColor: rd.control },
  faceFallback: { alignItems: "center", justifyContent: "center", backgroundColor: "#cfe3c8" },
  faceInitial: { fontFamily: rf.display, fontSize: 22, color: rd.green },
  name: { fontFamily: rf.regular, fontSize: 12, color: rd.ink, maxWidth: 68 },
  nameDark: { fontFamily: rf.semi, color: rd.white },
  // Inside Home's green band (20 px side padding): bleed to the edges.
  onDarkWrap: { marginTop: 14, marginHorizontal: -20, zIndex: 1 },
  railDark: { paddingTop: 0, paddingBottom: 4, paddingHorizontal: 18 },
  plusText: { fontFamily: rf.bold, fontSize: 16, lineHeight: 18, color: rd.white },
  addBadge: { position: "absolute", top: 46, right: 0, width: 24, height: 24, borderRadius: 12, backgroundColor: GREEN, borderWidth: 2, borderColor: rd.white, alignItems: "center", justifyContent: "center" },
  // Board "Scrapbook": a sticker with a white edge and a soft shadow. 52
  // since round 2 (john, 3 Dec 2026): 66 read as too big; 62 since round 3
  // (john, same day): 52 read as too small.
  sticker: {
    width: 62,
    height: 62,
    borderRadius: 31,
    borderWidth: 3,
    borderColor: rd.white,
    backgroundColor: rd.white,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  faceRound: { borderRadius: 28 },
  itemSmall: { width: 68, gap: 5 },
  nameSmall: { fontSize: 12, maxWidth: 68 },
  addBadgeSmall: { top: 42, right: 0, width: 22, height: 22, borderRadius: 11 },
  lonely: { justifyContent: "center", height: 62, paddingLeft: 4 },
  lonelyText: { fontFamily: rf.semi, fontSize: 12.5, lineHeight: 17, color: "#c8361d", transform: [{ rotate: "-2deg" }] },
  newTag: {
    position: "absolute",
    right: -8,
    top: -6,
    backgroundColor: rd.red,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: rd.white,
    paddingHorizontal: 5,
    paddingVertical: 1,
    transform: [{ rotate: "12deg" }],
  },
  newText: { fontFamily: rf.bold, fontSize: 8.5, lineHeight: 11, color: rd.white, letterSpacing: 0.3 },
  addBadgeDark: { backgroundColor: rd.yellow, borderColor: "#25603f" },
});
