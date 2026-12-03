import { Image } from "expo-image";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { ActingOrg } from "../../api/organizations";
import { useProfileMe } from "../../api/profile";
import { MASCOT } from "../../media/mascots";
import { PHOTO_ERRORS, usePhotos } from "../../post/photos";
import { photoProblem, usePost, type Photo } from "../../post/state";
import { rd, rf } from "../../theme/redesign";
import { rules } from "../../theme/post-tokens";
import { showDialog } from "../dialog";
import { RdFace } from "../profile/RdProfile";
import { Tappable } from "../Tappable";
import { NOTE, PAPER, Ticket } from "../paper-kit";
import { PostCamera, PostGallery, PostPlus, rdPost } from "./rd-post";
import { useCountdown } from "./ui";

/**
 * Board 14, Post: photos. Who is posting, the photos in a grid (the first is
 * the cover), what the photo check thinks of any photo that needs a look,
 * Chiggy's tip, and Camera / Gallery.
 */
export function RdStepPhotos({ onOpenCamera, onSeeListing, actingShop, ownedShop, onSwitch }: {
  onOpenCamera: () => void;
  onSeeListing: (itemId: string) => void;
  /** The shop being posted as, if any. */
  actingShop?: ActingOrg;
  /** The shop this person owns, to offer the switch. */
  ownedShop?: ActingOrg;
  onSwitch: (orgId: string | null) => void;
}) {
  const { state, dispatch } = usePost();
  const { addFromGallery, retry, recheck, remove } = usePhotos();
  const me = useProfileMe();
  const user = me.data?.user;
  const [galleryDenied, setGalleryDenied] = useState(false);

  const photos = state.photos;
  const atLimit = photos.length >= rules.maxPhotos;
  const busy = photos.some((p) => p.upload === "uploading");

  const dupLimit = state.rateLimit?.action === "duplicate" ? state.rateLimit : null;
  const dupSeconds = useCountdown(dupLimit?.until ?? null, () => dispatch({ type: "rate-limit/clear" }));

  const openGallery = useCallback(async () => {
    const result = await addFromGallery();
    setGalleryDenied(result === "denied");
  }, [addFromGallery]);

  const askRemove = (p: Photo) => {
    showDialog("Remove this photo?", photos.indexOf(p) === 0 && photos.length > 1 ? "The next photo becomes the cover." : "You can add it again from your gallery.", [
      { text: "Keep", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => remove(p.id) },
    ]);
  };

  // The first photo the check has something to say about. One panel at a time.
  const flagged = photos.find((p) => p.dup === "warned" || p.dup === "self" || photoProblem(p) !== null || (p.dup === "running" && p.checkPaused)) ?? null;
  const flaggedIndex = flagged ? photos.indexOf(flagged) : -1;

  const name = actingShop?.name ?? user?.name ?? "";
  const switchTarget = actingShop ? { id: null, label: user?.name ? `switch to ${user.name.split(/\s+/)[0]}` : "switch to you" } : ownedShop?.verified ? { id: ownedShop.id, label: `switch to ${ownedShop.name}` } : null;

  const tile = (p: Photo | undefined, i: number, big = false) => {
    if (!p) {
      return atLimit ? <View key={`empty-${i}`} style={s.cell} /> : (
        <Tappable key={`add-${i}`} onPress={() => void openGallery()} disabled={busy} accessibilityRole="button" accessibilityLabel="Add another photo" style={[s.cell, s.add]}>
          <PostPlus />
          <Text style={s.addText}>Add</Text>
        </Tappable>
      );
    }
    const pct = p.dup === "warned" && p.confidencePct ? `${p.confidencePct}%` : null;
    const veil = p.upload !== "done" || p.dup === "failed" || p.rejected;
    return (
      <Tappable key={p.id} onPress={() => askRemove(p)} accessibilityRole="button" accessibilityLabel={`Photo ${i + 1}${i === 0 ? ", cover" : ""}. Tap to remove`} style={[s.cell, big && s.big]}>
        <Image source={{ uri: p.localUri }} contentFit="cover" style={s.img} transition={120} />
        {veil ? <View style={[StyleSheet.absoluteFill, s.veil]} /> : null}
        {i === 0 ? <View style={[s.badge, s.badgeTL, s.badgeDark]}><Text style={s.badgeTextLight}>Cover</Text></View> : null}
        {p.source === "camera" && p.upload === "done" && p.dup !== "failed" ? (
          <View style={[s.badge, s.badgeBL, s.badgeLight]}><Text style={s.badgeTextDark}>Photographed in Baylo</Text></View>
        ) : null}
        {pct ? <View style={[s.badge, s.badgeTR, s.badgeYellow]}><Text style={s.badgePct}>{pct}</Text></View> : null}
        {p.upload === "uploading" ? <Text style={s.state}>{`${Math.floor(p.progress * 100)}%`}</Text> : null}
        {p.upload === "failed" || p.dup === "failed" || p.rejected ? <Text style={s.state}>Not added</Text> : null}
      </Tappable>
    );
  };

  return (
    <View style={rdPost.body}>
      {name ? (
        <View style={rdPost.row}>
          <RdFace uri={actingShop ? actingShop.logoUrl : user?.avatar} name={name} size={40} bg={actingShop ? "#f4efe4" : "#cfe3c8"} ink={actingShop ? rd.ink : rd.green} letters={actingShop ? 2 : 1} fontSize={16} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.who} numberOfLines={1}>{name}</Text>
            <Text style={rdPost.small} numberOfLines={1}>
              {actingShop ? "Posting as your shop" : "Posting as you"}
              {switchTarget ? (
                <Text onPress={() => onSwitch(switchTarget.id)} style={{ color: rd.green, fontFamily: rf.semi }}>{` · ${switchTarget.label}`}</Text>
              ) : null}
            </Text>
          </View>
        </View>
      ) : null}

      {photos.length === 0 ? (
        <Tappable onPress={() => void openGallery()} accessibilityRole="button" accessibilityLabel="Add photos" style={[s.add, s.empty]}>
          <PostPlus size={30} />
          <Text style={s.addText}>Add photos</Text>
          <Text style={[rdPost.small, { textAlign: "center", paddingHorizontal: 30 }]}>{`Up to ${rules.maxPhotos}. The first one is the cover.`}</Text>
        </Tappable>
      ) : (
        <View style={{ gap: 6 }}>
          <View style={s.grid}>
            <View style={{ flex: 2 }}>{tile(photos[0], 0, true)}</View>
            <View style={{ flex: 1, gap: 6 }}>
              {tile(photos[1], 1)}
              {photos[1] ? tile(photos[2], 2) : <View style={s.cell} />}
            </View>
          </View>
          {photos.length >= 3 ? (
            <View style={[s.grid, { height: 110 }]}>
              {[3, 4].map((i) => <View key={i} style={{ flex: 1 }}>{tile(photos[i], i)}</View>)}
              <View style={{ flex: 1 }} />
            </View>
          ) : null}
        </View>
      )}

      {flagged ? (
        <PhotoNote
          photo={flagged}
          index={flaggedIndex}
          seconds={dupSeconds}
          onKeep={() => dispatch({ type: "photo/patch", id: flagged.id, patch: { dup: "passed" } })}
          onTakeOwn={onOpenCamera}
          onChooseAnother={() => void openGallery()}
          onRetry={() => retry(flagged.id)}
          onRecheck={() => recheck(flagged.id)}
          onRemove={() => remove(flagged.id)}
          onSeeListing={() => flagged.match && onSeeListing(flagged.match.id)}
        />
      ) : null}

      {atLimit ? <Text style={rdPost.small}>{`That's the most, ${rules.maxPhotos} photos. Tap one to remove it.`}</Text> : null}
      {galleryDenied ? <Text style={rdPost.small}>Baylo needs permission to open your photos. You can allow it in your phone settings, or use the camera.</Text> : null}

      {/* Round 2 (3 Dec 2026): the tip is a taped yellow note with Chiggy as a
          sticker. Only the note changed; the rest of the step stays. */}
      <View style={s.tip}>
        <View style={s.tipTape} />
        <Image source={MASCOT.box} contentFit="contain" style={s.tipChiggy} accessibilityIgnoresInvertColors />
        <View style={{ flex: 1 }}>
          <Text style={s.tipHead}>A tip from Chiggy</Text>
          <Text style={s.tipText}>Photos you take in Baylo are never flagged as copies.</Text>
        </View>
      </View>

      <View style={s.pickers}>
        <Tappable onPress={onOpenCamera} disabled={atLimit || busy} accessibilityRole="button" style={[s.picker, (atLimit || busy) && { opacity: 0.5 }]}>
          <PostCamera />
          <Text style={s.pickerText}>Camera</Text>
        </Tappable>
        <Tappable onPress={() => void openGallery()} disabled={atLimit || busy} accessibilityRole="button" style={[s.picker, (atLimit || busy) && { opacity: 0.5 }]}>
          <PostGallery />
          <Text style={s.pickerText}>Gallery</Text>
        </Tappable>
      </View>
    </View>
  );
}

/** What the photo check says about one photo, with what you can do about it. */
function PhotoNote({ photo, index, seconds, onKeep, onTakeOwn, onChooseAnother, onRetry, onRecheck, onRemove, onSeeListing }: {
  photo: Photo;
  index: number;
  seconds: number;
  onKeep: () => void;
  onTakeOwn: () => void;
  onChooseAnother: () => void;
  onRetry: () => void;
  onRecheck: () => void;
  onRemove: () => void;
  onSeeListing: () => void;
}) {
  const n = index + 1;
  let title: string;
  let body: string;
  let buttons: { label: string; onPress: () => void; main?: boolean; disabled?: boolean }[];
  let warn = true;

  if (photo.rejected) {
    title = `Photo ${n} can't be used`;
    body = photo.rejected === "too-large" ? PHOTO_ERRORS.tooLarge : PHOTO_ERRORS.unsupported;
    buttons = [{ label: "Remove it", onPress: onRemove }, { label: "Choose another", onPress: onChooseAnother, main: true }];
  } else if (photo.upload === "failed") {
    title = `Photo ${n} didn't finish uploading`;
    body = "It's still on your phone. Check your data or Wi-Fi and send it again.";
    buttons = [{ label: "Remove it", onPress: onRemove }, { label: "Try again", onPress: onRetry, main: true }];
  } else if (photo.dup === "failed") {
    title = `Photo ${n} matches a photo already on Baylo`;
    body = `Baylo's photo check is ${photo.confidencePct ? `${photo.confidencePct}% ` : ""}sure it's another trader's photo, so it won't be posted. Your other photos and details are kept.`;
    buttons = [{ label: "Choose another", onPress: onChooseAnother }, { label: "Take my own photo", onPress: onTakeOwn, main: true }];
  } else if (photo.dup === "running" && photo.checkPaused) {
    title = `Photo ${n} is waiting for its check`;
    body = "You added photos quickly, so the check paused for a moment. Nothing you filled in was lost.";
    buttons = [{ label: seconds > 0 ? `Check again in ${seconds}s` : "Check again", onPress: onRecheck, main: true, disabled: seconds > 0 }];
    warn = false;
  } else if (photo.dup === "self") {
    title = photo.sameItem ? `Photo ${n} looks like your own listing` : `You used photo ${n} before`;
    body = photo.sameItem
      ? "It looks like an item you already have up. Posting one item twice isn't allowed: if it's the same, edit that listing instead."
      : "It's from one of your own listings. That's fine if you're posting the same item again.";
    buttons = [
      ...(photo.match ? [{ label: "See listing", onPress: onSeeListing }] : []),
      { label: photo.sameItem ? "It's a different item" : "Keep it", onPress: onKeep, main: true },
    ];
    warn = false;
  } else {
    const pct = photo.confidencePct ?? null;
    title = pct ? `Photo ${n} is ${pct}% similar to another listing` : `Photo ${n} looks like another listing`;
    body = pct
      ? `Baylo's photo check is ${pct}% sure it matches a photo already on Baylo. That's not enough to block it: similar items look alike. You can keep it, and your listing will say "${pct}% similar to another listing".`
      : "It looks close to a photo already on Baylo, but not the same. Similar items look alike, so you can keep it.";
    buttons = [{ label: "Keep it", onPress: onKeep }, { label: "Take my own photo", onPress: onTakeOwn, main: true }];
  }

  return (
    <View style={[s.note, { borderTopColor: warn ? "#e9b949" : rd.line }]}>
      <Text style={[s.noteTitle, !warn && { color: rd.ink }]}>{title}</Text>
      <Text style={s.noteBody}>{body}</Text>
      <View style={s.noteBtns}>
        {buttons.map((b) => (
          <Ticket key={b.label} label={b.label} tone={b.main ? "yellow" : "white"} onPress={b.onPress} disabled={b.disabled} height={44} cutFrom={PAPER} style={{ flex: 1 }} textStyle={{ fontSize: 14.5 }} />
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  who: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  grid: { flexDirection: "row", gap: 6, height: 226 },
  cell: { flex: 1, borderRadius: 12, overflow: "hidden" },
  big: { height: 226 },
  img: { width: "100%", height: "100%" },
  veil: { backgroundColor: "rgba(255,255,255,0.45)" },
  add: { borderWidth: 2, borderStyle: "dashed", borderColor: "#b9c2b3", alignItems: "center", justifyContent: "center", gap: 4 },
  addText: { fontFamily: rf.bold, fontSize: 13, color: rd.green },
  empty: { height: 226, borderRadius: 12 },
  badge: { position: "absolute", borderRadius: 6, paddingVertical: 3, paddingHorizontal: 7 },
  badgeTL: { left: 8, top: 8 },
  badgeBL: { left: 8, bottom: 8 },
  badgeTR: { right: 6, top: 6, paddingVertical: 2, paddingHorizontal: 6 },
  badgeDark: { backgroundColor: rd.scrimBadge },
  badgeLight: { backgroundColor: rd.lineSoft },
  badgeYellow: { backgroundColor: rd.yellow },
  badgeTextLight: { fontFamily: rf.bold, fontSize: 11.5, color: rd.white },
  badgeTextDark: { fontFamily: rf.bold, fontSize: 11.5, color: rd.ink },
  badgePct: { fontFamily: rf.bold, fontSize: 11, color: rd.ink },
  state: { position: "absolute", alignSelf: "center", top: "45%", fontFamily: rf.bold, fontSize: 13, color: rd.ink },
  note: { borderTopWidth: 3, paddingTop: 10, gap: 6 },
  noteTitle: { fontFamily: rf.bold, fontSize: 15, color: "#7a5a06" },
  noteBody: { fontFamily: rf.regular, fontSize: 13.5, lineHeight: 18.9, color: rd.ink2 },
  noteBtns: { flexDirection: "row", gap: 8, marginTop: 4 },
  noteBtn: { flex: 1, borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  noteBtnText: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  tip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 8,
    backgroundColor: NOTE,
    borderRadius: 4,
    paddingVertical: 10,
    paddingLeft: 8,
    paddingRight: 12,
    transform: [{ rotate: "-1deg" }],
    shadowColor: "#503c14",
    shadowOpacity: 0.14,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  tipTape: { position: "absolute", top: -8, left: "50%", marginLeft: -24, width: 48, height: 15, backgroundColor: "rgba(240,190,40,0.85)", transform: [{ rotate: "-3deg" }], zIndex: 2 },
  tipChiggy: { width: 58, height: 58, transform: [{ rotate: "-6deg" }] },
  tipHead: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  tipText: { fontFamily: rf.regular, fontSize: 13.5, lineHeight: 18.2, color: "#3a3d36", marginTop: 1 },
  pickers: { flexDirection: "row", gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: rd.line, marginHorizontal: -16, paddingHorizontal: 16 },
  picker: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: rd.control, borderRadius: 10, paddingVertical: 12 },
  pickerText: { fontFamily: rf.bold, fontSize: 14.5, color: rd.ink },
});
