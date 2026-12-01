import { useRouter } from "expo-router";
import { MascotEmptyState } from "../src/components/MascotEmptyState";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import * as Device from "expo-device";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError } from "../src/api/client";
import {
  useActiveSessions,
  useRevokeOtherSessions,
  useRevokeSession,
  type ActiveSession,
} from "../src/api/sessions";
import { showDialog } from "../src/components/dialog";
import { RdBack } from "../src/components/market/glyphs";
import { RdPhone } from "../src/components/profile/glyphs";
import { Tappable } from "../src/components/Tappable";
import { relativeShort } from "../src/lib/format";
import { shortDate } from "../src/lib/gap";
import { goBack } from "../src/lib/go-back";
import { rd, rf } from "../src/theme/redesign";

/**
 * Active sessions. Reached from Settings > Privacy and safety.
 *
 * Every device signed in to this account, this one first. "Log out" on another
 * device takes effect at once: the server refuses that device's next request.
 * This device has no button here -- Settings > Sign out is the way off it, and
 * it also forgets the tokens locally, which nothing on this screen could do for
 * another phone.
 *
 * Drawn like Blocked users: the shared back row, rows on the canvas with a
 * hairline under each, no tinted card.
 */
export default function ActiveSessionsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { data, isPending, isError, isRefetching, refetch } = useActiveSessions();
  const revoke = useRevokeSession();
  const revokeOthers = useRevokeOtherSessions();

  const others = data?.filter((s) => !s.isCurrent) ?? [];

  function confirmRevoke(session: ActiveSession) {
    showDialog(
      "Log out this device?",
      "It will be signed out right away and will need your password to get back in.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Log out",
          style: "destructive",
          onPress: () =>
            revoke.mutate(session.id, {
              onError: (e) => showDialog("Could not log that device out", failureMessage(e)),
            }),
        },
      ],
    );
  }

  function confirmRevokeOthers() {
    showDialog(
      "Log out all other devices?",
      `${others.length === 1 ? "1 other device" : `${others.length} other devices`} will be signed out right away. This device stays signed in.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Log out others",
          style: "destructive",
          onPress: () =>
            revokeOthers.mutate(undefined, {
              onError: (e) => showDialog("Could not log the other devices out", failureMessage(e)),
            }),
        },
      ],
    );
  }

  const current = data?.find((x) => x.isCurrent) ?? null;
  const thisPhone = [Device.manufacturer, Device.modelName].filter(Boolean).join(" ").trim() || "This phone";

  return (
    <View style={s.screen}>
      <View style={[s.top, { paddingTop: insets.top + 8 }]}>
        <Tappable onPress={() => goBack(router)} accessibilityRole="button" accessibilityLabel="Back" style={s.back}>
          <RdBack size={22} color={rd.ink} />
        </Tappable>
        <Text style={s.title} accessibilityRole="header">Devices signed in</Text>
      </View>

      <ScrollView
        contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 32 }]}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={rd.green} />}
      >
        {isPending ? (
          <ActivityIndicator color={rd.green} style={{ marginTop: 40 }} />
        ) : isError && !data ? (
          <MascotEmptyState pose="worry" size={90} title="Could not load your devices" message="Check your connection and try again." action={{ label: "Try again", onPress: () => void refetch() }} />
        ) : data ? (
          <>
            <View style={s.here} accessible accessibilityLabel={`This device: ${thisPhone}`}>
              <View style={s.hereIcon}><RdPhone size={22} color={rd.white} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.hereEyebrow}>THIS DEVICE</Text>
                <Text style={s.hereName} numberOfLines={1}>{thisPhone}</Text>
                <Text style={s.hereSub}>{current ? `Active now · signed in ${shortDate(new Date(current.signedInAt))}` : "Active now"}</Text>
              </View>
            </View>

            {others.length === 0 ? (
              <MascotEmptyState pose="leaf" size={96} title="Just this phone" message="Only this device is signed in to your account." />
            ) : (
              <>
                <View style={s.section}>
                  <Text style={s.sectionTitle}>{`Other devices · ${others.length}`}</Text>
                  <View style={s.card}>
                    {others.map((session, i) => {
                      const busy = revoke.isPending && revoke.variables === session.id;
                      return (
                        <View key={session.id} style={[s.row, i < others.length - 1 && s.rowLine]}>
                          <View style={s.rowIcon}><RdPhone size={22} color={rd.ink} /></View>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={s.rowTitle}>Another device</Text>
                            <Text style={s.rowSub} numberOfLines={1}>{`Active ${relativeShort(session.lastActiveAt) || "recently"} · signed in ${shortDate(new Date(session.signedInAt))}`}</Text>
                          </View>
                          <Tappable onPress={() => confirmRevoke(session)} disabled={busy} accessibilityRole="button" accessibilityLabel={`Log out the device signed in ${shortDate(new Date(session.signedInAt))}`} style={s.logOut}>
                            <Text style={s.logOutText}>{busy ? "…" : "Log out"}</Text>
                          </Tappable>
                        </View>
                      );
                    })}
                  </View>
                  <Text style={s.hint}>Don't recognise one? Log it out, then change your password.</Text>
                </View>
                <Tappable onPress={confirmRevokeOthers} disabled={revokeOthers.isPending} accessibilityRole="button" style={s.all}>
                  <Text style={s.allText}>{revokeOthers.isPending ? "Logging out…" : "Log out all other devices"}</Text>
                </Tappable>
              </>
            )}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

/**
 * The server's message where it is meant for a person (a 404 "That device is
 * not signed in", the 409 for a token that predates session ids, the refresh
 * fallback); the generic line for a transport failure, whose message is written
 * for whoever is debugging the API URL.
 */
function failureMessage(e: unknown): string {
  if (e instanceof ApiError && e.status !== 0 && e.message) return e.message;
  return "Check your connection and try again.";
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: rd.lineSoft },
  top: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingBottom: 8, backgroundColor: rd.white, borderBottomWidth: 1, borderBottomColor: rd.line },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, fontFamily: rf.bold, fontSize: 19, color: rd.ink },
  content: { paddingTop: 12, paddingHorizontal: 12, gap: 14 },
  here: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: rd.green, borderRadius: 16, padding: 14 },
  hereIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.16)", alignItems: "center", justifyContent: "center" },
  hereEyebrow: { fontFamily: rf.regular, fontSize: 12, color: "rgba(255,255,255,0.85)" },
  hereName: { fontFamily: rf.bold, fontSize: 16, color: rd.white },
  hereSub: { fontFamily: rf.regular, fontSize: 12.5, color: "rgba(255,255,255,0.85)" },
  section: { gap: 6 },
  sectionTitle: { marginHorizontal: 6, fontFamily: rf.bold, fontSize: 13, letterSpacing: 0.5, textTransform: "uppercase", color: rd.muted },
  card: { backgroundColor: rd.white, borderRadius: 14, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: rd.lineSoft },
  rowIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: rd.lineSoft, alignItems: "center", justifyContent: "center" },
  rowTitle: { fontFamily: rf.semi, fontSize: 15, color: rd.ink },
  rowSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  logOut: { borderWidth: 1, borderColor: rd.chipLine, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 10 },
  logOutText: { fontFamily: rf.bold, fontSize: 13, color: rd.ink },
  hint: { marginHorizontal: 6, fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  all: { backgroundColor: rd.white, borderWidth: 1, borderColor: rd.redLine, borderRadius: 12, paddingVertical: 13, alignItems: "center" },
  allText: { fontFamily: rf.bold, fontSize: 15, color: "#a32d16" },
});
