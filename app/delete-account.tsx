import { useRouter } from "expo-router";

import { goBack } from "../src/lib/go-back";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { deleteAccount } from "../src/api/account";
import { ApiError } from "../src/api/client";
import { useSession } from "../src/auth/session";
import { showDialog } from "../src/components/dialog";
import { useProfileMe } from "../src/api/profile";
import { useActiveTrades } from "../src/api/trades";
import { RdBack } from "../src/components/market/glyphs";
import { RdLeaf, RdSquare, RdStarLine } from "../src/components/profile/glyphs";
import { Tappable } from "../src/components/Tappable";
import { rd, rf } from "../src/theme/redesign";

const CONFIRM_WORD = "DELETE";

/**
 * Delete account -- the in-app deletion the app stores require.
 *
 * Two deliberate speed bumps, both mirrored from the server so neither is
 * theatre: typing DELETE (the route's `confirm` literal) and, for password
 * accounts, the password (what stops a stolen access token from being enough).
 * Then one last dialog, because this is the only irreversible button in the app.
 */
export default function DeleteAccountScreen() {
  const router = useRouter();
  const { signOut } = useSession();
  const [password, setPassword] = useState("");
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const insets = useSafeAreaInsets();
  const { data: profile } = useProfileMe();
  const trades = useActiveTrades();

  const canDelete = !deleting && typed.trim().toUpperCase() === CONFIRM_WORD;

  function confirmDelete() {
    if (!canDelete) return;
    showDialog("Delete your account?", "This cannot be undone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete account", style: "destructive", onPress: () => void runDelete() },
    ]);
  }

  async function runDelete() {
    setDeleting(true);
    setError(null);
    try {
      await deleteAccount(password);
    } catch (e) {
      setError(e instanceof ApiError && e.status < 500 ? e.message : "Check your connection and try again.");
      setDeleting(false);
      return;
    }
    // The server has already revoked every refresh token, so there is nothing
    // to revoke: `revoke: false` skips a request that could only be a no-op and
    // could hold this await for seconds. signOut() still clears the dead pair
    // from the device and drops the query cache.
    await signOut({ revoke: false });

    // THIS SCREEN HAS TO LEAVE ON ITS OWN. It is a root Stack route pushed over
    // the tabs (Settings -> Delete account), not a child of (app), so the
    // session guard in app/(app)/_layout.tsx swaps the TABS to the login screen
    // underneath while this screen — button still reading "Deleting…" — stays
    // on top until the app is restarted. Pop every stacked screen, then land on
    // sign-in explicitly.
    if (router.canDismiss()) router.dismissAll();
    router.replace("/(auth)/login");
    showDialog("Account deleted", "Your account and your listings have been removed.");
  }

  const live = profile?.items.filter((i) => i.status === "AVAILABLE").length ?? profile?.counts.listed ?? 0;
  const open = (trades.data?.trades ?? []).filter((t) => t.status === "ACCEPTED" || t.status === "CONFIRMING");
  const badges = profile?.achievementCount ?? 0;
  const reviews = profile?.counts.reviews ?? 0;
  const losses = [
    { key: "points", glyph: <RdLeaf size={18} color="#a32d16" />, title: `${(profile?.user.leaves ?? 0).toLocaleString()} points`, sub: "Can't be moved or refunded" },
    { key: "listings", glyph: <RdSquare size={18} color="#a32d16" />, title: `${live} live ${live === 1 ? "listing" : "listings"}`, sub: "Removed from Home and Market" },
    { key: "history", glyph: <RdStarLine size={18} color="#a32d16" />, title: `${badges} ${badges === 1 ? "badge" : "badges"} and ${reviews} ${reviews === 1 ? "review" : "reviews"}`, sub: "Your trading history goes too" },
  ];
  const partners = [...new Set(open.map((t) => t.counterparty.name.split(/\s+/)[0]))];

  return (
    <View style={s.screen}>
      <View style={[s.top, { paddingTop: insets.top + 8 }]}>
        <Tappable onPress={() => (step === 2 ? setStep(1) : goBack(router))} accessibilityRole="button" accessibilityLabel="Back" style={s.back}>
          <RdBack size={22} color={rd.ink} />
        </Tappable>
        <Text style={s.title} accessibilityRole="header">Delete account</Text>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled">
        <View style={s.steps}>
          <View style={[s.stepBar, s.stepOn]} />
          <View style={[s.stepBar, step === 2 && s.stepOn]} />
        </View>
        <View style={s.stepHead}>
          <Text style={s.stepCount}>{`Step ${step} of 2`}</Text>
          <Text style={s.stepTitle}>{step === 1 ? "Before you go" : "Confirm it's you"}</Text>
        </View>

        {step === 1 ? (
          <>
            <View style={s.section}>
              <Text style={s.sectionTitle}>You'll lose</Text>
              <View style={s.card}>
                {losses.map((l, i) => (
                  <View key={l.key} style={[s.row, i < losses.length - 1 && s.rowLine]}>
                    <View style={s.rowIcon}>{l.glyph}</View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={s.rowTitle}>{l.title}</Text>
                      <Text style={s.rowSub}>{l.sub}</Text>
                    </View>
                  </View>
                ))}
              </View>
            </View>
            {open.length > 0 ? (
              <View style={s.warn}>
                <Text style={s.warnText}>
                  <Text style={{ fontFamily: rf.bold }}>{`${open.length} ${open.length === 1 ? "trade" : "trades"} in progress. `}</Text>
                  {`Finish or cancel your ${open.length === 1 ? "trade" : "trades"} with ${partners.join(" and ")} first.`}
                </Text>
              </View>
            ) : null}
            <Tappable onPress={() => setStep(2)} accessibilityRole="button" style={s.danger}>
              <Text style={s.dangerText}>Continue</Text>
            </Tappable>
            <Tappable onPress={() => goBack(router)} accessibilityRole="button" style={s.keep}>
              <Text style={s.keepText}>Keep my account</Text>
            </Tappable>
          </>
        ) : (
          <>
            <View style={s.card}>
              <View style={[s.field, s.rowLine]}>
                <Text style={s.label}>Password</Text>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="current-password"
                  style={s.input}
                  placeholder={profile?.user.hasPassword === false ? "Leave blank: you sign in with Google" : "Your password"}
                  placeholderTextColor={rd.muted}
                  accessibilityLabel="Password"
                />
              </View>
              <View style={s.field}>
                <Text style={s.label}>{`Type ${CONFIRM_WORD} to confirm`}</Text>
                <TextInput
                  value={typed}
                  onChangeText={setTyped}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  style={s.input}
                  placeholder={CONFIRM_WORD}
                  placeholderTextColor={rd.muted}
                  accessibilityLabel={`Type ${CONFIRM_WORD} to confirm`}
                />
              </View>
            </View>
            <Text style={s.hint}>Your profile, listings and messages are removed, and you're signed out on every device. This can't be undone.</Text>
            {error ? <Text style={s.error}>{error}</Text> : null}
            <Tappable onPress={confirmDelete} disabled={!canDelete} accessibilityRole="button" style={[s.danger, !canDelete && s.disabled]}>
              <Text style={s.dangerText}>{deleting ? "Deleting…" : "Delete my account"}</Text>
            </Tappable>
            <Tappable onPress={() => goBack(router)} accessibilityRole="button" style={s.keep}>
              <Text style={s.keepText}>Keep my account</Text>
            </Tappable>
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
  steps: { flexDirection: "row", gap: 6, paddingHorizontal: 6 },
  stepBar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: "#dfe4da" },
  stepOn: { backgroundColor: "#a32d16" },
  stepHead: { paddingHorizontal: 6, marginTop: -6 },
  stepCount: { fontFamily: rf.regular, fontSize: 12, color: rd.muted },
  stepTitle: { fontFamily: rf.bold, fontSize: 20, color: rd.ink, marginTop: 2 },
  section: { gap: 6 },
  sectionTitle: { marginHorizontal: 6, fontFamily: rf.bold, fontSize: 13, letterSpacing: 0.5, textTransform: "uppercase", color: rd.muted },
  card: { backgroundColor: rd.white, borderRadius: 14, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 14 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: rd.lineSoft },
  rowIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: "#fdecea", alignItems: "center", justifyContent: "center" },
  rowTitle: { fontFamily: rf.semi, fontSize: 14.5, color: rd.ink },
  rowSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  warn: { backgroundColor: "#fdf3cf", borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14 },
  warnText: { fontFamily: rf.regular, fontSize: 13.5, lineHeight: 19.5, color: rd.ink },
  danger: { backgroundColor: "#a32d16", borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  dangerText: { fontFamily: rf.bold, fontSize: 15.5, color: rd.white },
  keep: { alignItems: "center", paddingVertical: 6, marginTop: -4 },
  keepText: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  field: { paddingVertical: 10, paddingHorizontal: 14 },
  label: { fontFamily: rf.regular, fontSize: 12, color: rd.muted },
  input: { fontFamily: rf.regular, fontSize: 15, color: rd.ink, marginTop: 2, padding: 0 },
  hint: { marginHorizontal: 6, fontFamily: rf.regular, fontSize: 12.5, lineHeight: 18, color: rd.muted },
  error: { marginHorizontal: 6, fontFamily: rf.semi, fontSize: 14, color: "#a32d16" },
  disabled: { opacity: 0.5 },
});
