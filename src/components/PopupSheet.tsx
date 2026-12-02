import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle,
  useWindowDimensions,
  View,
} from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MASCOT, type MascotPose } from "../media/mascots";
import { rd, rf } from "../theme/redesign";
import { Tappable } from "./Tappable";

type PopupSheetProps = {
  visible: boolean;
  title: string;
  message?: string;
  icon?: ReactNode;
  pose?: MascotPose;
  /**
   * Art for the big circle in place of the duck -- a badge's own image, say.
   * With `pose` too, the pose still drives the entrance bounce; `hero` wins
   * what is drawn.
   */
  hero?: ReactNode;
  liveSticker?: boolean;
  onDismiss?: () => void;
  dismissLabel?: string;
  children?: ReactNode;
};

export function PopupSheet({
  visible,
  title,
  message,
  icon,
  pose,
  hero,
  liveSticker = false,
  onDismiss,
  dismissLabel,
  children,
}: PopupSheetProps) {
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const sheetY = useRef(new Animated.Value(height)).current;
  const scrimOpacity = useRef(new Animated.Value(0)).current;
  const mascotScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (alive) setReduceMotion(enabled);
    });
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => {
      alive = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!visible) {
      sheetY.setValue(height);
      scrimOpacity.setValue(0);
      return;
    }

    if (reduceMotion === null) return;
    if (reduceMotion) {
      sheetY.setValue(0);
      scrimOpacity.setValue(1);
      return;
    }

    sheetY.setValue(height);
    scrimOpacity.setValue(0);
    const animation = Animated.parallel([
      Animated.timing(sheetY, {
        toValue: 0,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(scrimOpacity, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [height, reduceMotion, scrimOpacity, sheetY, visible]);

  useEffect(() => {
    if (!visible || !pose || reduceMotion !== false) {
      mascotScale.setValue(1);
      return;
    }

    mascotScale.setValue(0.8);
    const animation = Animated.sequence([
      Animated.timing(mascotScale, {
        toValue: 1.05,
        duration: 180,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.spring(mascotScale, {
        toValue: 1,
        speed: 20,
        bounciness: 5,
        useNativeDriver: true,
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [mascotScale, pose, reduceMotion, visible]);

  const posed = pose !== undefined || hero !== undefined;
  const errorPose = pose === "worry";

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onDismiss}
      statusBarTranslucent
    >
      <Pressable
        style={s.scrim}
        onPress={onDismiss}
        accessibilityRole={onDismiss ? "button" : undefined}
        accessibilityLabel={onDismiss ? dismissLabel : undefined}
      >
        <Animated.View pointerEvents="none" style={[s.scrimFill, { opacity: scrimOpacity }]} />
        <Animated.View style={[s.sheetFrame, { transform: [{ translateY: sheetY }] }]}>
          <Pressable
            onPress={() => {}}
            style={s.sheet}
            accessible={false}
            accessibilityViewIsModal
          >
            <View style={s.grab} />
            <ScrollView
              bounces={false}
              showsVerticalScrollIndicator={false}
              style={[s.scroll, { maxHeight: height - insets.top - 24 }]}
              contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 18 }]}
            >
              {posed ? (
                <Animated.View
                  pointerEvents="none"
                  accessible={false}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  style={[s.mascot, { transform: [{ scale: mascotScale }] }]}
                >
                  <View style={[s.mascotDisc, hero ? s.heroDisc : errorPose ? s.worryDisc : null]}>
                    {hero ? <View style={s.heroFrame}>{hero}</View> : pose ? <Image source={MASCOT[pose]} contentFit="contain" style={s.mascotImage} /> : null}
                  </View>
                  {liveSticker ? (
                    <View style={s.liveSticker} accessibilityElementsHidden importantForAccessibility="no">
                      <View style={s.liveDot} />
                      <Text style={s.liveStickerText}>Live</Text>
                    </View>
                  ) : null}
                </Animated.View>
              ) : null}
              {icon && !posed ? <View style={s.iconBadge}>{icon}</View> : null}
              <Text style={s.title} accessibilityRole="header">
                {title}
              </Text>
              {message ? <Text style={s.message}>{message}</Text> : null}
              {children}
            </ScrollView>
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

export function PopupActions({
  children,
  layout = "stacked",
}: {
  children: ReactNode;
  layout?: "single" | "row" | "stacked";
}) {
  return <View style={[s.actions, layout === "row" ? s.actionsRow : s.actionsStacked]}>{children}</View>;
}

export function PopupButton({
  label,
  tone,
  onPress,
  accessibilityLabel,
  containerStyle,
}: {
  label: string;
  tone: "primary" | "secondary" | "destructive";
  onPress: () => void;
  accessibilityLabel?: string;
  containerStyle?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[s.actionSlot, containerStyle]}>
      <Tappable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        style={[s.button, tone === "secondary" ? s.secondaryButton : tone === "destructive" ? s.destructiveButton : s.primaryButton]}
        pressedStyle={s.buttonPressed}
      >
        <Text style={[s.buttonText, tone === "secondary" ? s.secondaryText : tone === "destructive" ? s.destructiveText : s.primaryText]} numberOfLines={1}>
          {label}
        </Text>
      </Tappable>
    </View>
  );
}

/**
 * The redesign's sheet (30 Nov 2026): white, a grab handle, Chiggy in a soft
 * disc, flat buttons. The old cream sheet with a dark outline and an offset
 * shadow under every button is gone; this is the one look every dialog,
 * notice and failure popup now shares.
 */
const s = StyleSheet.create({
  scrim: { flex: 1, justifyContent: "flex-end" },
  scrimFill: { ...StyleSheet.absoluteFill, backgroundColor: rd.sheetScrim },
  sheetFrame: { width: "100%", maxWidth: 520, alignSelf: "center" },
  sheet: {
    width: "100%",
    backgroundColor: rd.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 8,
  },
  grab: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: rd.chipLine },
  scroll: { flexGrow: 0 },
  content: { paddingHorizontal: 20, paddingTop: 18, alignItems: "stretch" },
  mascot: { alignSelf: "center", marginBottom: 14 },
  mascotDisc: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: "#f4f1e8",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  worryDisc: { backgroundColor: rd.redTrack },
  /** A badge (or any hero art): a white disc with the brand's green ring. */
  heroDisc: { backgroundColor: rd.white, borderWidth: 3, borderColor: rd.green },
  mascotImage: { width: 92, height: 92 },
  heroFrame: { width: 84, height: 84, borderRadius: 42, overflow: "hidden" },
  liveSticker: {
    position: "absolute",
    top: 4,
    right: -22,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    backgroundColor: rd.green,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: rd.white,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: rd.white },
  liveStickerText: { fontFamily: rf.bold, fontSize: 12, color: rd.white },
  iconBadge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: rd.control,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 12,
  },
  title: { fontFamily: rf.bold, fontSize: 19, lineHeight: 25, color: rd.ink, textAlign: "center" },
  message: {
    fontFamily: rf.regular,
    fontSize: 14.5,
    lineHeight: 21,
    color: rd.ink2,
    textAlign: "center",
    marginTop: 6,
  },
  actions: { marginTop: 20, gap: 8 },
  actionsRow: { flexDirection: "row" },
  actionsStacked: { flexDirection: "column", alignItems: "stretch" },
  actionSlot: { height: 48 },
  button: {
    width: "100%",
    height: 48,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  buttonText: { fontFamily: rf.bold, fontSize: 15 },
  primaryButton: { backgroundColor: rd.yellow },
  secondaryButton: { backgroundColor: rd.control },
  destructiveButton: { backgroundColor: rd.red },
  primaryText: { color: rd.ink },
  destructiveText: { color: rd.white },
  secondaryText: { color: rd.ink },
  buttonPressed: { opacity: 0.85 },
});
