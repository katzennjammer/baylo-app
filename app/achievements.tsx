import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MascotEmptyState } from "../src/components/MascotEmptyState";
import { Image as ExpoImage } from "expo-image";
import { useRouter } from "expo-router";

import { goBack } from "../src/lib/go-back";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError } from "../src/api/client";
import { DEFAULT_MAX_PROFILE_BADGES, fetchAchievements, updateDisplayedAchievements } from "../src/api/achievements";
import { RdScreenHead } from "../src/components/trades/RdScreenHead";
import { RdBadgeCircle } from "../src/components/profile/RdProfile";
import { rd, rf } from "../src/theme/redesign";
import { Tappable } from "../src/components/Tappable";
import { border, color, font, radius, size, space } from "../src/theme/tokens";
import { MASCOT } from "../src/media/mascots";
import { PAPER } from "../src/components/paper-kit";

/**
 * Achievements: every badge, and which of the earned ones show on the profile.
 * Reached from Settings and from the profile's badge shelf.
 *
 * BADGES LIVE ON THE PROFILE ONLY (13 Nov 2026). There used to be a second
 * choice here, "Beside your name on Home", which put one badge next to the
 * person's name on every Community post. That is gone: a post carries the
 * PREMIUM tag for members and nothing else. Every save still sends
 * `featuredAchievementId: null`, which also clears a choice made before.
 *
 * ── DRAWN LIKE SETTINGS (3 Oct 2026) ────────────────────────────────────────
 *
 * This was tinted, bordered cards with hand-written colours, a green Save
 * beside a heading, and a second card repeating that heading. Direction 1 has
 * no tinted card: badges are rows on the canvas with a hairline under each,
 * sections open with the shared SectionHeader, and every colour is a token.
 * What each control DOES is unchanged — tap an earned badge to put it on the
 * profile.
 *
 * Save moved to a bar at the foot, the app's primary button. It was at the
 * top, off screen by the time anyone had scrolled to a badge and tapped it.
 */


export default function AchievementsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const query = useQuery({ queryKey: ["achievements"], queryFn: fetchAchievements, staleTime: 30_000 });
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: updateDisplayedAchievements,
    onMutate: () => setSaveMessage(null),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["achievements"] }),
        queryClient.invalidateQueries({ queryKey: ["profile"] }),
        queryClient.invalidateQueries({ queryKey: ["home"] }),
      ]);
    },
    onError: (error) => {
      setSaveMessage({
        ok: false,
        text: error instanceof Error ? error.message : "Could not save your changes.",
      });
    },
  });
  const [selected, setSelected] = useState<string[]>([]);
  const [saveMessage, setSaveMessage] = useState<{ ok: boolean; text: string } | null>(null);
  // The server decides the shelf size; the app just honours it.
  const maxSlots = query.data?.maxProfileBadges ?? DEFAULT_MAX_PROFILE_BADGES;

  const savedSelected = (query.data?.achievements ?? [])
    .filter((item) => item.displayOrder !== null)
    .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
    .map((item) => item.id);
  const hasChanges =
    selected.length !== savedSelected.length ||
    selected.some((id, index) => id !== savedSelected[index]);

  useEffect(() => {
    if (query.data) {
      setSelected(
        query.data.achievements
          .filter((item) => item.displayOrder !== null)
          .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
          .map((item) => item.id),
      );

    }
  }, [query.data]);

  useEffect(() => {
    if (!saveMessage?.ok) return;
    const timeout = setTimeout(() => setSaveMessage(null), 4_000);
    return () => clearTimeout(timeout);
  }, [saveMessage]);

  // CHANGES SAVE AS YOU TAP (4 Nov 2026): no Save button. Each tap sends the
  // new choice; the toast says what changed and offers Undo.
  const [undo, setUndo] = useState<{ ids: string[] } | null>(null);
  const commit = (ids: string[], text: string) => {
    setUndo({ ids: selected });
    setSelected(ids);
    save.mutate(
      { achievementIds: ids, featuredAchievementId: null },
      { onSuccess: () => setSaveMessage({ ok: true, text }) },
    );
  };
  const nameOf = (id: string) => query.data?.achievements.find((a) => a.id === id)?.name ?? "That badge";

  function toggleSelected(id: string) {
    if (selected.includes(id)) {
      commit(selected.filter((value) => value !== id), `${nameOf(id)} is off your profile.`);
    } else if (selected.length < maxSlots) {
      commit([...selected, id], `${nameOf(id)} now shows on your profile.`);
    } else {
      setSaveMessage({ ok: false, text: `Your profile shows up to ${maxSlots}. Take one off first.` });
    }
  }

  const achievements = query.data?.achievements ?? [];
  const earned = achievements.filter((achievement) => achievement.unlocked);

  return (
    <View style={styles.screen}>
      <RdScreenHead
        title="Achievements"
        sub={query.data ? `${earned.length} of ${achievements.length} earned · tap to show up to ${maxSlots} on your profile` : "Milestones earned through real activity"}
        onBack={() => goBack(router)}
      />
      {query.isPending ? (
        <View style={styles.center}>
          <ActivityIndicator color={rd.green} />
        </View>
      ) : query.isError ? (
        <MascotEmptyState
          pose="worry"
          size={96}
          title="Could not load achievements"
          message={query.error instanceof ApiError ? query.error.message : "Try again in a moment."}
          action={{ label: "Try again", onPress: () => void query.refetch() }}
        />
      ) : (
        <>
          {/* Board 8d: what is on your profile now, then every badge. */}
          <View style={styles.onRow}>
            <Text style={styles.onTitle}>{`On your profile · ${selected.length} of ${maxSlots}`}</Text>
            <View style={styles.onMinis}>
              {selected.map((id, i) => {
                const a = achievements.find((x) => x.id === id);
                return a ? <RdBadgeCircle key={id} badge={a} index={achievements.indexOf(a)} size={28} /> : <View key={`${id}${i}`} />;
              })}
            </View>
          </View>
          <ScrollView contentContainerStyle={styles.grid}>
            {achievements.map((a, i) => {
              const on = selected.includes(a.id);
              const locked = !a.unlocked;
              const progress = Math.min(a.progress, a.threshold);
              return (
                <Tappable
                  key={a.id}
                  onPress={() => toggleSelected(a.id)}
                  disabled={locked}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on, disabled: locked }}
                  accessibilityLabel={`${a.name}. ${a.description}. ${locked ? `${progress} of ${a.threshold}, locked` : on ? "On your profile" : "Earned"}`}
                  style={[styles.card, on && styles.cardOn]}
                >
                  {on ? <View style={styles.onPill}><Text style={styles.onPillText}>On profile</Text></View> : null}
                  <RdBadgeCircle badge={a} index={i} size={58} locked={locked} />
                  <Text style={styles.cardName} numberOfLines={2}>{a.name}</Text>
                  <Text style={styles.cardBody} numberOfLines={3}>{a.description}</Text>
                  {locked ? (
                    <View style={{ alignSelf: "stretch" }}>
                      <View style={styles.track}><View style={[styles.fill, { width: `${a.threshold > 0 ? Math.round((progress / a.threshold) * 100) : 0}%` }]} /></View>
                      <Text style={styles.progress}>{`${progress} of ${a.threshold} · locked`}</Text>
                    </View>
                  ) : (
                    <Text style={styles.earned}>Earned</Text>
                  )}
                </Tappable>
              );
            })}
            {achievements.length === 0 ? (
              <MascotEmptyState pose="celebrate" size={110} title="No badges yet" message="Achievements appear here once they are added." />
            ) : null}
          </ScrollView>

          {/* Saved: a small toast with the duck, and Undo. */}
          {saveMessage ? (
            <View style={[styles.toast, { bottom: Math.max(insets.bottom, 12) + 8 }]} accessibilityLiveRegion="polite">
              {saveMessage.ok ? <ExpoImage source={MASCOT.celebrateTrimmed} contentFit="contain" style={styles.toastDuck} accessible={false} /> : null}
              <View style={{ flex: 1 }}>
                {saveMessage.ok ? <Text style={styles.toastTitle}>Saved</Text> : null}
                <Text style={styles.toastBody}>{saveMessage.text}</Text>
              </View>
              {saveMessage.ok && undo ? (
                <Tappable
                  onPress={() => {
                    const back = undo;
                    setUndo(null);
                    setSelected(back.ids);
                    save.mutate(
                      { achievementIds: back.ids, featuredAchievementId: null },
                      { onSuccess: () => setSaveMessage({ ok: true, text: "Change undone." }) },
                    );
                  }}
                  accessibilityRole="button"
                  style={styles.undo}
                >
                  <Text style={styles.undoText}>Undo</Text>
                </Tappable>
              ) : null}
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

const BADGE = 48;

const toastStyles = {
  toast: {
    position: "absolute" as const,
    left: 16,
    right: 16,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: "#14140F",
  },
  toastDuck: { width: 40, height: 44 },
  toastTitle: { fontFamily: font.sansBold, fontSize: 14, color: "#FFFFFF" },
  toastBody: { fontFamily: font.sans, fontSize: 13, color: "#E8E6DE" },
  undo: { paddingHorizontal: 10, paddingVertical: 8 },
  undoText: { fontFamily: font.sansBold, fontSize: 14, color: "#7FD992" },
};

const styles = StyleSheet.create({
  onRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 12, paddingHorizontal: 16, paddingBottom: 4 },
  onTitle: { flex: 1, fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  onMinis: { flexDirection: "row", gap: 4 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10, paddingTop: 8, paddingHorizontal: 16, paddingBottom: 120 },
  card: { width: "48.5%", flexGrow: 1, backgroundColor: rd.white, borderRadius: 14, shadowColor: "#503c14", shadowOpacity: 0.07, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1, paddingTop: 14, paddingHorizontal: 10, paddingBottom: 10, alignItems: "center", gap: 6 },
  cardOn: { borderWidth: 2, borderColor: rd.ink, paddingTop: 13, paddingHorizontal: 9, paddingBottom: 9 },
  onPill: { position: "absolute", top: 8, right: 8, backgroundColor: rd.ink, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2, zIndex: 1 },
  onPillText: { fontFamily: rf.bold, fontSize: 10.5, color: rd.white },
  cardName: { fontFamily: rf.bold, fontSize: 13.5, color: rd.ink, textAlign: "center" },
  cardBody: { fontFamily: rf.regular, fontSize: 11.5, lineHeight: 15, color: rd.muted, textAlign: "center" },
  earned: { fontFamily: rf.bold, fontSize: 11.5, color: rd.green },
  track: { height: 5, borderRadius: 3, backgroundColor: rd.lineSoft, overflow: "hidden" },
  fill: { height: "100%", backgroundColor: "#e2a91b" },
  progress: { fontFamily: rf.regular, fontSize: 11, color: rd.muted, marginTop: 3, textAlign: "center" },
  preview: { gap: 10, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: color.controlLine, backgroundColor: color.searchSurface },
  previewHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  previewTitle: { fontFamily: font.sansBold, fontSize: 15, color: color.ink },
  previewCount: { fontFamily: font.sans, fontSize: 12, color: color.inkSecondary },
  slots: { flexDirection: "row", gap: 8 },
  slot: { flex: 1, aspectRatio: 1, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: color.greenWash, borderWidth: 2, borderColor: color.green, overflow: "hidden" },
  slotEmpty: { backgroundColor: "transparent", borderColor: color.dashed, borderStyle: "dashed" },
  groupTitle: { marginHorizontal: 4, fontFamily: font.sansBold, fontSize: 13, color: color.inkSecondary },
  earnedGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  earnedTile: { width: "31.5%", alignItems: "center", gap: 6, paddingVertical: 12, paddingHorizontal: 6, borderRadius: 16, borderWidth: 1, borderColor: color.controlLine, backgroundColor: color.searchSurface },
  earnedTileOn: { borderColor: color.green, borderWidth: 2, backgroundColor: color.greenWash },
  earnedName: { fontFamily: font.sansBold, fontSize: 12, textAlign: "center", color: color.ink },
  earnedCheck: { position: "absolute", right: 6, top: 6, width: 20, height: 20, borderRadius: 10, backgroundColor: color.green, alignItems: "center", justifyContent: "center" },
  notYet: { borderRadius: 16, borderWidth: 1, borderColor: color.controlLine, backgroundColor: color.searchSurface, overflow: "hidden" },
  notYetRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 10 },
  notYetLine: { borderTopWidth: 1, borderTopColor: color.divider },
  notYetIcon: { width: 40, height: 40, borderRadius: 10, backgroundColor: "#EFEDE5", alignItems: "center", justifyContent: "center" },
  notYetName: { fontFamily: font.sansSemi, fontSize: 14, color: color.ink },
  notYetSub: { fontFamily: font.sans, fontSize: 12, color: color.inkSecondary },
  notYetProgress: { fontFamily: font.sansBold, fontSize: 13, color: color.forest },
  ...toastStyles,
  screen: { flex: 1, backgroundColor: PAPER },
  gutter: { paddingHorizontal: space.screenX },

  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.home.searchGap },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: size.control.trendingChip,
    paddingHorizontal: size.control.trendingChipX,
    borderRadius: radius.trendingChip,
    borderWidth: border.chip,
    borderColor: color.controlLine,
  },
  chipOn: { borderColor: color.forest, backgroundColor: color.greenWash },

  // Settings' row, with a hairline over the first so the list is closed at
  // both ends under a section subtitle.
  list: { borderTopWidth: border.hairline, borderTopColor: color.divider },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.home.tileBody,
    paddingHorizontal: space.screenX,
    paddingVertical: space.home.tileBody,
    borderBottomWidth: border.hairline,
    borderBottomColor: color.divider,
  },
  rowOn: { backgroundColor: color.greenWash },
  held: { backgroundColor: color.control },
  badge: {
    width: BADGE,
    height: BADGE,
    borderRadius: radius.spotlightLogo,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.control,
  },
  badgeSelected: { borderWidth: border.chip, borderColor: color.forest },
  rowBody: { flex: 1, minWidth: 0, gap: 2 },
  selectionCount: { paddingHorizontal: space.screenX, paddingBottom: space.home.tileBody, color: color.inkSecondary },

  footer: {
    gap: space.home.searchGap,
    paddingHorizontal: space.screenX,
    paddingTop: space.home.tileBody,
    borderTopWidth: border.hairline,
    borderTopColor: color.divider,
    backgroundColor: color.surface,
  },
  save: {
    height: size.control.primaryButton,
    borderRadius: radius.primaryButton,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.green,
  },
  saving: { flexDirection: "row", alignItems: "center", gap: space.home.searchGap },
  buttonHeld: { opacity: 0.7 },

  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28 },
  errorTitle: { color: color.ink, textAlign: "center" },
  errorBody: { color: color.inkSecondary, textAlign: "center", marginTop: 8 },
  retry: {
    marginTop: 18,
    height: size.control.primaryButton,
    paddingHorizontal: size.control.errorRetryX,
    borderRadius: radius.primaryButton,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.green,
  },
  empty: { color: color.inkSecondary, textAlign: "center", paddingVertical: 40 },

  ink: { color: color.ink },
  secondary: { color: color.inkSecondary },
  muted: { color: color.inkMuted },
  stale: { color: color.inkStale },
  dimmed: { opacity: 0.4 },
  forest: { color: color.forest },
  urgent: { color: color.urgent },
  onGreen: { color: color.onGreen },
});
