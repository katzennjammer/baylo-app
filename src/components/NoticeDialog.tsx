import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";

import type { MascotPose } from "../media/mascots";
import { rd, rf } from "../theme/redesign";
import { PopupActions, PopupButton, PopupSheet } from "./PopupSheet";

export function NoticeDialog({
  visible,
  title,
  body,
  icon,
  onDismiss,
  pose,
  hero,
  buttonLabel = "OK",
  listingPreview,
  onViewListing,
}: {
  visible: boolean;
  title: string;
  body: string;
  icon: React.ReactNode;
  onDismiss: () => void;
  pose?: MascotPose;
  hero?: React.ReactNode;
  buttonLabel?: string;
  listingPreview?: { title: string | null; photoUrl: string | null };
  onViewListing?: () => void;
}) {
  return (
    <PopupSheet
      visible={visible}
      title={title}
      message={body}
      icon={icon}
      pose={pose}
      hero={hero}
      liveSticker={listingPreview !== undefined}
      onDismiss={onDismiss}
      dismissLabel="Close"
    >
      {listingPreview ? (
        <View style={s.preview}>
          {listingPreview.photoUrl ? (
            <Image
              source={{ uri: listingPreview.photoUrl }}
              contentFit="cover"
              style={s.previewImage}
              accessible={false}
              accessibilityElementsHidden
              importantForAccessibility="no"
            />
          ) : null}
          <View style={s.previewCopy}>
            {listingPreview.title ? (
              <Text style={s.previewTitle} numberOfLines={1}>
                {listingPreview.title}
              </Text>
            ) : null}
            <Text style={s.previewStatus}>
              Live in the marketplace
            </Text>
          </View>
        </View>
      ) : null}

      {onViewListing ? (
        <PopupActions layout="row">
          <PopupButton
            label="Later"
            tone="secondary"
            onPress={onDismiss}
            containerStyle={s.secondarySlot}
          />
          <PopupButton
            label="See my listing"
            tone="primary"
            onPress={onViewListing}
            containerStyle={s.primarySlot}
          />
        </PopupActions>
      ) : (
        <PopupActions layout="single">
          <PopupButton label={buttonLabel} tone="primary" onPress={onDismiss} />
        </PopupActions>
      )}
    </PopupSheet>
  );
}

const s = StyleSheet.create({
  preview: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 16,
    padding: 8,
    borderRadius: 12,
    backgroundColor: rd.lineSoft,
  },
  previewImage: { width: 56, height: 56, borderRadius: 8 },
  previewCopy: { flex: 1, minWidth: 0 },
  previewTitle: { fontFamily: rf.semi, fontSize: 14.5, color: rd.ink },
  previewStatus: { fontFamily: rf.regular, fontSize: 12.5, color: rd.green, marginTop: 2 },
  secondarySlot: { flex: 35 },
  primarySlot: { flex: 65 },
});
