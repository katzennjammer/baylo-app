import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { Tappable } from "../Tappable";
import { CloseIcon, TrashIcon } from "../icons";
import { rd, rf } from "../../theme/redesign";
import { LockIcon } from "../offer/icons";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { sizedImage } from "../../media/image-url";
import { bracketLabel, bracketOf } from "../../lib/brackets";
import { ApiError } from "../../api/client";
import { EDIT_LIMITS, useDeleteItem, useUpdateItem } from "../../api/item";
import { useActiveTrades, useListingOffers } from "../../api/trades";
import { listingRemovalCheck } from "../../lib/listing-removal";
import type { Item } from "../../api/types";
import { relookingFor } from "../../post/wanted-keywords";
import { rules } from "../../theme/post-tokens";
import { showDialog } from "../dialog";
import { CATEGORIES, type Category } from "../../api/post";
import { cleanIncluded, includedIcon, includedSuggestions, MAX_INCLUDED } from "../../lib/included";
import { RdChip } from "../post/rd-post";

function normalizeListingText(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Editing a listing you own — safe text edits, with a route to manage hubs.
 *
 * ── WHY THREE FIELDS AND NOT SEVEN ──────────────────────────────────────────
 *
 * Title, description, and what you want in return. NOT photos, category,
 * condition or value, and the reason is the server's, not a
 * matter of screen space: PATCH /api/items/[id] re-runs the valuation model the
 * moment `category`, `condition` or `valueLeaves` appears in the body — and can
 * then REFUSE the request, because the price you already had may no longer sit
 * inside the band the new condition implies. That refusal needs the slider, the
 * band and the "you have used your one re-valuation" panel to be answerable,
 * and those are steps 4 and 5 of the post wizard.
 *
 * Photos are worse: sending `images` at all is read as a photo restatement and
 * rewrites the per-photo hash rows, so a five-photo listing edited through a
 * client that only knows the lead hash loses four entries from the duplicate
 * pool. See the note in `src/api/item.ts`.
 *
 * Meeting hubs are managed in the dedicated `/edit-hubs` screen, which can
 * also be opened from a trade when the two listings have no hub in common.
 * This sheet links to that screen rather than duplicating its picker.
 *
 * ── IT EDITS A DRAFT ────────────────────────────────────────────────────────
 *
 * Same rule as FilterSheet: nothing is sent until Save, the draft is reseeded
 * on each open, and Cancel throws it away. The one addition is a guard on
 * discarding — see `close()` — because a listing description is somebody's
 * paragraph, not a filter they can re-tick in two taps.
 */
export function EditListingSheet({
  item,
  onClose,
  onEditHubs,
  onPreview,
}: {
  /** The listing being edited. Null closes the sheet. */
  item: Item | null;
  onClose: () => void;
  onEditHubs: (item: Item) => void;
  /** Board 1f's "Preview": the listing as others see it. */
  onPreview?: (item: Item) => void;
}) {
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [wanted, setWanted] = useState("");
  const [included, setIncluded] = useState<string[]>([]);

  const update = useUpdateItem(item?.id ?? null);
  const remove = useDeleteItem();
  // The owner's pending offers and active trades, for the remove guard. The
  // same cached query as the Trades tab, fetched only while the sheet is open:
  // the sheet stays mounted, hidden, on the feed and the listing screen.
  const active = useActiveTrades(item !== null);
  // Board 1f's "2 offers": the pending offers received on this listing.
  const offers = useListingOffers(item?.id);
  const offerCount = offers.data?.length ?? 0;

  // Reseeded on each open, keyed on the item's id rather than on the object —
  // a background refetch of /home hands this component a NEW item object with
  // identical contents, and depending on the object would wipe whatever the
  // owner had typed the instant the feed refreshed underneath them.
  useEffect(() => {
    if (!item) return;
    setTitle(item.title);
    // The server falls back to the title when a listing is created without a
    // description, so the two are often the same string. Shown as stored: an
    // empty box here would read as "no description" and Save would clear it.
    setDescription(item.description);
    setWanted(item.wanted ?? "");
    setIncluded(item.included ?? []);
  }, [item?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!item) return null;
  const hubs = item.safeZones ?? [];
  const bracket = item.valueLeaves !== null ? bracketLabel(bracketOf(item.valueLeaves)) : null;

  const trimmedTitle = title.trim();
  const dirty =
    trimmedTitle !== item.title ||
    description.trim() !== item.description ||
    wanted.trim() !== (item.wanted ?? "") ||
    included.join("|") !== (item.included ?? []).join("|");

  // A listing with no title is not a listing. Everything else may be empty:
  // `wanted` is optional, and the server fills an empty description from the
  // title the same way it does on create.
  const busy = update.isPending || remove.isPending;
  const blocked = trimmedTitle.length === 0 || !dirty || busy;

  const close = () => {
    if (!dirty || busy) {
      onClose();
      return;
    }
    showDialog("Discard your changes?", "What you have typed will not be saved.", [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: onClose },
    ]);
  };

  const editHubs = () => {
    if (busy) return;
    if (!dirty) {
      onEditHubs(item);
      return;
    }
    showDialog(
      "Discard your changes?",
      "Your text edits won't be saved before you change the meeting locations.",
      [
        { text: "Keep editing", style: "cancel" },
        {
          text: "Discard",
          style: "destructive",
          onPress: () => onEditHubs(item),
        },
      ],
    );
  };

  const save = () => {
    if (blocked) return;
    const wantedChanged = wanted.trim() !== (item.wanted ?? "");
    const descriptionIsUnchangedTitle =
      description.trim() === item.description &&
      normalizeListingText(item.description) === normalizeListingText(item.title);
    update.mutate(
      {
        title: trimmedTitle,
        description:
          trimmedTitle !== item.title && descriptionIsUnchangedTitle ? "" : description.trim(),
        wantedItems: wanted.trim(),
        // Only when it changed, restated in full.
        ...(included.join("|") !== (item.included ?? []).join("|") && { included }),
        // The matcher reads the categories, not this text, so a rewritten want
        // has to move them too or the listing keeps matching its ORIGINAL
        // categories. Sent only when the text changed: an edit to the title
        // alone leaves them exactly as stored.
        ...(wantedChanged && {
          lookingForCategories: relookingFor(
            item.lookingFor,
            item.wanted ?? "",
            wanted,
            rules.maxReturnCategories,
          ),
        }),
      },
      {
        onSuccess: onClose,
        onError: (e) =>
          showDialog(
            "Could not save that",
            e instanceof ApiError ? e.message : "Something went wrong. Please try again.",
            [{ text: "Got it" }],
            { pose: "worry" },
          ),
      },
    );
  };

  // The same soft delete as the listing's ⋯ menu, guarded: never while the
  // listing is in a trade, and always confirmed first. See lib/listing-removal.
  const confirmRemove = () => {
    if (busy) return;
    const check = listingRemovalCheck(item, active.data);
    if (check.kind === "blocked") {
      showDialog(check.title, check.body);
      return;
    }
    showDialog(check.title, check.body, [
      { text: "Keep it", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () =>
          remove.mutate(item.id, {
            onSuccess: onClose,
            onError: (e) =>
              showDialog(
                "Could not remove that",
                e instanceof ApiError ? e.message : "Something went wrong. Please try again.",
              ),
          }),
      },
    ]);
  };

  const posted = new Date(item.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const photos = item.images.slice(0, 3);

  // Board 1f: a full screen, not a sheet. You at the top like the composer,
  // the photos (set at posting), the three fields you CAN change in outlined
  // boxes, the facts you can't with a lock, the hubs, then Save and Remove.
  return (
    <Modal visible animationType="slide" onRequestClose={close} statusBarTranslucent>
      <KeyboardAvoidingView style={[s.screen, { paddingTop: insets.top }]} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={s.bar}>
          <Tappable onPress={close} accessibilityRole="button" accessibilityLabel="Close" style={s.barBtn} pressedStyle={s.pressedText}>
            <CloseIcon size={22} stroke={2.2} color={rd.ink} />
          </Tappable>
          <Text style={s.barTitle} accessibilityRole="header">Edit listing</Text>
          {onPreview ? (
            <Tappable onPress={() => onPreview(item)} accessibilityRole="link" style={s.preview} pressedStyle={s.pressedText}>
              <Text style={s.previewText}>Preview</Text>
            </Tappable>
          ) : null}
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 16 }} keyboardShouldPersistTaps="handled">
          <View style={s.you}>
            {item.owner.avatar ? (
              <Image source={{ uri: sizedImage(item.owner.avatar, "thumb") }} contentFit="cover" style={s.face} />
            ) : (
              <View style={[s.face, s.faceFallback]}>
                <Text style={s.faceInitial}>{item.owner.name.trim().charAt(0).toUpperCase() || "?"}</Text>
              </View>
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.youName} numberOfLines={1}>{item.owner.name}</Text>
              <Text style={s.youMeta} numberOfLines={1}>{[item.status === "AVAILABLE" ? "Live" : item.status === "PENDING_REVIEW" ? "Waiting for a check" : "Not live", `posted ${posted}`, offerCount > 0 ? `${offerCount} ${offerCount === 1 ? "offer" : "offers"}` : null].filter(Boolean).join(" · ")}</Text>
            </View>
          </View>

          <View style={s.photoRow}>
            {photos.map((uri, i) => (
              <View key={`${uri}-${i}`} style={s.photo}>
                <Image source={{ uri: sizedImage(uri, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} />
                {i === 0 ? (
                  <View style={s.coverTag}>
                    <Text style={s.coverText}>Cover</Text>
                  </View>
                ) : null}
              </View>
            ))}
            <View style={s.photoNote}>
              <LockIcon size={16} stroke={2} color={rd.muted} />
              <Text style={s.photoNoteText}>Photos are set when you post</Text>
            </View>
          </View>

          <View style={s.fields}>
            <Field label="Title" value={title} onChange={setTitle} maxLength={EDIT_LIMITS.title} placeholder="What is it?" />
            <Field
              label="Description"
              value={description}
              onChange={setDescription}
              maxLength={EDIT_LIMITS.description}
              placeholder="Anything a trader should know: marks, missing parts, how long you have had it."
              multiline
            />
            <Field
              label="What you want in return"
              value={wanted}
              onChange={setWanted}
              maxLength={EDIT_LIMITS.wanted}
              placeholder="Optional. Leave empty and you are open to offers."
              multiline
            />
            <EditComesWith
              category={item.category}
              perishable={!!item.perishable}
              value={included}
              onChange={setIncluded}
            />
          </View>

          <View style={s.band} />

          <View style={s.facts}>
            {[
              ["Category", item.categoryLabel],
              ["Condition", item.conditionLabel],
              ["Value", item.valueLeaves !== null ? `${item.valueLeaves.toLocaleString("en-US")} · ${bracket}` : "Not set"],
            ].map(([k, v], i) => (
              <View key={k} style={[s.fact, i < 2 && s.factLine]} accessible accessibilityLabel={`${k}: ${v}. Locked.`}>
                <Text style={s.factKey}>{k}</Text>
                <Text style={s.factValue}>{v}</Text>
                <LockIcon size={15} stroke={2} color="#8a8f85" />
              </View>
            ))}
            <Text style={s.factNote}>Set when you post, so a bracket can&apos;t be changed after offers come in.</Text>
          </View>

          <View style={s.band} />

          <Tappable onPress={editHubs} disabled={busy} accessibilityRole="button" accessibilityLabel="Change where you can meet" style={s.hubs} pressedStyle={{ backgroundColor: rd.canvas }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.hubsTitle}>Where you can meet</Text>
              <Text style={s.hubsSub} numberOfLines={2}>
                {hubs.length > 0 ? hubs.map((h) => h.name).join(" · ") : "None yet. Add up to five public hubs where traders can meet you."}
              </Text>
            </View>
            <Text style={s.change}>Change</Text>
          </Tappable>
        </ScrollView>

        <View style={[s.footer, { paddingBottom: insets.bottom + 14 }]}>
          <Tappable
            onPress={save}
            disabled={blocked}
            accessibilityRole="button"
            accessibilityState={{ disabled: blocked }}
            style={[s.save, blocked && { opacity: 0.45 }]}
            pressedStyle={{ opacity: 0.85 }}
          >
            {update.isPending ? <ActivityIndicator color={rd.white} /> : <Text style={s.saveText}>Save changes</Text>}
          </Tappable>
          <Tappable onPress={confirmRemove} disabled={busy} accessibilityRole="button" accessibilityLabel="Remove listing" style={s.trash} pressedStyle={{ opacity: 0.8 }}>
            {remove.isPending ? <ActivityIndicator color={rd.red} /> : <TrashIcon size={20} stroke={2} color={rd.ink} />}
          </Tappable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/**
 * One labelled input, with its remaining-characters count.
 *
 * `maxLength` is the server's own cap, mirrored from EDIT_LIMITS, so the field
 * stops at the boundary instead of letting somebody write 300 characters of
 * "what I want" and be told no by a 400. The counter appears only in the last
 * fifth of the allowance — a permanent "0 / 5000" is noise on a field nobody
 * will fill.
 */
function Field({
  label,
  value,
  onChange,
  maxLength,
  placeholder,
  multiline = false,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  maxLength: number;
  placeholder: string;
  multiline?: boolean;
}) {
  const left = maxLength - value.length;
  const near = left <= Math.round(maxLength / 5);

  return (
    <View style={s.box}>
      <View style={s.labelRow}>
        <Text style={s.boxLabel}>{label}</Text>
        <Text style={[s.boxLabel, near && left === 0 ? { color: rd.red } : null]}>{`${value.length} / ${maxLength}`}</Text>
      </View>
      <TextInput
        value={value}
        onChangeText={onChange}
        maxLength={maxLength}
        placeholder={placeholder}
        placeholderTextColor="#8a8f85"
        accessibilityLabel={label}
        multiline={multiline}
        style={[s.input, multiline && s.inputMulti]}
      />
    </View>
  );
}

/** "Comes with" on Edit listing: the same chips and icons as posting. */
function EditComesWith({ category, perishable, value, onChange }: {
  category: string;
  perishable: boolean;
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const known = (CATEGORIES as readonly string[]).includes(category) ? (category as Category) : null;
  const suggestions = includedSuggestions(known, perishable);
  const own = value.filter((l) => !suggestions.some((x) => x.toLowerCase() === l.toLowerCase()));
  const isOn = (l: string) => value.some((v) => v.toLowerCase() === l.toLowerCase());
  const toggle = (l: string) => onChange(isOn(l) ? value.filter((v) => v.toLowerCase() !== l.toLowerCase()) : cleanIncluded([...value, l]));
  return (
    <View style={{ gap: 8 }}>
      <Text style={s.boxLabel}>Comes with</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {[...suggestions, ...own].map((l) => (
          <RdChip key={l} label={l} small icon={includedIcon(l)} on={isOn(l)} disabled={value.length >= MAX_INCLUDED && !isOn(l)} onPress={() => toggle(l)} />
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: rd.white },
  bar: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 8, paddingLeft: 4, paddingRight: 12, borderBottomWidth: 1, borderBottomColor: rd.line },
  barBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  barTitle: { flex: 1, fontFamily: rf.bold, fontSize: 18, color: rd.ink },
  preview: { padding: 8 },
  previewText: { fontFamily: rf.bold, fontSize: 15, color: rd.green },
  pressedText: { opacity: 0.6 },
  you: { flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 12, paddingHorizontal: 16, paddingBottom: 10 },
  face: { width: 40, height: 40, borderRadius: 20, backgroundColor: rd.control },
  faceFallback: { alignItems: "center", justifyContent: "center", backgroundColor: "#cfe3c8" },
  faceInitial: { fontFamily: rf.bold, fontSize: 16, color: rd.green },
  youName: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  youMeta: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  photoRow: { flexDirection: "row", gap: 8, paddingHorizontal: 16 },
  photo: { width: 84, height: 84, borderRadius: 10, overflow: "hidden", backgroundColor: rd.control },
  coverTag: { position: "absolute", left: 4, top: 4, backgroundColor: rd.scrimBadge, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 },
  coverText: { fontFamily: rf.bold, fontSize: 10.5, color: rd.white },
  photoNote: { flex: 1, height: 84, borderRadius: 10, backgroundColor: "#f6f7f4", borderWidth: 1, borderColor: rd.line, alignItems: "center", justifyContent: "center", gap: 2, paddingHorizontal: 6 },
  photoNoteText: { fontFamily: rf.regular, fontSize: 11.5, color: rd.muted, textAlign: "center" },
  fields: { paddingTop: 14, paddingHorizontal: 16, gap: 10 },
  box: { borderWidth: 1, borderColor: rd.chipLine, borderRadius: 10, paddingTop: 7, paddingHorizontal: 12, paddingBottom: 9 },
  labelRow: { flexDirection: "row", justifyContent: "space-between" },
  boxLabel: { fontFamily: rf.regular, fontSize: 12, color: rd.muted },
  input: { fontFamily: rf.regular, fontSize: 15, lineHeight: 21, color: rd.ink, paddingVertical: 2, paddingHorizontal: 0 },
  // textAlignVertical is the Android-only fix for multiline text starting
  // vertically centred; iOS already tops it out and ignores the property.
  inputMulti: { minHeight: 64, textAlignVertical: "top" },
  band: { height: 8, backgroundColor: rd.lineSoft, marginTop: 14 },
  facts: { paddingTop: 4, paddingHorizontal: 16 },
  fact: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 11 },
  factLine: { borderBottomWidth: 1, borderBottomColor: rd.lineSoft },
  factKey: { flex: 1, fontFamily: rf.regular, fontSize: 14, color: rd.muted },
  factValue: { fontFamily: rf.semi, fontSize: 14, color: rd.ink },
  factNote: { fontFamily: rf.regular, fontSize: 12, color: "#8a8f85", marginTop: -2 },
  hubs: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 16 },
  hubsTitle: { fontFamily: rf.bold, fontSize: 14.5, color: rd.ink },
  hubsSub: { fontFamily: rf.regular, fontSize: 13, color: rd.muted },
  change: { fontFamily: rf.semi, fontSize: 14, color: rd.green },
  footer: { flexDirection: "row", gap: 8, paddingTop: 12, paddingHorizontal: 16, borderTopWidth: 1, borderTopColor: rd.line },
  save: { flex: 1, height: 50, borderRadius: 12, backgroundColor: rd.green, alignItems: "center", justifyContent: "center" },
  saveText: { fontFamily: rf.bold, fontSize: 16, color: rd.white },
  trash: { width: 52, height: 50, borderRadius: 12, backgroundColor: rd.control, alignItems: "center", justifyContent: "center" },
});
