import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import * as ImagePicker from "expo-image-picker";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";

import { ApiError } from "../src/api/client";
import { orgLogoUrl, useOrganizations, useUpdateOrganization } from "../src/api/organizations";
import { usePublicProfile } from "../src/api/profile";
import { uploadPhoto } from "../src/api/post";
import { showDialog } from "../src/components/dialog";
import { rd, rf } from "../src/theme/redesign";
import { Tappable } from "../src/components/Tappable";
import { RdBack, RdCheckBadge } from "../src/components/market/glyphs";
import { RdCamera, RdPencil, RdShop } from "../src/components/profile/glyphs";
import { RdFace } from "../src/components/profile/RdProfile";
import { businessCategoryLabel } from "../src/lib/business-category";

/**
 * Edit shop — the MSME storefront's logo, banner and description. OWNER only;
 * the storefront shows the button to owners alone, and the server 404s anyone
 * else who calls PATCH /api/v1/organizations/[id].
 *
 * SAME UPLOAD PATH AS edit-profile's avatar: pick, `uploadPhoto()` to the
 * public /api/upload, then send the returned URL. A logo and a banner are
 * meant to be seen by everyone, which is exactly what that route is for — and
 * exactly why the business document never goes near it.
 *
 * The business name, category and DTI number are editable only until the
 * shop is verified (1 Dec 2026), so a typo in the application can be fixed.
 * After that they are what the document review checked and they lock; see
 * the note on the PATCH route.
 */

const MAX_DESCRIPTION = 500;

export default function EditOrgScreen() {
  const router = useRouter();
  const { id, userId } = useLocalSearchParams<{ id?: string; userId?: string }>();
  const { data } = usePublicProfile(userId);
  const update = useUpdateOrganization(id ?? "");
  const insets = useSafeAreaInsets();
  const aboutRef = useRef<TextInput>(null);

  const [logo, setLogo] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [uploading, setUploading] = useState<"logo" | "banner" | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [dti, setDti] = useState("");
  const [ownLoaded, setOwnLoaded] = useState(false);

  const org = data?.user.org ?? null;
  // The owner's own list carries the DTI number and the review status.
  const mine = useOrganizations();
  const own = mine.data?.data.organizations.find((o) => o.id === id) ?? null;
  const categories = mine.data?.data.businessCategories ?? [];
  // Editable until the badge lands. An older server sends no DTI field, and
  // then nothing here is editable.
  const reviewEditable = !!own && own.dtiRegistrationNumber !== undefined && own.verificationStatus !== "VERIFIED";

  useEffect(() => {
    if (!org || loaded) return;
    setLogo(org.logoUrl);
    setBanner(org.bannerUrl ?? null);
    setDescription(org.description ?? "");
    setLoaded(true);
  }, [org, loaded]);

  useEffect(() => {
    if (!own || ownLoaded) return;
    setName(own.name);
    setCategory(own.businessCategory ?? "");
    setDti(own.dtiRegistrationNumber ?? "");
    setOwnLoaded(true);
  }, [own, ownLoaded]);

  async function choose(kind: "logo" | "banner") {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      showDialog("Photo access needed", `Allow photo access to choose a ${kind}.`);
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: false,
      // Cropped to the shape it is drawn at, so what the owner frames is what
      // shoppers see: a square logo, a 3:1 banner.
      allowsEditing: true,
      aspect: kind === "logo" ? [1, 1] : [3, 1],
      quality: 0.9,
      exif: false,
    });
    if (result.canceled || !result.assets[0]) return;

    setUploading(kind);
    try {
      const uploaded = await uploadPhoto(result.assets[0].uri);
      if (kind === "logo") setLogo(uploaded.url);
      else setBanner(uploaded.url);
    } catch {
      showDialog(
        "Could not upload photo",
        "Check your connection and try again.",
        [{ text: "Got it" }],
        { pose: "worry" },
      );
    } finally {
      setUploading(null);
    }
  }

  async function save() {
    if (!id || update.isPending || uploading) return;
    try {
      const reviewed = reviewEditable && own
        ? {
            ...(name.trim() && name.trim() !== own.name ? { name: name.trim() } : {}),
            ...(category && category !== own.businessCategory ? { businessCategory: category } : {}),
            ...(dti.trim() && dti.trim() !== (own.dtiRegistrationNumber ?? "") ? { dtiRegistrationNumber: dti.trim() } : {}),
          }
        : {};
      await update.mutateAsync({ logoUrl: logo, bannerUrl: banner, description: description.trim() || null, ...reviewed });
      router.back();
    } catch (err) {
      showDialog(
        "Could not save shop",
        err instanceof ApiError ? err.message : "Check your connection and try again.",
        [{ text: "Got it" }],
        { pose: "worry" },
      );
    }
  }

  if (!id || !userId) {
    return <View style={[s.screen, s.center]}><Text style={s.muted}>This shop could not be opened.</Text></View>;
  }
  if (!loaded) {
    return <View style={[s.screen, s.center]}><ActivityIndicator color={rd.green} /></View>;
  }

  const bannerUri = banner ? orgLogoUrl(banner) : null;
  const logoUri = orgLogoUrl(logo);
  const busy = update.isPending || uploading !== null;
  const place = data?.user.location?.split(",")[0]?.trim();
  const sub = ["Shop", org ? businessCategoryLabel(org.businessCategory) : null, place || null].filter(Boolean).join(" · ");

  function imageActions(kind: "logo" | "banner") {
    const has = kind === "logo" ? !!logoUri : !!bannerUri;
    if (!has) {
      void choose(kind);
      return;
    }
    showDialog(kind === "logo" ? "Shop logo" : "Cover photo", undefined, [
      { text: kind === "logo" ? "Choose a new logo" : "Choose a new cover", onPress: () => void choose(kind) },
      { text: kind === "logo" ? "Remove logo" : "Remove cover", style: "destructive", onPress: () => (kind === "logo" ? setLogo(null) : setBanner(null)) },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  return <View style={s.screen}>
    <View style={[s.top, { paddingTop: insets.top + 8 }]}>
      <Tappable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back" style={s.back}>
        <RdBack size={22} color={rd.ink} />
      </Tappable>
      <Text style={s.title} accessibilityRole="header">Edit shop</Text>
      <Tappable onPress={() => void save()} disabled={busy} accessibilityRole="button" style={s.saveButton}>
        <Text style={[s.saveText, busy && s.disabled]}>{update.isPending ? "Saving…" : "Save"}</Text>
      </Tappable>
    </View>
    <ScrollView style={s.scroll} contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 60 }]} keyboardShouldPersistTaps="handled">
      {/* how others see the shop */}
      <View style={s.preview}>
        <View style={s.cover}>
          {bannerUri ? <Image source={{ uri: bannerUri }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
          <Tappable onPress={() => imageActions("banner")} disabled={busy} accessibilityRole="button" style={s.coverPill}>
            <Text style={s.coverPillText}>{uploading === "banner" ? "Uploading…" : bannerUri ? "Change cover" : "Add cover"}</Text>
          </Tappable>
        </View>
        <View style={s.previewRow}>
          <View style={s.logoRing}>
            <RdFace uri={logoUri} name={org?.name ?? "Shop"} size={68} bg="#f4efe4" ink="#2d3a2f" letters={2} fontSize={28} />
            <Tappable onPress={() => imageActions("logo")} disabled={busy} accessibilityRole="button" accessibilityLabel="Change shop logo" style={s.camera}>
              {uploading === "logo" ? <ActivityIndicator size="small" color={rd.ink} /> : <RdCamera size={16} color={rd.ink} />}
            </Tappable>
          </View>
          <View style={{ flex: 1, minWidth: 0, paddingBottom: 4 }}>
            <View style={s.nameRow}>
              <Text style={s.name} numberOfLines={1}>{org?.name ?? "Your shop"}</Text>
              {org?.verified ? <RdCheckBadge size={20} /> : null}
            </View>
            <Text style={s.sub} numberOfLines={1}>{sub}</Text>
          </View>
        </View>
        <Text style={s.note}>This is how others see you</Text>
      </View>

      <View style={s.section}>
        <Text style={s.sectionTitle}>Shop details</Text>
        <View style={s.card}>
          <View style={[s.field, s.fieldLine]}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.label}>Shop name</Text>
              {reviewEditable ? (
                <TextInput
                  value={name}
                  onChangeText={setName}
                  maxLength={mine.data?.data.limits.maxNameLength ?? 120}
                  style={s.input}
                  accessibilityLabel="Shop name"
                />
              ) : (
                <Text style={s.value}>{org?.name}</Text>
              )}
            </View>
          </View>
          <Tappable onPress={() => aboutRef.current?.focus()} accessibilityRole="none" style={[s.field, s.fieldLine]}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.label}>About</Text>
              <TextInput
                ref={aboutRef}
                value={description}
                onChangeText={setDescription}
                multiline
                maxLength={MAX_DESCRIPTION}
                placeholder="What you sell, and what you trade for"
                placeholderTextColor={rd.muted}
                style={s.input}
                accessibilityLabel="About your shop"
              />
            </View>
            <RdPencil size={16} color="#8a8f85" />
          </Tappable>
          <View style={s.field}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.label}>Kind of business</Text>
              {reviewEditable && categories.length > 0 ? (
                <View style={s.kinds}>
                  {categories.map((c) => (
                    <Tappable
                      key={c.value}
                      onPress={() => setCategory(c.value)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: category === c.value }}
                      style={[s.kind, category === c.value && s.kindOn]}
                    >
                      <Text style={[s.kindText, category === c.value && s.kindTextOn]}>{c.label}</Text>
                    </Tappable>
                  ))}
                </View>
              ) : (
                <Text style={s.value}>{org ? businessCategoryLabel(org.businessCategory) : ""}</Text>
              )}
            </View>
          </View>
        </View>
        <Text style={s.hint}>
          {reviewEditable
            ? "You can fix the name, kind of business and DTI number until your shop is verified. Make them match your DTI papers."
            : "The name and kind of business come from your DTI papers. Ask support to change them."}
        </Text>
      </View>

      <View style={s.card}>
        <View style={s.dti}>
          <View style={s.dtiIcon}><RdShop size={18} color="#8a6a10" /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.dtiTitle}>{org?.verified ? "DTI verified" : "DTI check"}</Text>
            <Text style={s.dtiSub}>{org?.verified ? "Checked against your DTI registration" : "Waiting for our team to check your papers"}</Text>
          </View>
        </View>
        {own && own.dtiRegistrationNumber !== undefined ? (
          <View style={[s.field, s.dtiLine]}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.label}>DTI registration number</Text>
              {reviewEditable ? (
                <TextInput
                  value={dti}
                  onChangeText={setDti}
                  maxLength={mine.data?.data.limits.maxDtiLength ?? 64}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  placeholder="As it appears on your papers"
                  placeholderTextColor={rd.muted}
                  style={s.input}
                  accessibilityLabel="DTI registration number"
                />
              ) : (
                <Text style={s.value}>{own.dtiRegistrationNumber || "Not given"}</Text>
              )}
            </View>
            {reviewEditable ? <RdPencil size={16} color="#8a8f85" /> : null}
          </View>
        ) : null}
      </View>
    </ScrollView>
  </View>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: rd.lineSoft },
  center: { alignItems: "center", justifyContent: "center" },
  muted: { fontFamily: rf.regular, fontSize: 14, color: rd.muted },
  scroll: { flex: 1 },
  content: { paddingTop: 12, paddingHorizontal: 12, gap: 14 },
  top: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingBottom: 8, backgroundColor: rd.white, borderBottomWidth: 1, borderBottomColor: rd.line },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, fontFamily: rf.bold, fontSize: 19, color: rd.ink },
  saveButton: { paddingVertical: 8, paddingHorizontal: 10, minHeight: 44, justifyContent: "center" },
  saveText: { fontFamily: rf.bold, fontSize: 15, color: rd.green },
  disabled: { opacity: 0.45 },
  preview: { backgroundColor: rd.white, borderRadius: 16, overflow: "hidden" },
  cover: { height: 74, backgroundColor: "#2d3a2f" },
  coverPill: { position: "absolute", right: 10, top: 10, backgroundColor: rd.photoButton, borderRadius: 999, paddingVertical: 5, paddingHorizontal: 10 },
  coverPillText: { fontFamily: rf.bold, fontSize: 12, color: rd.ink },
  previewRow: { flexDirection: "row", alignItems: "flex-end", gap: 12, paddingHorizontal: 14, paddingBottom: 12, marginTop: -30 },
  logoRing: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: rd.white, backgroundColor: rd.white },
  camera: { position: "absolute", right: -10, bottom: -8, width: 34, height: 34, borderRadius: 17, backgroundColor: rd.control, borderWidth: 3, borderColor: rd.white, alignItems: "center", justifyContent: "center" },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  name: { flexShrink: 1, fontFamily: rf.bold, fontSize: 16.5, color: rd.ink },
  sub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  note: { paddingHorizontal: 14, paddingBottom: 10, fontFamily: rf.regular, fontSize: 12, color: rd.muted },
  section: { gap: 6 },
  sectionTitle: { marginHorizontal: 6, fontFamily: rf.bold, fontSize: 13, letterSpacing: 0.5, textTransform: "uppercase", color: rd.muted },
  hint: { marginHorizontal: 6, fontFamily: rf.regular, fontSize: 12, color: rd.muted },
  card: { backgroundColor: rd.white, borderRadius: 14, overflow: "hidden" },
  field: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingHorizontal: 14 },
  fieldLine: { borderBottomWidth: 1, borderBottomColor: rd.lineSoft },
  label: { fontFamily: rf.regular, fontSize: 12, color: rd.muted },
  value: { fontFamily: rf.regular, fontSize: 15, color: rd.ink, marginTop: 2 },
  input: { fontFamily: rf.regular, fontSize: 15, color: rd.ink, marginTop: 2, padding: 0, textAlignVertical: "top" },
  dti: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  dtiIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: "#fdf3cf", alignItems: "center", justifyContent: "center" },
  dtiTitle: { fontFamily: rf.semi, fontSize: 15, color: rd.ink },
  dtiSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  dtiLine: { borderTopWidth: 1, borderTopColor: rd.lineSoft },
  kinds: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  kind: { borderRadius: 999, borderWidth: 1, borderColor: rd.chipLine, paddingVertical: 5, paddingHorizontal: 10 },
  kindOn: { backgroundColor: rd.ink, borderColor: rd.ink },
  kindText: { fontFamily: rf.medium, fontSize: 12.5, color: rd.ink },
  kindTextOn: { color: rd.white },
});
