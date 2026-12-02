import { Image } from "expo-image";
import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { Item } from "../../api/types";
import { bracketLabel, bracketNeedsPremium, bracketOf, type Bracket } from "../../lib/brackets";
import { bracketsBeyondReach } from "../../lib/gap";
import { useListingPlace } from "../../lib/listing-distance";
import { sizedImage } from "../../media/image-url";
import { usePhotoRetry } from "../../media/usePhotoRetry";
import { PAPER } from "../paper-kit";
import { rd, rf } from "../../theme/redesign";
import { CountdownPill } from "../CountdownPill";
import { ImageIcon, LockIcon } from "../icons";
import { ReloadPhotoButton } from "../ReloadPhotoButton";
import { RdCheckBadge } from "./glyphs";
import { Tappable } from "../Tappable";

/**
 * One Market tile, as board 2 draws it (redesign phase 2, 29 Nov 2026): the
 * photo with rounded corners and no card around it, then three lines:
 *
 *   Bracket 2 · From a trader you know     green, bold, 12
 *   Canon EOS M50 with kit lens            semibold, 14
 *   Pusok                                  muted, 12
 *
 * The first line's second half is the reason the tile is here: the server's
 * recommendation reason when the tile came from "Picked for you", else
 * "Your listing", else the condition. A tile more than one bracket above the
 * viewer's best item fades to 45% and says "Out of reach for now"; it still
 * opens, exactly as "Why some listings look faded" explains.
 *
 * The place is the listing's hub city or the owner's town (listingArea),
 * plus "· 2 km" when the phone already knows where it is and the listing
 * has a pickup point or hubs (useListingPlace, 30 Nov 2026).
 */
export const MarketTile = memo(function MarketTile({
  item,
  width,
  onPress,
  reach,
  viewerId,
  reason,
  shop = false,
  cutFrom = PAPER,
}: {
  item: Item;
  width: number;
  onPress: (item: Item) => void;
  reach: Bracket | null;
  viewerId: string | null;
  reason?: string | null;
  /** Board 2h (Shops only): the bracket on the photo, then the shop's name with its check. */
  shop?: boolean;
  /** What the seam's notches are cut out of: the paper behind the grid. */
  cutFrom?: string;
}) {
  const cover = item.images[0];
  const photo = usePhotoRetry(cover);
  const own = viewerId !== null && item.owner.id === viewerId;
  const bracket = item.valueLeaves === null ? null : bracketOf(item.valueLeaves);
  const faded =
    !own && reach != null && item.valueLeaves !== null && bracketsBeyondReach(item.valueLeaves, reach) > 0;
  const premiumLock = faded && bracket !== null && bracketNeedsPremium(bracket);
  const why = own ? "Your listing" : faded ? "Out of reach for now" : reason?.trim() || item.conditionLabel;
  const top = bracket !== null ? `${bracketLabel(bracket)} · ${why}` : why;
  const area = useListingPlace(item);
  const perishable = item.perishable ?? null;

  // Market C (john, 2 Dec 2026): a ticket. The photo with its bracket on a
  // yellow label, a perforated seam with a notch cut from each side, then the
  // why, the title and the place.
  const photoH = shop ? 118 : 140;
  return (
    <Tappable
      onPress={() => onPress(item)}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}. ${top}.${area ? ` ${area}.` : ""}`}
      style={[s.tile, { width }, faded && s.faded]}
      pressedStyle={s.pressed}
    >
      <View style={[s.photoBox, { height: photoH }]}>
        {cover && !photo.failed ? (
          <Image
            key={photo.key}
            source={{ uri: sizedImage(cover, "card") }}
            contentFit="cover"
            style={s.photo}
            transition={120}
            onError={photo.onError}
          />
        ) : (
          <View style={s.photoFailed}>
            <ImageIcon size={24} stroke={1.8} color={rd.muted} />
            {cover ? <ReloadPhotoButton onPress={photo.retry} /> : null}
          </View>
        )}
        {premiumLock ? (
          <View style={s.lock} pointerEvents="none">
            <LockIcon size={13} stroke={2.2} color={rd.white} />
          </View>
        ) : null}
        {bracket !== null && !perishable ? (
          <View style={s.bracket} pointerEvents="none">
            <Text style={s.bracketText}>{`BRACKET ${bracket}`}</Text>
          </View>
        ) : null}
        {perishable ? (
          <View style={s.countdown} pointerEvents="none" importantForAccessibility="no-hide-descendants">
            <CountdownPill expiresAt={perishable.expiresAt} expired={perishable.expired} />
          </View>
        ) : null}
      </View>
      <View pointerEvents="none" style={[s.notch, { left: -7, top: photoH - 7, backgroundColor: cutFrom }]} />
      <View pointerEvents="none" style={[s.notch, { right: -7, top: photoH - 7, backgroundColor: cutFrom }]} />
      <View style={s.info}>
        {shop ? null : (
          <Text style={[s.reason, { color: faded ? rd.muted : own || reason?.trim() ? rd.green : rd.muted }]} numberOfLines={1}>
            {perishable && bracket !== null ? `${bracketLabel(bracket)} · ${why}` : why}
          </Text>
        )}
        <Text style={s.title} numberOfLines={2}>
          {item.title}
        </Text>
        {shop && item.owner.org ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Text style={s.shopName} numberOfLines={1}>{item.owner.org.name}</Text>
            {item.owner.org.verified ? <RdCheckBadge size={13} /> : null}
          </View>
        ) : null}
        {area ? (
          <Text style={s.place} numberOfLines={1}>
            {area}
          </Text>
        ) : null}
      </View>
    </Tappable>
  );
});

const s = StyleSheet.create({
  tile: {
    backgroundColor: rd.white,
    borderRadius: 12,
    shadowColor: "#503c14",
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  faded: { opacity: 0.5 },
  pressed: { opacity: 0.8 },
  photoBox: { borderTopLeftRadius: 12, borderTopRightRadius: 12, overflow: "hidden", backgroundColor: rd.control },
  photo: { width: "100%", height: "100%" },
  photoFailed: { flex: 1, alignItems: "center", justifyContent: "center", gap: 6 },
  lock: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: rd.scrimBadge,
    alignItems: "center",
    justifyContent: "center",
  },
  countdown: { position: "absolute", left: 6, bottom: 6, right: 6 },
  notch: { position: "absolute", width: 14, height: 14, borderRadius: 7 },
  info: { marginHorizontal: 8, paddingTop: 8, paddingBottom: 10, paddingHorizontal: 2, borderTopWidth: 2, borderStyle: "dashed", borderColor: "#e6dcc4", gap: 2 },
  reason: { fontFamily: rf.bold, fontSize: 11.5 },
  title: { fontFamily: rf.semi, fontSize: 13.5, lineHeight: 17, color: rd.ink },
  place: { fontFamily: rf.regular, fontSize: 11.5, color: rd.muted },
  shopName: { flexShrink: 1, fontFamily: rf.semi, fontSize: 12, color: rd.ink },
  bracket: { position: "absolute", left: 8, bottom: 8, backgroundColor: rd.yellow, borderRadius: 4, paddingHorizontal: 7, paddingVertical: 2 },
  bracketText: { fontFamily: rf.display, fontSize: 10.5, letterSpacing: 0.5, color: rd.ink },
});
