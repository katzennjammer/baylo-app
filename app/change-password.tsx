import { useRouter } from "expo-router";

import { goBack } from "../src/lib/go-back";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MIN_PASSWORD_LENGTH, changePassword } from "../src/api/account";
import { ApiError } from "../src/api/client";
import { showDialog } from "../src/components/dialog";
import { useProfileMe } from "../src/api/profile";
import { useActiveSessions } from "../src/api/sessions";
import { RdBack } from "../src/components/market/glyphs";
import { RdChevron, RdEye, RdGoogle, RdPhone } from "../src/components/profile/glyphs";
import { Tappable } from "../src/components/Tappable";
import { passwordStrength } from "../src/lib/password-strength";
import { rd, rf } from "../src/theme/redesign";

/**
 * Change password. Same frame as Edit profile: title bar, fields, and a
 * Cancel / Save pair pinned to the bottom.
 *
 * Current password is labelled optional-for-Google rather than hidden, because
 * the app does not know which kind of account this is -- the server does, and
 * says "Current password is required" if it was needed after all.
 */
export default function ChangePasswordScreen() {
  const router = useRouter();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const insets = useSafeAreaInsets();
  const { data: profile } = useProfileMe();
  const sessions = useActiveSessions();

  const canSave = !saving && next.length >= MIN_PASSWORD_LENGTH && next === confirm;

  async function save() {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      await changePassword({ currentPassword: current, newPassword: next });
      showDialog("Password changed", "Use your new password the next time you sign in.", [
        { text: "Done", onPress: () => goBack(router) },
      ]);
    } catch (e) {
      // The server's 400s ("Current password is incorrect") are written for
      // people; anything else is a transport failure.
      setError(e instanceof ApiError && e.status < 500 ? e.message : "Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  const strength = next ? passwordStrength(next) : null;
  const bars = !strength ? 0 : strength.level === "strong" && next.length >= 16 ? 4 : strength.bars;
  const checks = [
    { label: `At least ${MIN_PASSWORD_LENGTH} characters`, ok: next.length >= MIN_PASSWORD_LENGTH },
    { label: "Passwords match", ok: confirm.length > 0 && next === confirm },
    { label: "Different from your current one", ok: next.length > 0 && next !== current },
  ];
  const google = profile?.user.hasPassword === false;
  const devices = sessions.data?.length;

  return (
    <View style={s.screen}>
      <View style={[s.top, { paddingTop: insets.top + 8 }]}>
        <Tappable onPress={() => goBack(router)} accessibilityRole="button" accessibilityLabel="Back" style={s.back}>
          <RdBack size={22} color={rd.ink} />
        </Tappable>
        <Text style={s.title} accessibilityRole="header">Password and sign-in</Text>
      </View>
      <ScrollView style={s.scroll} contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled">
        <View style={s.section}>
          <Text style={s.sectionTitle}>{google ? "Set a password" : "Change password"}</Text>
          <View style={s.card}>
            <PasswordField label="Current password" placeholder={google ? "Leave blank: you signed up with Google" : "Your current password"} value={current} onChangeText={setCurrent} autoComplete="current-password" />
            <PasswordField label="New password" value={next} onChangeText={setNext} autoComplete="new-password" />
            <PasswordField label="Confirm new password" value={confirm} onChangeText={setConfirm} autoComplete="new-password" last />
          </View>
        </View>

        <View style={s.meter} accessible accessibilityLabel={strength ? strength.message : "Type a new password to see how strong it is"}>
          <View style={s.meterHead}>
            <Text style={s.meterTitle}>Strength</Text>
            <Text style={[s.meterLevel, strength?.level === "weak" && { color: "#a32d16" }, strength?.level === "fair" && { color: "#8a6a10" }]}>
              {strength ? strength.level.charAt(0).toUpperCase() + strength.level.slice(1) : "–"}
            </Text>
          </View>
          <View style={s.bars}>
            {[0, 1, 2, 3].map((i) => (
              <View key={i} style={[s.bar, i < bars && { backgroundColor: strength?.level === "weak" ? "#a32d16" : strength?.level === "fair" ? rd.gold : rd.green }]} />
            ))}
          </View>
          {checks.map((c) => (
            <View key={c.label} style={s.check}>
              <View style={[s.tick, !c.ok && s.tickOff]}><Text style={s.tickText}>{c.ok ? "✓" : ""}</Text></View>
              <Text style={[s.checkText, !c.ok && { color: rd.muted }]}>{c.label}</Text>
            </View>
          ))}
        </View>

        <View style={s.section}>
          <Text style={s.sectionTitle}>Sign-in</Text>
          <View style={s.card}>
            {google ? (
              <View style={[s.row, s.rowLine]}>
                <View style={[s.rowIcon, s.rowIconGoogle]}><RdGoogle size={18} /></View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.rowTitle}>Google</Text>
                  <Text style={s.rowSub} numberOfLines={1}>{`Connected · ${profile?.user.email ?? ""}`}</Text>
                </View>
                <Text style={s.rowValue}>On</Text>
              </View>
            ) : null}
            <Tappable onPress={() => router.push("/active-sessions")} accessibilityRole="button" style={s.row}>
              <View style={s.rowIcon}><RdPhone size={18} color={rd.green} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.rowTitle}>Devices signed in</Text>
                <Text style={s.rowSub}>{devices === undefined ? "Where you're signed in" : `${devices} ${devices === 1 ? "device" : "devices"}`}</Text>
              </View>
              <RdChevron size={16} color="#8a8f85" />
            </Tappable>
          </View>
        </View>

        {error ? <Text style={s.error}>{error}</Text> : null}

        <Tappable onPress={() => void save()} disabled={!canSave} accessibilityRole="button" style={[s.save, !canSave && s.disabled]}>
          <Text style={s.saveText}>{saving ? "Saving…" : google ? "Save password" : "Save new password"}</Text>
        </Tappable>
      </ScrollView>
    </View>
  );
}

function PasswordField({ label, placeholder, value, onChangeText, autoComplete, last = false }: {
  label: string;
  placeholder?: string;
  value: string;
  onChangeText: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  last?: boolean;
}) {
  const [shown, setShown] = useState(false);
  return (
    <View style={[s.field, !last && s.rowLine]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.label}>{label}</Text>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={!shown}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={autoComplete}
          style={[s.input, !shown && value.length > 0 && { letterSpacing: 2 }]}
          placeholder={placeholder ?? label}
          placeholderTextColor={rd.muted}
          accessibilityLabel={label}
        />
      </View>
      <Tappable onPress={() => setShown((v) => !v)} accessibilityRole="button" accessibilityLabel={shown ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`} hitSlop={8}>
        <RdEye size={18} color={shown ? rd.ink : "#8a8f85"} />
      </Tappable>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: rd.lineSoft },
  scroll: { flex: 1 },
  content: { paddingTop: 12, paddingHorizontal: 12, gap: 14 },
  top: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingBottom: 8, backgroundColor: rd.white, borderBottomWidth: 1, borderBottomColor: rd.line },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, fontFamily: rf.bold, fontSize: 19, color: rd.ink },
  section: { gap: 6 },
  sectionTitle: { marginHorizontal: 6, fontFamily: rf.bold, fontSize: 13, letterSpacing: 0.5, textTransform: "uppercase", color: rd.muted },
  card: { backgroundColor: rd.white, borderRadius: 14, overflow: "hidden" },
  field: { flexDirection: "row", alignItems: "center", paddingVertical: 10, paddingHorizontal: 14, gap: 10 },
  label: { fontFamily: rf.regular, fontSize: 12, color: rd.muted },
  input: { fontFamily: rf.regular, fontSize: 15, color: rd.ink, marginTop: 2, padding: 0 },
  meter: { backgroundColor: rd.white, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, gap: 8 },
  meterHead: { flexDirection: "row", justifyContent: "space-between" },
  meterTitle: { fontFamily: rf.bold, fontSize: 13, color: rd.ink },
  meterLevel: { fontFamily: rf.bold, fontSize: 13, color: rd.green },
  bars: { flexDirection: "row", gap: 4 },
  bar: { flex: 1, height: 6, borderRadius: 3, backgroundColor: "#dfe4da" },
  check: { flexDirection: "row", alignItems: "center", gap: 8 },
  tick: { width: 18, height: 18, borderRadius: 9, backgroundColor: rd.green, alignItems: "center", justifyContent: "center" },
  tickOff: { backgroundColor: "#dfe4da" },
  tickText: { color: rd.white, fontSize: 11, fontFamily: rf.bold },
  checkText: { fontFamily: rf.regular, fontSize: 13, color: rd.ink },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: rd.lineSoft },
  rowIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: rd.lineSoft, alignItems: "center", justifyContent: "center" },
  rowIconGoogle: { backgroundColor: rd.white, borderWidth: 1, borderColor: rd.line },
  rowTitle: { fontFamily: rf.semi, fontSize: 15, color: rd.ink },
  rowSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  rowValue: { fontFamily: rf.semi, fontSize: 13, color: rd.muted },
  error: { marginHorizontal: 6, fontFamily: rf.semi, fontSize: 14, color: "#a32d16" },
  save: { backgroundColor: rd.green, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  saveText: { fontFamily: rf.bold, fontSize: 15.5, color: rd.white },
  disabled: { opacity: 0.5 },
});
