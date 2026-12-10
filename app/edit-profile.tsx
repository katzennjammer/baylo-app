import { useRouter } from "expo-router";

import { goBack } from "../src/lib/go-back";
import { useEffect, useRef, useState } from "react";
import * as ImagePicker from "expo-image-picker";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";

import { ApiError, legacyFailure, request } from "../src/api/client";
import { useProfileMe } from "../src/api/profile";
import { uploadPhoto } from "../src/api/post";
import { rd, rf } from "../src/theme/redesign";
import { Tappable } from "../src/components/Tappable";
import { RdBack, RdCheckBadge } from "../src/components/market/glyphs";
import { RdCamera, RdChevron, RdIdCard } from "../src/components/profile/glyphs";
import { RdFace } from "../src/components/profile/RdProfile";
import { tierLabel } from "../src/components/profile/profile-data";
import { showDialog } from "../src/components/dialog";
import { MascotEmptyState } from "../src/components/MascotEmptyState";
import { DASH, FIELD, PAPER, PaperDots, Stamp, Ticket } from "../src/components/paper-kit";

export default function EditProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { data, refetch, isError } = useProfileMe();
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [city, setCity] = useState("");
  const [barangay, setBarangay] = useState("");
  const [avatar, setAvatar] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  // The cover photo (1 Dec 2026). Undefined until the profile arrives.
  const [cover, setCover] = useState<string | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [saving, setSaving] = useState(false);

  // Fill the form ONCE, from the first profile that arrives. Re-seeding on
  // every refetch (focus, the 60 s stale timer) replaced what the person was
  // in the middle of typing with the saved values.
  const seeded = useRef(false);
  useEffect(() => {
    if (!data || seeded.current) return;
    seeded.current = true;
    setName(data.user.name);
    setBio(data.user.bio ?? "");
    const place = splitPlace(data.user.location ?? "");
    setCity(place.city);
    setBarangay(place.barangay);
    setAvatar(data.user.avatar);
    setCover(data.user.coverUrl ?? null);
  }, [data]);

  async function chooseCover() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      showDialog("Photo access needed", "Allow photo access to choose a cover photo.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: false,
      // Cropped to the profile's wide band, so what you frame is what shows.
      allowsEditing: true,
      aspect: [2, 1],
      quality: 0.9,
      exif: false,
    });
    if (result.canceled || !result.assets[0]) return;
    setUploadingCover(true);
    try {
      const uploaded = await uploadPhoto(result.assets[0].uri);
      setCover(uploaded.url);
    } catch {
      showDialog("Could not upload photo", "Check your connection and try again.", [{ text: "Got it" }], { pose: "worry" });
    } finally {
      setUploadingCover(false);
    }
  }

  function coverActions() {
    if (!cover) {
      void chooseCover();
      return;
    }
    showDialog("Cover photo", undefined, [
      { text: "Choose a new cover", onPress: () => void chooseCover() },
      { text: "Remove cover", style: "destructive", onPress: () => setCover(null) },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  async function chooseAvatar() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      showDialog("Photo access needed", "Allow photo access to choose a profile picture.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: false,
      quality: 0.9,
      exif: false,
    });
    if (result.canceled || !result.assets[0]) return;

    setUploadingAvatar(true);
    try {
      const uploaded = await uploadPhoto(result.assets[0].uri);
      setAvatar(uploaded.url);
    } catch {
      showDialog(
        "Could not upload photo",
        "Check your connection and try again.",
        [{ text: "Got it" }],
        { pose: "worry" },
      );
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function save() {
    // Never save a form that was not filled from the profile: the empty bio
    // and city would be written over the real ones.
    if (!data || !name.trim() || saving) return;
    setSaving(true);
    // "Pusok, Lapu-Lapu City", the shape splitPlace reads back. Without this the
    // body sent the browser-style global `location` object, which the server
    // rejected ("expected string") so no profile save went through.
    const location = [barangay.trim(), city.trim()].filter(Boolean).join(", ");
    try {
      const response = await request("/api/user", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        // `avatar` only when there is one. The server takes a string or no key
        // at all, and `null` -- what an account without a photo holds -- was a
        // 400 that made every save fail for those accounts.
        // An empty string REMOVES the photo: the server stores it as null.
        // `coverUrl` the same way: only when set, or "" to remove one. Left out
        // when the server never sent the field (an older server).
        // `name` only when it changed. The server refuses a NEW name once an
        // ID is sent (see `nameLocked`), and leaving an unchanged one out keeps
        // a bio or photo save from tripping over a name rule it never touched.
        body: JSON.stringify({
          ...(name.trim() !== data.user.name ? { name } : {}),
          bio,
          location,
          ...(avatar ? { avatar } : data?.user.avatar ? { avatar: "" } : {}),
          ...(data?.user.coverUrl === undefined ? {} : cover ? { coverUrl: cover } : data.user.coverUrl ? { coverUrl: "" } : {}),
        }),
      });
      if (!response.ok) await legacyFailure(response, "Could not save profile");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["profile", "me"] }),
        queryClient.invalidateQueries({ queryKey: ["home"] }),
        queryClient.invalidateQueries({ queryKey: ["browse"] }),
        queryClient.invalidateQueries({ queryKey: ["profile"] }),
      ]);
      await refetch();
      goBack(router);
    } catch (e) {
      // A 4xx carries the server's own reason ("Name cannot be empty"); only a
      // transport failure or a 5xx is really about the connection.
      showDialog(
        "Could not save profile",
        e instanceof ApiError && e.status < 500 ? e.message : "Check your connection and try again.",
        [{ text: "Got it" }],
        { pose: "worry" },
      );
    } finally {
      setSaving(false);
    }
  }

  const disabled = !data || saving || uploadingAvatar || uploadingCover || !name.trim();
  const idVerified = data?.idVerification.verified ?? false;
  // The name is the one the ID is checked against, so once an ID is sent
  // (under review) or approved it is locked, here and on the server
  // (PATCH /api/user answers NAME_LOCKED_BY_ID). A rejected ID does not lock
  // it: fixing the name is how a name mismatch is put right.
  const idStatus = data?.idVerification.latest?.status;
  const nameLocked = idStatus === "PENDING" || idStatus === "APPROVED";
  const steps = [!!avatar, !!bio.trim(), !!city.trim()];
  const done = steps.filter(Boolean).length;
  const reward = data?.tasks?.items.find((t) => /PROFILE/i.test(t.task))?.reward ?? null;
  const tier = tierLabel(data?.reputation.tier);

  function photoActions() {
    if (!avatar) {
      void chooseAvatar();
      return;
    }
    showDialog("Profile photo", undefined, [
      { text: "Choose a new photo", onPress: () => void chooseAvatar() },
      { text: "Remove photo", style: "destructive", onPress: () => setAvatar(null) },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  // Round 2 (3 Dec 2026): the paper look. Dotted page, white back circle,
  // Save as a small yellow ticket, a taped preview card, dashed fields and
  // stamps for "3 of 3" and VERIFIED.
  return <View style={s.screen}>
    <PaperDots />
    {/* Board A1: back, the title, and Save, which stays reachable with the keyboard up. */}
    <View style={[s.top, { paddingTop: insets.top + 8 }]}>
      <Tappable onPress={() => goBack(router)} accessibilityRole="button" accessibilityLabel="Back" style={s.back}>
        <RdBack size={22} color={rd.ink} />
      </Tappable>
      <Text style={s.title} accessibilityRole="header">Edit profile</Text>
      <Ticket label={saving ? "Saving…" : "Save"} onPress={() => void save()} disabled={disabled} height={38} style={s.saveTicket} textStyle={s.saveText} />
    </View>
    {!data ? (
      isError ? (
        <View style={s.state}>
          <MascotEmptyState
            pose="worry"
            title="Could not load your profile"
            message="Nothing was changed. Check your connection and try again."
            action={{ label: "Try again", onPress: () => void refetch() }}
          />
        </View>
      ) : (
        <View style={s.state}><ActivityIndicator color={rd.green} /></View>
      )
    ) : (
    <ScrollView style={s.scroll} contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 60 }]} keyboardShouldPersistTaps="handled">
      {/* how others see you */}
      <View style={s.preview}>
        <View style={s.tape} />
        <View style={s.previewCover}>
          {cover ? <Image source={{ uri: cover }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
          {data?.user.coverUrl !== undefined ? (
            <Tappable onPress={coverActions} disabled={uploadingCover} accessibilityRole="button" style={s.coverPill}>
              <Text style={s.coverPillText}>{uploadingCover ? "Uploading…" : cover ? "Change cover" : "Add cover"}</Text>
            </Tappable>
          ) : null}
        </View>
        <View style={s.previewRow}>
          <View style={s.previewAvatar}>
            <RdFace uri={avatar} name={name || "?"} size={68} bg="#cfe3c8" ink={rd.green} fontSize={30} />
            <Tappable onPress={photoActions} disabled={uploadingAvatar} accessibilityRole="button" accessibilityLabel="Change profile photo" style={s.camera}>
              {uploadingAvatar ? <ActivityIndicator size="small" color={rd.ink} /> : <RdCamera size={16} color={rd.ink} />}
            </Tappable>
          </View>
          <View style={{ flex: 1, minWidth: 0, paddingBottom: 4 }}>
            <View style={s.previewNameRow}>
              <Text style={s.previewName} numberOfLines={1}>{name.trim() || "Your name"}</Text>
              {idVerified ? <RdCheckBadge size={20} /> : null}
            </View>
            <Text style={s.previewSub} numberOfLines={1}>{[city.trim() || null, tier].filter(Boolean).join(" · ") || "Add your city"}</Text>
          </View>
        </View>
        <Text style={s.previewNote}>this is how others see you</Text>
      </View>

      {/* the three things a complete profile has */}
      <View style={s.progressCard}>
        <View style={s.progressHead}>
          <Text style={s.progressTitle}>{done === 3 ? `Profile complete${reward ? ` · +${reward} points earned` : ""}` : `Finish your profile${reward ? ` · +${reward} points` : ""}`}</Text>
          <Stamp label={`${done} OF 3`} color={done === 3 ? rd.green : "#8a8f85"} rotate={-5} />
        </View>
        <View style={s.bars}>
          {steps.map((on, i) => <View key={i} style={[s.bar, on && s.barOn]} />)}
        </View>
      </View>

      <View style={s.section}>
        <Text style={s.sectionTitle}>About you</Text>
        <View style={s.card}>
          <Field
            label="Name"
            value={name}
            onChangeText={setName}
            locked={nameLocked}
            hint={nameLocked ? `Locked because you ${idStatus === "PENDING" ? "sent" : "verified"} your ID, so it always matches it. Your date of birth is locked too. Contact support to correct either.` : undefined}
          />
          <Field label="Bio" value={bio} onChangeText={setBio} multiline maxLength={MAX_BIO} />
          <Field label="City" value={city} onChangeText={setCity} />
          <Field label="Barangay" value={barangay} onChangeText={setBarangay} last />
        </View>
      </View>

      <View style={s.card}>
        <Tappable onPress={() => router.push("/verify-id")} disabled={idVerified} accessibilityRole="button" style={s.idRow}>
          {idVerified ? (
            <View style={[s.idIcon, s.idIconOn]}><RdCheckBadge size={22} /></View>
          ) : (
            <View style={s.idIcon}><RdIdCard size={18} color={rd.green} /></View>
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.idTitle}>{idVerified ? "ID verified" : "Verify your ID"}</Text>
            <Text style={s.idSub}>{idVerified ? "Verified" : "Needed before you can post"}</Text>
          </View>
          {idVerified ? <Stamp label="VERIFIED" color={BLUE} rotate={-6} /> : <RdChevron size={16} color="#8a8f85" />}
        </Tappable>
      </View>
    </ScrollView>
    )}
  </View>;
}

/** The ID-verified blue, the same as the check badge. */
const BLUE = "#1d6fd6";

/** The server's own limit (baylo-api validation.ts MAX_BIO). */
const MAX_BIO = 1000;

/**
 * One line of "About you": its label, then the value in a dashed paper
 * field, typed in place. Tapping anywhere on the row starts typing.
 */
function Field({ label, value, onChangeText, multiline = false, maxLength, last = false, locked = false, hint }: { label: string; value: string; onChangeText: (value: string) => void; multiline?: boolean; maxLength?: number; last?: boolean; locked?: boolean; hint?: string }) {
  const ref = useRef<TextInput>(null);
  return (
    <Tappable onPress={() => { if (!locked) ref.current?.focus(); }} accessibilityRole="none" style={[s.field, !last && s.fieldLine]}>
      <Text style={s.label}>{locked ? `${label} · locked` : label}</Text>
      <View style={[s.fieldBox, locked && s.fieldBoxLocked]}>
        <TextInput
          ref={ref}
          value={value}
          onChangeText={onChangeText}
          editable={!locked}
          multiline={multiline}
          maxLength={maxLength}
          style={[s.input, locked && s.inputLocked]}
          placeholder={`Add your ${label.toLowerCase()}`}
          placeholderTextColor={rd.muted}
          accessibilityLabel={label}
          accessibilityHint={hint}
          accessibilityState={{ disabled: locked }}
        />
      </View>
      {hint ? <Text style={s.hint}>{hint}</Text> : null}
    </Tappable>
  );
}

/** "Pusok, Lapu-Lapu City" → barangay "Pusok", city "Lapu-Lapu City". */
function splitPlace(location: string): { barangay: string; city: string } {
  const i = location.lastIndexOf(",");
  if (i < 0) return { barangay: "", city: location.trim() };
  return { barangay: location.slice(0, i).trim(), city: location.slice(i + 1).trim() };
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PAPER },
  scroll: { flex: 1 },
  state: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24 },
  content: { paddingTop: 12, paddingHorizontal: 12, gap: 14 },
  top: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingBottom: 8 },
  back: { width: 42, height: 42, borderRadius: 21, backgroundColor: rd.white, alignItems: "center", justifyContent: "center", shadowColor: "#503c14", shadowOpacity: 0.12, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  title: { flex: 1, fontFamily: rf.display, fontSize: 20, color: rd.ink },
  saveTicket: { paddingHorizontal: 24 },
  saveText: { fontSize: 14 },
  preview: { backgroundColor: rd.white, borderRadius: 16, marginTop: 8, shadowColor: "#503c14", shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  tape: { position: "absolute", top: -9, left: "50%", marginLeft: -28, width: 56, height: 17, backgroundColor: "rgba(240,190,40,0.85)", transform: [{ rotate: "-3deg" }], zIndex: 3 },
  previewCover: { height: 74, backgroundColor: rd.green, borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: "hidden" },
  coverPill: { position: "absolute", right: 10, top: 10, backgroundColor: rd.photoButton, borderRadius: 999, paddingVertical: 5, paddingHorizontal: 10 },
  coverPillText: { fontFamily: rf.bold, fontSize: 12, color: rd.ink },
  previewRow: { flexDirection: "row", alignItems: "flex-end", gap: 12, paddingHorizontal: 14, paddingBottom: 8, marginTop: -30 },
  previewAvatar: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: rd.white, backgroundColor: rd.white },
  camera: { position: "absolute", right: -10, bottom: -8, width: 34, height: 34, borderRadius: 17, backgroundColor: rd.control, borderWidth: 3, borderColor: rd.white, alignItems: "center", justifyContent: "center" },
  previewNameRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  previewName: { flexShrink: 1, fontFamily: rf.bold, fontSize: 16.5, color: rd.ink },
  previewSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  previewNote: { alignSelf: "flex-start", marginLeft: 16, marginBottom: 12, fontFamily: rf.semi, fontSize: 13, color: rd.red, transform: [{ rotate: "-2deg" }] },
  progressCard: { paddingHorizontal: 4, gap: 8 },
  progressHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  progressTitle: { flex: 1, fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  bars: { flexDirection: "row", gap: 4 },
  bar: { flex: 1, height: 6, borderRadius: 3, backgroundColor: rd.lineSoft },
  barOn: { backgroundColor: rd.green },
  section: { gap: 6 },
  sectionTitle: { marginHorizontal: 6, fontFamily: rf.bold, fontSize: 12, letterSpacing: 1, textTransform: "uppercase", color: rd.muted },
  card: { backgroundColor: rd.white, borderRadius: 14, overflow: "hidden", shadowColor: "#503c14", shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  field: { paddingVertical: 9, paddingHorizontal: 12 },
  fieldLine: { borderBottomWidth: 1, borderBottomColor: "#f1ebdd" },
  label: { fontFamily: rf.bold, fontSize: 10.5, letterSpacing: 1, textTransform: "uppercase", color: "#8a8f85" },
  fieldBox: { marginTop: 4, borderWidth: 1.5, borderStyle: "dashed", borderColor: DASH, borderRadius: 8, backgroundColor: FIELD, paddingHorizontal: 10, paddingVertical: 7 },
  input: { fontFamily: rf.regular, fontSize: 15, color: rd.ink, padding: 0, textAlignVertical: "top" },
  fieldBoxLocked: { borderStyle: "solid", borderColor: rd.lineSoft, backgroundColor: rd.lineSoft },
  inputLocked: { color: rd.muted },
  hint: { marginTop: 5, fontFamily: rf.regular, fontSize: 12, lineHeight: 16, color: rd.muted },
  idRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  idIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: rd.lineSoft, alignItems: "center", justifyContent: "center" },
  idIconOn: { borderRadius: 17, backgroundColor: "#e3eefc" },
  idTitle: { fontFamily: rf.semi, fontSize: 15, color: rd.ink },
  idSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
});
