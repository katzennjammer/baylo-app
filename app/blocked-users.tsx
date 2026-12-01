import { useState } from "react";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useBlockedUsers, useUnblockUser, type BlockedUser } from "../src/api/account";
import { showDialog } from "../src/components/dialog";
import { RdBack, RdSearch } from "../src/components/market/glyphs";
import { MascotEmptyState } from "../src/components/MascotEmptyState";
import { dayOf, RdFace } from "../src/components/profile/RdProfile";
import { Tappable } from "../src/components/Tappable";
import { goBack } from "../src/lib/go-back";
import { MASCOT } from "../src/media/mascots";
import { rd, rf } from "../src/theme/redesign";

/**
 * BLOCKED ACCOUNTS (board A5). A search pill, the people you blocked with
 * Unblock, and Chiggy saying what a block does.
 */
export default function BlockedUsersScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { data, isPending, isError, isRefetching, refetch } = useBlockedUsers();
  const unblock = useUnblockUser();
  const [query, setQuery] = useState("");

  function confirmUnblock(block: BlockedUser) {
    showDialog(
      `Unblock ${block.user.name}?`,
      "Their listings and posts will show up for you again, and you will be able to message each other.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Unblock",
          style: "destructive",
          onPress: () =>
            unblock.mutate(block.user.id, {
              onError: () => showDialog("Could not unblock", "Check your connection and try again."),
            }),
        },
      ],
    );
  }

  const q = query.trim().toLowerCase();
  const shown = (data ?? []).filter((b) => !q || b.user.name.toLowerCase().includes(q));

  return (
    <View style={s.screen}>
      <View style={[s.top, { paddingTop: insets.top + 8 }]}>
        <Tappable onPress={() => goBack(router)} accessibilityRole="button" accessibilityLabel="Back" style={s.back}>
          <RdBack size={22} color={rd.ink} />
        </Tappable>
        <Text style={s.title} accessibilityRole="header">Blocked accounts</Text>
      </View>

      <ScrollView
        contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 32 }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={rd.green} />}
      >
        {isPending ? (
          <ActivityIndicator color={rd.green} style={{ marginTop: 40 }} />
        ) : isError && !data ? (
          <MascotEmptyState pose="worry" size={90} title="Could not load your blocked accounts" message="Check your connection and try again." action={{ label: "Try again", onPress: () => void refetch() }} />
        ) : (
          <>
            {data && data.length > 0 ? (
              <>
                <View style={s.search}>
                  <RdSearch size={18} color={rd.muted} />
                  <TextInput value={query} onChangeText={setQuery} placeholder="Search blocked accounts" placeholderTextColor={rd.muted} style={s.searchInput} accessibilityLabel="Search blocked accounts" />
                </View>
                <View style={s.section}>
                  <Text style={s.sectionTitle}>{`Blocked · ${data.length}`}</Text>
                  <View style={s.card}>
                    {shown.length === 0 ? <Text style={s.none}>No one by that name.</Text> : null}
                    {shown.map((block, i) => {
                      const busy = unblock.isPending && unblock.variables === block.user.id;
                      return (
                        <View key={block.id} style={[s.row, i < shown.length - 1 && s.rowLine]}>
                          <RdFace uri={block.user.avatar} name={block.user.name} size={36} bg={rd.line} fontSize={13} />
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={s.name} numberOfLines={1}>{block.user.name}</Text>
                            {block.createdAt ? <Text style={s.sub}>{`Blocked ${dayOf(block.createdAt)}`}</Text> : null}
                          </View>
                          <Tappable onPress={() => confirmUnblock(block)} disabled={busy} accessibilityRole="button" accessibilityLabel={`Unblock ${block.user.name}`} style={s.unblock}>
                            <Text style={s.unblockText}>{busy ? "…" : "Unblock"}</Text>
                          </Tappable>
                        </View>
                      );
                    })}
                  </View>
                </View>
              </>
            ) : (
              <MascotEmptyState pose="leaf" size={96} title="No one blocked" message="People you block show here, and you can unblock them any time." />
            )}
            <View style={s.note}>
              <Image source={MASCOT.leaf} contentFit="contain" style={s.chiggy} accessibilityLabel="Chiggy" />
              <Text style={s.noteText}>Blocked people can't see your listings, offers or stories, or message you. They aren't told.</Text>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: rd.lineSoft },
  top: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingBottom: 8, backgroundColor: rd.white, borderBottomWidth: 1, borderBottomColor: rd.line },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, fontFamily: rf.bold, fontSize: 19, color: rd.ink },
  content: { paddingTop: 12, paddingHorizontal: 12, gap: 14 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: rd.white, borderRadius: 999, paddingHorizontal: 14, minHeight: 44 },
  searchInput: { flex: 1, minWidth: 0, fontFamily: rf.regular, fontSize: 14.5, color: rd.ink, paddingVertical: 10 },
  section: { gap: 6 },
  sectionTitle: { marginHorizontal: 6, fontFamily: rf.bold, fontSize: 13, letterSpacing: 0.5, textTransform: "uppercase", color: rd.muted },
  card: { backgroundColor: rd.white, borderRadius: 14, overflow: "hidden" },
  none: { padding: 14, fontFamily: rf.regular, fontSize: 14, color: rd.muted },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: rd.lineSoft },
  name: { fontFamily: rf.semi, fontSize: 15, color: rd.ink },
  sub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  unblock: { borderWidth: 1, borderColor: rd.chipLine, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 12 },
  unblockText: { fontFamily: rf.bold, fontSize: 13, color: rd.ink },
  note: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: rd.white, borderRadius: 14, padding: 14 },
  chiggy: { width: 56, height: 56 },
  noteText: { flex: 1, fontFamily: rf.regular, fontSize: 13.5, lineHeight: 19.5, color: rd.ink2 },
});
