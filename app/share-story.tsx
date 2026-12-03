import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  ScrollView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CloseIcon } from "../src/components/icons";
import { Movable, type StoryLayout } from "../src/components/stories/Movable";
import { rd, rf } from "../src/theme/redesign";
import { Tappable } from "../src/components/Tappable";
import { sizedImage } from "../src/media/image-url";
import { showDialog } from "../src/components/dialog";
import { ApiError } from "../src/api/client";
import { getActingOrgId } from "../src/api/org-context";
import { useActingShop } from "../src/api/organizations";
import { useProfileMe, usePublicProfile } from "../src/api/profile";
import { STORY_CAPTION_WITH_LAYOUT_MAX as STORY_CAPTION_MAX, useCreateStory, useStories } from "../src/api/stories";
import { clockTime } from "../src/lib/format";
import { useItem } from "../src/api/item";
import { RdBack, RdPin } from "../src/components/market/glyphs";
import { NOTE, PAPER, PaperDots, Stamp, Ticket } from "../src/components/paper-kit";
import { bracketOf } from "../src/lib/brackets";
import { border, color, radius, size, space, textStyle, type } from "../src/theme/tokens";

/**
 * "Share a listing" -- the one way to start a story in v1 (2 Oct 2026).
 *
 * A grid of YOUR AVAILABLE listings (from /api/v1/profile/me, the shelf the
 * offer flow already reads), an optional caption up to 200 characters, and
 * "Share to story". The server re-checks everything -- ownership, AVAILABLE,
 * not hidden, the 10-a-day cap -- so this screen only has to say the refusals
 * in plain words.
 *
 * A listing already in your story is shown but can't be picked: the server
 * allows one live story per listing.
 *
 * SHOPS SHARE THEIR OWN (16 Nov 2026). Acting as a VERIFIED shop the picker
 * is the shop's shelf and the story goes out as the shop; an unverified shop
 * is told why it can't.
 */
const HUB_MARK = "📍";
const PICK_TILTS = [-2, 2, 1.5, -1.5];
const PICK_TAPES = ["rgba(246,211,90,0.85)", "rgba(150,205,160,0.85)", "rgba(160,190,235,0.85)", "rgba(246,170,190,0.85)"];

export default function ShareStoryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const captionRef = useRef<TextInput>(null);
  const actingAsShop = getActingOrgId() !== null;

  const shop = useActingShop();
  const personal = useProfileMe(!actingAsShop);
  const shopShelf = usePublicProfile(actingAsShop ? shop?.orgUserId : undefined);
  // One shelf, whoever is sharing: the shop's storefront in shop mode.
  const me = actingAsShop ? shopShelf : personal;
  const { data: authors = [] } = useStories();
  const create = useCreateStory();
  const [detailFor, setDetailFor] = useState<string | undefined>(undefined);
  // The chosen listing's hubs, for the Hub tool. The shelf payloads carry no
  // hubs (safeZones is null there), so the listing itself is read.
  const shownDetail = useItem(detailFor);

  const [selected, setSelected] = useState<string | null>(null);
  // Round 2 (john, 3 Dec 2026): the board's picker comes first; "Share to
  // story" opens the editor (caption, hub line) for the chosen listing.
  const [step, setStep] = useState<"pick" | "edit">("pick");
  const [caption, setCaption] = useState("");
  const [editingCaption, setEditingCaption] = useState(false);
  // Where the sticker and caption sit (drag and pinch). Sent with the story;
  // see useCreateStory for an older server that doesn't keep it.
  const [layout, setLayout] = useState<Required<StoryLayout>>(() => ({
    sticker: { x: 24 / Math.max(width, 1), y: 0.36, scale: 1 },
    caption: { x: 20 / Math.max(width, 1), y: Math.min(0.8, 0.36 + 170 / Math.max(height, 1)), scale: 1 },
  }));

  const inStory = useMemo(
    () => new Set((authors.find((a) => a.isOwn)?.stories ?? []).map((st) => st.item.id)),
    [authors],
  );
  const listings = useMemo(
    () => (me.data?.items ?? []).filter((i) => i.status === "AVAILABLE" && !i.hiddenByModerator),
    [me.data],
  );

  // Step 1 only picks; the caption and preview come next, in the editor.
  const close = () => {
    if (router.canGoBack()) router.back();
  };

  const share = () => {
    if (!selected || create.isPending) return;
    create.mutate(
      {
        itemId: selected,
        caption,
        layout,
      },
      {
        onSuccess: close,
        onError: (e) => {
          const code = e instanceof ApiError ? (e.meta.code as string | undefined) ?? e.code : null;
          if (code === "DAILY_CAP") {
            const at = e instanceof ApiError ? Date.parse(String(e.meta.retryAt ?? "")) : NaN;
            showDialog(
              "That's today's limit",
              `You can share up to 10 stories a day.${Number.isFinite(at) ? ` You can share again at ${clockTime(at)}.` : ""}`,
            );
          } else if (code === "ALREADY_SHARED") {
            showDialog("Already in your story", "This listing is already in your story.");
          } else if (code === "PERSONAL_ONLY") {
            showDialog("Not verified yet", "Only verified shops can share stories. Switch to your personal profile to share one.");
          } else if (e instanceof ApiError && e.status === 404) {
            showDialog(
              "Can't share this listing",
              "It's no longer available. Pick another one.",
              [{ text: "Got it" }],
              { pose: "worry" },
            );
            setSelected(null);
            void me.refetch();
          } else if (e instanceof ApiError && e.status === 429) {
            showDialog("Slow down a little", "You're sharing too fast. Try again in a few minutes.");
          } else {
            showDialog(
              "Couldn't share",
              "Check your connection and try again.",
              [{ text: "Got it" }],
              { pose: "worry" },
            );
          }
        },
      },
    );
  };

  const header = (
    <View style={[s.header, { paddingTop: insets.top + 6 }]}>
      <Tappable
        onPress={close}
        accessibilityRole="button"
        accessibilityLabel="Close"
        style={s.closeButton}
        pressedStyle={s.pressedFade}
      >
        <CloseIcon size={22} stroke={2} color={color.ink} />
      </Tappable>
      <View>
        <Text style={[textStyle(type.sheetTitle), { color: color.ink }]}>Create a story</Text>
        <Text style={[textStyle(type.gridMeta), { color: color.inkSecondary }]}>
          Pick a listing to share for 24 hours
        </Text>
      </View>
    </View>
  );

  if (actingAsShop && shop && !shop.verified) {
    return (
      <View style={s.root}>
        {header}
        <Message title="Not verified yet" body="Only verified shops can share stories. Switch to your personal profile to share one." />
      </View>
    );
  }

  if (me.isPending) {
    return (
      <View style={s.root}>
        {header}
        <View style={s.center}>
          <ActivityIndicator color={color.green} />
        </View>
      </View>
    );
  }

  if (me.isError) {
    return (
      <View style={s.root}>
        {header}
        <Message title="Couldn't load your listings" body="Check your connection and try again." action={{ label: "Try again", onPress: () => void me.refetch() }} />
      </View>
    );
  }

  if (listings.length === 0) {
    return (
      <View style={s.root}>
        {header}
        <Message
          title="Nothing to share yet"
          body="Stories share one of your available listings. Post an item first."
          action={{ label: "Post an item", onPress: () => router.replace("/post") }}
        />
      </View>
    );
  }

  // Board H2: the chosen listing full screen, its sticker on top, the caption
  // in big type, your other listings along the bottom to switch between.
  const pick = selected && listings.some((i) => i.id === selected) ? selected : (listings.find((i) => !inStory.has(i.id))?.id ?? null);
  if (pick !== selected) setSelected(pick);
  if ((pick ?? undefined) !== detailFor) setDetailFor(pick ?? undefined);
  const shown = listings.find((i) => i.id === pick) ?? null;
  const cover = shown?.images[0] ?? null;

  if (step === "pick") {
    const colW = Math.floor((width - 28 - 12) / 2);
    return (
      <View style={s.paper}>
        <PaperDots />
        <View style={[s.pickHead, { paddingTop: insets.top + 8 }]}>
          <Tappable onPress={close} accessibilityRole="button" accessibilityLabel="Close" style={s.pickBack} pressedStyle={s.pressedFade}>
            <RdBack size={22} color={rd.ink} />
          </Tappable>
          <Text style={s.pickTitle} accessibilityRole="header">Share a listing</Text>
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: insets.bottom + 100 }}>
          <View style={s.pickNote}>
            <View style={s.pickNoteTape} />
            <Text style={s.pickNoteText}>Pick a listing to share. It shows for 24 hours.</Text>
          </View>
          <View style={s.pickGrid}>
            {listings.map((it, i) => {
              const taken = inStory.has(it.id);
              const on = it.id === pick;
              return (
                <Tappable
                  key={it.id}
                  onPress={() => (taken ? showDialog("Already in your story", "This listing is already in your story.") : setSelected(it.id))}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on, disabled: taken }}
                  accessibilityLabel={`${it.title}${taken ? ", already in your story" : on ? ", picked" : ""}`}
                  style={[s.pickPol, { width: colW, transform: [{ rotate: `${PICK_TILTS[i % PICK_TILTS.length]}deg` }] }, taken && { opacity: 0.5 }]}
                  pressedStyle={{ opacity: 0.85 }}
                >
                  <View style={[s.pickTape, { backgroundColor: PICK_TAPES[i % PICK_TAPES.length] }]} />
                  <View style={[s.pickPhoto, { height: colW - 12 }]}>
                    {it.images[0] ? <Image source={{ uri: sizedImage(it.images[0], "card") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
                    {on ? <Stamp label="PICKED" rotate={-6} style={s.pickStamp} /> : taken ? <Stamp label="SHARED" color="#8a8f85" rotate={-6} style={s.pickStamp} /> : null}
                  </View>
                  <Text style={s.pickPolTitle} numberOfLines={1}>{it.title}</Text>
                  <Text style={s.pickPolSub} numberOfLines={1}>
                    {it.perishable ? "Food" : it.valueLeaves !== null ? `B${bracketOf(it.valueLeaves)}` : it.categoryLabel}
                    {" · Live"}
                  </Text>
                </Tappable>
              );
            })}
          </View>
        </ScrollView>
        <View style={[s.pickBar, { paddingBottom: insets.bottom + 10 }]}>
          <View style={s.pickThumb}>
            {cover ? <Image source={{ uri: sizedImage(cover, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
          </View>
          <Ticket label="Share to story" onPress={() => setStep("edit")} disabled={!pick} height={48} style={{ flex: 1 }} textStyle={{ fontSize: 16 }} />
        </View>
      </View>
    );
  }

  /*
   * Hub (board H2's tool rail; design gap, 30 Nov 2026). The server keeps one
   * caption per story and nothing else, so the tool adds a LINE to the
   * caption rather than a separate sticker: "📍 Meet at SM Seaside". Tap the
   * tool again to take it out. (Ends was removed at john's request.) The
   * lines move and scale with the caption, and the viewer shows them as typed.
   */
  const hubLine = caption.split("\n").find((l) => l.startsWith(HUB_MARK)) ?? null;
  const setLine = (mark: string, line: string | null) => {
    const kept = caption.split("\n").filter((l) => !l.startsWith(mark));
    const next = [...kept, ...(line ? [line] : [])].filter((l) => l.trim() !== "").join("\n");
    if (next.length > STORY_CAPTION_MAX) {
      showDialog("Caption is full", "Shorten the caption to make room for this line.");
      return;
    }
    setCaption(next);
  };
  const onHubTool = () => {
    if (hubLine) return setLine(HUB_MARK, null);
    const hubs = (shownDetail.data?.item.safeZones ?? []).filter((h) => h.isActive);
    if (shownDetail.isPending && pick) {
      showDialog("One moment", "Still loading this listing's hubs. Try again in a second.");
      return;
    }
    if (hubs.length === 0) {
      showDialog("No Safe Hub on this listing", "Add a hub to the listing first, then you can show it here.");
      return;
    }
    if (hubs.length === 1) return setLine(HUB_MARK, `${HUB_MARK} Meet at ${hubs[0]!.name}`);
    showDialog(
      "Which hub?",
      "Pick where you'd like to meet.",
      [
        ...hubs.slice(0, 3).map((h) => ({ text: h.name, onPress: () => setLine(HUB_MARK, `${HUB_MARK} Meet at ${h.name}`) })),
        { text: "Cancel", style: "cancel" as const },
      ],
    );
  };

  return (
    <KeyboardAvoidingView style={s.dark} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {cover ? (
        <>
          <Image source={{ uri: sizedImage(cover, "thumb") }} contentFit="cover" blurRadius={40} style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.25)" }]} />
          <Image source={{ uri: sizedImage(cover, "full") }} contentFit="contain" style={StyleSheet.absoluteFill} transition={120} />
        </>
      ) : null}
      <View style={[StyleSheet.absoluteFill, s.shadeTop]} pointerEvents="none" />
      <View style={[s.shadeBottom]} pointerEvents="none" />

      <Tappable onPress={() => setStep("pick")} accessibilityRole="button" accessibilityLabel="Back to your listings" style={[s.round, { top: insets.top + 12, left: 14 }]} pressedStyle={s.pressedFade}>
        <CloseIcon size={20} stroke={2.2} color="#ffffff" />
      </Tappable>
      <View style={[s.tools, { top: insets.top + 12 }]}>
        <Tappable onPress={() => setEditingCaption(true)} accessibilityRole="button" accessibilityLabel="Add text" style={s.tool}>
          <View style={s.toolCircle}>
            <Text style={s.toolGlyph}>Aa</Text>
          </View>
          <Text style={s.toolLabel}>Text</Text>
        </Tappable>
        <Tappable onPress={onHubTool} accessibilityRole="button" accessibilityLabel={hubLine ? "Remove the hub line" : "Add where to meet"} accessibilityState={{ selected: !!hubLine }} style={s.tool}>
          <View style={[s.toolCircle, hubLine ? s.toolOn : null]}>
            <RdPin size={20} color={hubLine ? rd.ink : "#ffffff"} />
          </View>
          <Text style={s.toolLabel}>Hub</Text>
        </Tappable>
      </View>

      {/* The caption: drag and pinch it; tap it to type. No listing sticker
          (john, 30 Nov): the photo and the words carry the story. */}
      {!editingCaption ? (
        <Movable
          place={layout.caption}
          screen={{ width, height }}
          onChange={(p) => setLayout((l) => ({ ...l, caption: p }))}
          onTap={() => setEditingCaption(true)}
          style={{ width: width - 40 }}
        >
          <Text style={[s.caption, !caption && s.captionPlaceholder]} accessibilityRole="button" accessibilityLabel={caption ? `Caption: ${caption}. Tap to edit` : "Add a caption"}>
            {caption || "Tap to add a caption"}
          </Text>
        </Movable>
      ) : (
        <View style={[StyleSheet.absoluteFill, s.typing]}>
          <TextInput
            ref={captionRef}
            value={caption}
            onChangeText={(v) => setCaption(v.slice(0, STORY_CAPTION_MAX))}
            onBlur={() => setEditingCaption(false)}
            placeholder="Type a caption"
            placeholderTextColor="rgba(255,255,255,0.7)"
            multiline
            autoFocus
            maxLength={STORY_CAPTION_MAX}
            style={[s.caption, { marginTop: height * 0.28 }]}
            accessibilityLabel="Caption"
          />
          <Tappable onPress={() => setEditingCaption(false)} accessibilityRole="button" style={[s.doneTyping, { top: insets.top + 12 }]}>
            <Text style={s.doneTypingText}>Done</Text>
          </Tappable>
        </View>
      )}

      <View style={[s.bottom, { paddingBottom: insets.bottom + 16 }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
          {listings.map((it) => {
            const taken = inStory.has(it.id);
            const on = it.id === pick;
            return (
              <Tappable
                key={it.id}
                onPress={() => (taken ? showDialog("Already in your story", "This listing is already in your story.") : setSelected(it.id))}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${it.title}${taken ? ", already in your story" : ""}`}
                style={[s.thumb, on && s.thumbOn, { opacity: taken ? 0.4 : on ? 1 : 0.7 }]}
              >
                {it.images[0] ? <Image source={{ uri: sizedImage(it.images[0], "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
              </Tappable>
            );
          })}
        </ScrollView>
        <View style={s.actions}>
          <Tappable
            onPress={share}
            disabled={!pick || create.isPending}
            accessibilityRole="button"
            accessibilityLabel="Share to your story for 24 hours"
            accessibilityState={{ disabled: !pick || create.isPending }}
            style={[s.sharePill, (!pick || create.isPending) && { opacity: 0.5 }]}
            pressedStyle={s.pressedFade}
          >
            {create.isPending ? <ActivityIndicator color={rd.ink} /> : <Text style={s.shareText}>Share · 24h ›</Text>}
          </Tappable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

function Message({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: { label: string; onPress: () => void };
}) {
  return (
    <View style={s.center}>
      <Text style={[textStyle(type.emptyHeadline), s.centerText, { color: color.ink }]}>{title}</Text>
      <Text style={[textStyle(type.emptyBody), s.centerText, { color: color.inkSecondary }]}>{body}</Text>
      {action ? (
        <Tappable onPress={action.onPress} accessibilityRole="button" style={s.messageButton} pressedStyle={s.pressedFade}>
          <Text style={[textStyle(type.primaryButton), { color: color.onGreen }]}>{action.label}</Text>
        </Tappable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  dark: { flex: 1, backgroundColor: "#000" },
  paper: { flex: 1, backgroundColor: PAPER },
  pickHead: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingBottom: 6 },
  pickBack: { width: 42, height: 42, borderRadius: 21, backgroundColor: rd.white, alignItems: "center", justifyContent: "center", shadowColor: "#503c14", shadowOpacity: 0.12, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  pickTitle: { fontFamily: rf.display, fontSize: 21, color: rd.ink },
  pickNote: { backgroundColor: NOTE, borderRadius: 4, paddingVertical: 12, paddingHorizontal: 14, transform: [{ rotate: "-0.6deg" }], shadowColor: "#503c14", shadowOpacity: 0.12, shadowRadius: 5, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  pickNoteTape: { position: "absolute", top: -8, left: "50%", marginLeft: -28, width: 56, height: 16, backgroundColor: "rgba(240,190,40,0.85)", transform: [{ rotate: "-3deg" }], zIndex: 2 },
  pickNoteText: { fontFamily: rf.medium, fontSize: 14, lineHeight: 19, color: rd.ink },
  pickGrid: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 20, marginTop: 22 },
  pickPol: { backgroundColor: rd.white, padding: 6, paddingBottom: 9, borderRadius: 3, shadowColor: "#503c14", shadowOpacity: 0.16, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  pickTape: { position: "absolute", top: -8, left: "50%", marginLeft: -24, width: 48, height: 16, transform: [{ rotate: "-3deg" }], zIndex: 2 },
  pickPhoto: { backgroundColor: rd.control, overflow: "hidden" },
  pickStamp: { position: "absolute", right: 6, top: 6 },
  pickPolTitle: { fontFamily: rf.bold, fontSize: 13.5, color: rd.ink, marginTop: 7 },
  pickPolSub: { fontFamily: rf.regular, fontSize: 11.5, color: rd.muted, marginTop: 1 },
  pickBar: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 10, paddingHorizontal: 14, backgroundColor: PAPER, borderTopWidth: 1, borderTopColor: "#ebe3cf" },
  pickThumb: { width: 46, height: 46, padding: 3, backgroundColor: rd.white, overflow: "hidden", transform: [{ rotate: "-4deg" }], borderWidth: 3, borderColor: rd.white, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  shadeTop: { height: 160, bottom: undefined, backgroundColor: "rgba(0,0,0,0.25)" },
  shadeBottom: { position: "absolute", left: 0, right: 0, bottom: 0, height: 220, backgroundColor: "rgba(0,0,0,0.45)" },
  round: { position: "absolute", width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center" },
  tools: { position: "absolute", right: 12, gap: 14 },
  tool: { alignItems: "center", gap: 3 },
  toolCircle: { width: 42, height: 42, borderRadius: 21, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center" },
  toolGlyph: { fontFamily: rf.bold, fontSize: 16, color: "#ffffff" },
  toolOn: { backgroundColor: "#ffffff" },
  toolLabel: { fontFamily: rf.bold, fontSize: 10.5, color: "#ffffff" },
  caption: { textAlign: "center", fontFamily: rf.bold, fontSize: 22, color: "#ffffff", textShadowColor: "rgba(0,0,0,0.5)", textShadowRadius: 6, textShadowOffset: { width: 0, height: 2 } },
  bottom: { position: "absolute", left: 12, right: 12, bottom: 0, gap: 10 },
  thumb: { width: 54, height: 54, borderRadius: 10, overflow: "hidden", borderWidth: 2, borderColor: "transparent", backgroundColor: "rgba(255,255,255,0.12)" },
  thumbOn: { borderColor: "#ffffff" },
  actions: { flexDirection: "row", gap: 8 },
  whoPill: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: "rgba(255,255,255,0.16)", borderRadius: 999, paddingVertical: 12 },
  whoFace: { width: 22, height: 22, borderRadius: 11, overflow: "hidden", backgroundColor: "#cfe3c8", alignItems: "center", justifyContent: "center" },
  whoInitial: { fontFamily: rf.bold, fontSize: 9, color: rd.green },
  whoText: { fontFamily: rf.bold, fontSize: 14, color: "#ffffff" },
  captionPlaceholder: { color: "rgba(255,255,255,0.75)" },
  typing: { backgroundColor: "rgba(0,0,0,0.55)", paddingHorizontal: 20 },
  doneTyping: { position: "absolute", right: 14, backgroundColor: "#ffffff", borderRadius: 999, paddingVertical: 8, paddingHorizontal: 16 },
  doneTypingText: { fontFamily: rf.bold, fontSize: 14.5, color: rd.ink },
  sharePill: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#ffffff", borderRadius: 999, paddingVertical: 12 },
  shareText: { fontFamily: rf.bold, fontSize: 14.5, color: rd.ink },
  editBody: { padding: 16, gap: 10 },
  preview: { height: 380, borderRadius: 20, overflow: "hidden", backgroundColor: color.ink, justifyContent: "flex-end" },
  previewCaption: { marginHorizontal: 12, marginBottom: 8, padding: 10, borderRadius: 12, backgroundColor: "rgba(20,20,15,0.55)" },
  previewCard: { margin: 12, marginTop: 0, padding: 12, borderRadius: 14, backgroundColor: color.searchSurface },
  captionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 6 },
  root: { flex: 1, backgroundColor: color.surface },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: space.screenX - 10,
    paddingBottom: 6,
  },
  closeButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  pressedFade: { opacity: 0.7 },
  subcopy: { paddingHorizontal: space.screenX, paddingBottom: 10, color: color.inkSecondary },
  grid: { paddingHorizontal: space.browse.gridX, paddingBottom: 16, gap: space.browse.gridGap },

  selectedRing: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: radius.gridTile,
    borderWidth: 3,
    borderColor: color.green,
  },
  check: {
    position: "absolute",
    top: 8,
    left: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.green,
  },
  takenTag: {
    position: "absolute",
    top: 8,
    left: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.countdownPill,
    backgroundColor: color.captionFill,
  },

  footer: { paddingHorizontal: space.screenX, paddingTop: 12, gap: 6 },
  input: {
    minHeight: 44,
    maxHeight: 110,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.primaryButton,
    borderWidth: border.chip,
    borderColor: color.controlLine,
    backgroundColor: color.control,
    color: color.ink,
  },
  counter: { alignSelf: "flex-end", color: color.inkMuted },
  shareButton: {
    minHeight: size.control.primaryButton,
    borderRadius: radius.primaryButton,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.green,
  },
  shareDisabled: { opacity: 0.45 },

  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32, gap: 10 },
  centerText: { textAlign: "center" },
  messageButton: {
    marginTop: 8,
    minHeight: size.control.primaryButton,
    paddingHorizontal: 24,
    borderRadius: radius.primaryButton,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.green,
  },
});
