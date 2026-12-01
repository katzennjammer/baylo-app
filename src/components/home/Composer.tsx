import { useRouter } from "expo-router";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";

import { ImageIcon } from "../icons";
import { sizedImage } from "../../media/image-url";
import { tourTarget } from "../../tutorial/store";
import { color, font } from "../../theme/tokens";

/**
 * "What are you trading today?" (redesign phase 1, 29 Nov 2026). The way to
 * post now that the bottom bar and its green circle are gone: the row opens
 * the listing wizard, the same `/post-item` the circle pushed.
 */
export function Composer({ name, avatar }: { name: string | null | undefined; avatar: string | null | undefined }) {
  const router = useRouter();
  const open = () => router.push("/post-item");
  const initial = (name ?? "").trim().charAt(0).toUpperCase() || "?";
  return (
    <View ref={tourTarget("composer")} collapsable={false} style={s.wrap}>
      {avatar ? (
        <Image source={{ uri: sizedImage(avatar, "thumb") }} style={s.avatar} />
      ) : (
        <View style={[s.avatar, s.fallback]}>
          <Text style={s.initial}>{initial}</Text>
        </View>
      )}
      <Pressable
        onPress={open}
        style={s.field}
        accessibilityRole="button"
        accessibilityLabel="Post an item. What are you trading today?"
      >
        <Text style={s.placeholder} numberOfLines={1}>
          What are you trading today?
        </Text>
      </Pressable>
      <Pressable onPress={open} style={s.photo} accessibilityRole="button" accessibilityLabel="Post with photos">
        <ImageIcon size={24} stroke={1.9} color={color.green} />
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: color.surface,
  },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  fallback: { alignItems: "center", justifyContent: "center", backgroundColor: "#cfe3c8" },
  initial: { fontFamily: font.sansBold, fontSize: 16, color: color.forest },
  field: {
    flex: 1,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: color.divider,
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  placeholder: { fontFamily: font.sans, fontSize: 15, color: color.inkMuted },
  photo: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
});
