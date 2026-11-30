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
 * Each author is a 96 x 160 card: their newest listing photo, their face in
 * a ring (green = something unseen, white = all seen), their name.
 */
export function StoriesRow({
  viewer,
  actingAsShop,
}: {
  viewer: { id: string; name: string; avatar: string | null } | undefined;
  actingAsShop: boolean;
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
    <View style={{ backgroundColor: rd.white }}>
      {/* The section label (30 Nov 2026), as on the approved mockup. */}
      <Text style={s.label} accessibilityRole="header">Stories</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.rail}>
        {me ? (
          <OwnCard
            me={me}
            own={own}
            onOpen={own && own.stories.length > 0 ? () => openViewer(own.user.id) : openShare}
            onAdd={openShare}
          />
        ) : null}
        {others.map((a) => (
          <AuthorCard key={a.user.id} author={a} onPress={() => openViewer(a.user.id)} />
        ))}
      </ScrollView>
      <Divider />
    </View>
  );
}

/** The newest story's listing photo. */
function coverOf(author: StoryAuthor | null): string | null {
  const last = author?.stories[author.stories.length - 1];
  return last?.item.images[0] ?? null;
}

/**
 * Board 1's "Your story" card: your face (or initial) on a soft green top, a
 * + on the seam. With stories up, your newest listing photo instead, and the
 * + becomes its own target to add another.
 */
function OwnCard({
  me,
  own,
  onOpen,
  onAdd,
}: {
  me: { name: string; avatar: string | null };
  own: StoryAuthor | null;
  onOpen: () => void;
  onAdd: () => void;
}) {
  const count = own?.stories.length ?? 0;
  const cover = coverOf(own);
  if (count > 0 && cover) {
    return (
      <View>
        <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Your story, ${count} shared. Open`} style={s.card}>
          <Image source={{ uri: sizedImage(cover, "card") }} contentFit="cover" style={StyleSheet.absoluteFill} />
          <View style={s.shade} />
          <Text style={s.cardName} numberOfLines={1}>Your story</Text>
        </Pressable>
        <Pressable onPress={onAdd} accessibilityRole="button" accessibilityLabel="Share a listing to your story" hitSlop={8} style={s.addBadge}>
          <Text style={s.plusText}>+</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <Pressable onPress={onAdd} accessibilityRole="button" accessibilityLabel="Create a story: share a listing" style={[s.card, s.ownCard]}>
      <View style={s.ownTop}>
        {me.avatar ? (
          <Image source={{ uri: sizedImage(me.avatar, "card") }} contentFit="cover" style={StyleSheet.absoluteFill} />
        ) : (
          <Text style={s.ownInitial}>{me.name.trim().charAt(0).toUpperCase() || "?"}</Text>
        )}
      </View>
      <View style={s.ownBottom}>
        <View style={s.plus}>
          <Text style={s.plusText}>+</Text>
        </View>
        <Text style={s.ownLabel}>Your story</Text>
      </View>
    </Pressable>
  );
}

/** Board 1: the author's newest listing photo, their face in a ring, their name. */
function AuthorCard({ author, onPress }: { author: StoryAuthor; onPress: () => void }) {
  const seen = author.allSeen;
  const cover = coverOf(author);
  const avatar = storyAvatar(author);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${author.user.name}'s story${seen ? "" : ", new"}. Open`} style={s.card}>
      {cover ? <Image source={{ uri: sizedImage(cover, "card") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : <View style={[StyleSheet.absoluteFill, { backgroundColor: rd.ink2 }]} />}
      <View style={s.shade} />
      <View style={[s.ring, { borderColor: seen ? "rgba(255,255,255,0.75)" : "#2f8a1f" }]}>
        {avatar ? (
          <Image source={{ uri: sizedImage(avatar, "thumb") }} contentFit="cover" style={s.face} />
        ) : (
          <View style={[s.face, s.faceFallback]}>
            <Text style={s.faceInitial}>{author.user.name.trim().charAt(0).toUpperCase() || "?"}</Text>
          </View>
        )}
      </View>
      <Text style={s.cardName} numberOfLines={2}>{author.user.name}</Text>
    </Pressable>
  );
}

/** A shop author shows its logo; a person their photo. */
export function storyAvatar(author: StoryAuthor): string | null {
  return author.user.org ? orgLogoUrl(author.user.org.logoUrl) ?? author.user.avatar : author.user.avatar;
}

const s = StyleSheet.create({
  label: { fontFamily: rf.bold, fontSize: 16, color: rd.ink, paddingHorizontal: 14, paddingTop: 4 },
  rail: { paddingTop: 10, paddingBottom: 12, paddingHorizontal: 12, gap: 8 },
  card: { width: 96, height: 160, borderRadius: 12, overflow: "hidden", backgroundColor: rd.control, justifyContent: "flex-end", padding: 8 },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.16)" },
  cardName: { fontFamily: rf.semi, fontSize: 12, color: rd.white, textShadowColor: "rgba(0,0,0,0.7)", textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } },
  ring: { position: "absolute", top: 8, left: 8, width: 32, height: 32, borderRadius: 16, borderWidth: 3, overflow: "hidden" },
  face: { width: "100%", height: "100%", backgroundColor: rd.control },
  faceFallback: { alignItems: "center", justifyContent: "center", backgroundColor: rd.yellow },
  faceInitial: { fontFamily: rf.bold, fontSize: 12, color: rd.ink },
  ownCard: { padding: 0, borderWidth: 1, borderColor: rd.line, backgroundColor: rd.white, justifyContent: "flex-start" },
  ownTop: { flex: 1, backgroundColor: "#cfe3c8", alignItems: "center", justifyContent: "flex-end", overflow: "hidden" },
  ownInitial: { fontFamily: rf.display, fontSize: 34, color: rd.green },
  ownBottom: { height: 54, alignItems: "center", justifyContent: "flex-end", paddingBottom: 8 },
  ownLabel: { fontFamily: rf.semi, fontSize: 12, color: rd.ink },
  plus: { position: "absolute", top: -16, alignSelf: "center", width: 32, height: 32, borderRadius: 16, backgroundColor: "#2f8a1f", borderWidth: 3, borderColor: rd.white, alignItems: "center", justifyContent: "center" },
  plusText: { fontFamily: rf.bold, fontSize: 18, lineHeight: 20, color: rd.white },
  addBadge: { position: "absolute", top: 6, left: 6, width: 28, height: 28, borderRadius: 14, backgroundColor: "#2f8a1f", borderWidth: 2, borderColor: rd.white, alignItems: "center", justifyContent: "center" },
});
