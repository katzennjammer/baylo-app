import { Image } from "expo-image";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View, type TextInput } from "react-native";

import { CATEGORY_LABELS, CONDITIONS, type Category, type Condition } from "../../api/post";
import { leadPhoto } from "../../post/photos";
import { DESCRIPTION_MAX, titleError, usePost, type QuantityUnit, type TradeWithinHours } from "../../post/state";
import { includedIcon, includedSuggestions, MAX_INCLUDED, MAX_INCLUDED_LENGTH } from "../../lib/included";
import { AiTag, aiCard } from "../paper-kit";
import { rd, rf } from "../../theme/redesign";
import { rules } from "../../theme/post-tokens";
import { RdBoxes, RdCategorySheet, RdChip, RdInput, RdLabel, RdLink, RdSegment, rdPost } from "./rd-post";
import { useCountdown } from "./ui";
import { Tappable } from "../Tappable";

const UNITS: { value: QuantityUnit; label: string }[] = [
  { value: "PCS", label: "pieces" },
  { value: "KG", label: "kg" },
  { value: "LITERS", label: "liters" },
];
const WINDOWS: { value: TradeWithinHours; label: string }[] = [
  { value: 6, label: "6 hours" },
  { value: 24, label: "24 hours" },
];

/**
 * Boards 15, 15b and 15c, Post: what is it. The photo check's guess on top,
 * Standard or Perishable, the title, the category it suggested (with how sure
 * it was), then the condition and description for an item, or how much and
 * how long for food. A relist (15c) arrives here prefilled from the draft.
 */
export function RdStepDetails({ titleRef, onFieldBlur, retryDetection, relist, onComesWithFocus }: {
  /** Scrolls the screen so the "Add your own" box sits above the keyboard. */
  onComesWithFocus?: () => void;
  titleRef: React.RefObject<TextInput | null>;
  onFieldBlur: () => void;
  retryDetection: () => void;
  /** Set when the draft came from "Relist" on an expired food listing. */
  relist: boolean;
}) {
  const { state, dispatch } = usePost();
  const [pickerOpen, setPickerOpen] = useState(false);
  const lead = leadPhoto(state.photos);
  const phase = state.detection.phase;
  const top3 = state.detection.original?.categoryTop3 ?? [];
  const error = titleError(state);
  const brand = state.detection.original?.brand;
  // Where the condition came from (3 Dec 2026), until the person picks one.
  // An unsure guess is not shown as an answer: the field starts at Good and
  // this asks them to check. Older servers send no conditionSure: no note.
  const sure = state.detection.original?.conditionSure;
  const conditionNote = !state.conditionPrefilled || sure === undefined
    ? null
    : sure
      ? "Baylo picked this from your photos. Change it if it's off."
      : "Baylo couldn't tell the condition from your photos, so it starts at Good. Pick the one that fits.";
  const brandMissing = !!brand && !!state.detection.original?.brandEvidence && !state.title.toLowerCase().includes(brand.toLowerCase()) && `${brand} ${state.title}`.length <= rules.titleMax;
  const limit = state.rateLimit?.action === "detect" ? state.rateLimit : null;
  const secondsLeft = useCountdown(limit?.until ?? null, () => dispatch({ type: "rate-limit/clear" }));

  const chooseCategory = (category: Category) => {
    setPickerOpen(false);
    if (phase === "failed" || phase === "idle") dispatch({ type: "field/category", value: category });
    else dispatch({ type: "detect/correct", category, title: state.title });
  };

  // The guesses as chips. A category chosen from the sheet that is not one of
  // them is shown first, so the choice is always on screen.
  const chips: { category: Category; label: string }[] = top3.map((g) => ({ category: g.category, label: `${CATEGORY_LABELS[g.category]} · ${g.confidence}%` }));
  if (state.category && !chips.some((c) => c.category === state.category)) chips.unshift({ category: state.category, label: CATEGORY_LABELS[state.category] });

  const intro = relist
    ? null
    : phase === "detecting"
      ? "Baylo is looking at your photo. This takes a few seconds."
      : phase === "failed" || phase === "idle"
        ? "Baylo couldn't tell what this is. Fill it in below."
        : state.isPerishable && state.perishablePrefilled
          ? "Baylo thinks this is food, so it's set as perishable. Change it if that's wrong."
          : "Baylo looked at your photo and filled in what it could. Check it and change anything that's off.";

  return (
    <View style={rdPost.body}>
      <View style={[rdPost.row, !relist && aiCard]}>
        {lead ? <Image source={{ uri: lead.localUri }} contentFit="cover" style={rdPost.ref} /> : <View style={[rdPost.ref, s.noPhoto]}><Text style={s.noPhotoText}>Your photo</Text></View>}
        {relist ? (
          <Text style={rdPost.note}>
            <Text style={{ fontFamily: rf.bold }}>{`Relisting your ${state.title ? state.title.toLowerCase() : "listing"}.`}</Text>
            {` Photos and details are copied from the expired listing. The ${state.tradeWithinHours}-hour clock starts when you post; the old listing stays as it was.`}
          </Text>
        ) : (
          <View style={{ flex: 1, gap: 6 }}>
            <AiTag label="Photo check" />
            <Text style={[rdPost.note, { flex: 0, fontSize: 13, lineHeight: 18 }]}>{intro}</Text>
            {phase === "detecting" ? <ActivityIndicator size="small" color={rd.green} style={{ alignSelf: "flex-start" }} /> : null}
            {limit ? <RdLink label={secondsLeft > 0 ? `Try again in ${secondsLeft}s` : "Look at the photo again"} disabled={secondsLeft > 0} onPress={retryDetection} /> : null}
          </View>
        )}
      </View>

      <RdSegment
        options={[{ value: "standard", label: "Standard item" }, { value: "perishable", label: "Perishable" }]}
        value={state.isPerishable ? "perishable" : "standard"}
        onChange={(v) => dispatch({ type: "item-type/set", perishable: v === "perishable" })}
      />

      <View style={rdPost.block}>
        <RdLabel>Title</RdLabel>
        <RdInput
          inputRef={titleRef}
          value={state.title}
          onChangeText={(v) => dispatch({ type: "field/title", value: v })}
          onBlur={onFieldBlur}
          placeholder="What is it? Brand and size help"
          maxLength={rules.titleMax}
          returnKeyType="done"
          style={error ? { borderColor: rd.red } : undefined}
        />
        {error ? <Text style={[rdPost.small, { color: rd.red }]}>{error}</Text> : null}
        {brandMissing && brand ? (
          <Text style={rdPost.small}>
            {`Baylo saw "${brand}" on it. `}
            <Text style={{ color: rd.green, fontFamily: rf.semi }} onPress={() => dispatch({ type: "detect/brand-title", value: state.title ? `${brand} ${state.title}` : brand })}>Add it to the title</Text>
          </Text>
        ) : null}
      </View>

      <View style={rdPost.block}>
        <View style={s.labelRow}>
          <RdLabel>Category</RdLabel>
          {top3.length > 0 ? <Text style={rdPost.small}>Suggested by Baylo's photo check</Text> : null}
        </View>
        {chips.length > 0 ? (
          <View style={rdPost.wrap}>
            {chips.map((c) => <RdChip key={c.category} label={c.label} on={state.category === c.category} onPress={() => chooseCategory(c.category)} />)}
          </View>
        ) : null}
        <RdLink label={chips.length > 0 ? "Choose another category" : "Choose a category"} onPress={() => setPickerOpen(true)} />
      </View>

      {state.isPerishable ? (
        <>
          <View style={rdPost.block}>
            <RdLabel>How much</RdLabel>
            <View style={s.qtyRow}>
              <RdInput
                value={state.quantity}
                onChangeText={(v) => dispatch({ type: "field/quantity", value: v.replace(/[^0-9.]/g, "") })}
                onBlur={onFieldBlur}
                keyboardType="decimal-pad"
                placeholder="12"
                accessibilityLabel="Quantity"
                maxLength={6}
                style={{ width: 110 }}
              />
              <RdBoxes options={UNITS} value={state.quantityUnit} onChange={(u) => dispatch({ type: "field/quantity-unit", value: u })} />
            </View>
          </View>
          <View style={rdPost.block}>
            <RdLabel>Trade it within</RdLabel>
            <RdBoxes tall options={WINDOWS} value={state.tradeWithinHours} onChange={(h) => dispatch({ type: "field/trade-within", value: h })} />
            <Text style={rdPost.small}>After that the listing closes by itself, so nobody offers on food that's gone off. Perishables show in Home's "Explore food" row.</Text>
          </View>
          <ComesWith onFocusInput={onComesWithFocus} />
        </>
      ) : (
        <>
          <View style={rdPost.block}>
            <RdLabel>Condition</RdLabel>
            <RdBoxes
              options={CONDITIONS.map((c) => ({ value: c.value as Condition, label: c.label }))}
              value={state.condition}
              onChange={(c) => dispatch({ type: "field/condition", value: c })}
            />
            <Text style={rdPost.small}>{CONDITIONS.find((c) => c.value === state.condition)?.description}</Text>
            {conditionNote ? <Text style={rdPost.small}>{conditionNote}</Text> : null}
          </View>
          <ComesWith onFocusInput={onComesWithFocus} />
          <View style={rdPost.block}>
            <RdLabel note="Optional">Description</RdLabel>
            <RdInput
              multiline
              value={state.description ?? ""}
              onChangeText={(v) => dispatch({ type: "field/description", value: v })}
              onBlur={onFieldBlur}
              placeholder="Leave blank and Baylo writes it from your details"
              maxLength={DESCRIPTION_MAX}
            />
          </View>
        </>
      )}

      <RdCategorySheet open={pickerOpen} selected={state.category} onSelect={chooseCategory} onClose={() => setPickerOpen(false)} />
    </View>
  );
}

/**
 * "Comes with" (1 Dec 2026): what the owner will bring to the swap. Chips
 * suggested from the category (food has its own list), each with its icon,
 * plus "+ Add your own". Nothing is ticked for them: a photo can't show the
 * charger in the drawer. The other trader ticks these off before swapping.
 */
function ComesWith({ onFocusInput }: { onFocusInput?: () => void }) {
  const { state, dispatch } = usePost();
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const picked = state.included ?? [];
  const suggestions = includedSuggestions(state.category, state.isPerishable);
  const isOn = (label: string) => picked.some((l) => l.toLowerCase() === label.toLowerCase());
  // Their own words, shown after the suggestions so a typed thing stays on screen.
  const own = picked.filter((l) => !suggestions.some((x) => x.toLowerCase() === l.toLowerCase()));
  const full = picked.length >= MAX_INCLUDED;
  const add = () => {
    const label = text.replace(/\s+/g, " ").trim();
    if (label && !isOn(label)) dispatch({ type: "field/included-toggle", value: label });
    setText("");
    // Stays open for the next one; closes when empty.
    if (!label) setAdding(false);
  };
  return (
    <View style={rdPost.block}>
      <RdLabel note="Optional">Comes with</RdLabel>
      <Text style={rdPost.small}>Tap what you'll bring. The other trader checks these before you swap codes.</Text>
      <View style={rdPost.wrap}>
        {[...suggestions, ...own].map((label) => (
          <RdChip
            key={label}
            label={label}
            icon={includedIcon(label)}
            on={isOn(label)}
            disabled={full && !isOn(label)}
            onPress={() => dispatch({ type: "field/included-toggle", value: label })}
          />
        ))}
      </View>
      {adding ? (
        <View style={s.addRow}>
          <RdInput
            value={text}
            onChangeText={setText}
            onSubmitEditing={add}
            onFocus={onFocusInput}
            autoFocus
            blurOnSubmit={false}
            placeholder="Something else, like utensils"
            maxLength={MAX_INCLUDED_LENGTH}
            returnKeyType="done"
            style={{ flex: 1 }}
          />
          <Tappable onPress={add} disabled={!text.trim()} accessibilityRole="button" accessibilityLabel="Add" style={[s.addBtn, !text.trim() && { opacity: 0.4 }]}>
            <Text style={s.addBtnText}>Add</Text>
          </Tappable>
        </View>
      ) : full ? (
        <Text style={rdPost.small}>{`That's ${MAX_INCLUDED}, the most a listing can show.`}</Text>
      ) : (
        <RdLink label="+ Add your own" onPress={() => setAdding(true)} />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  noPhoto: { alignItems: "center", justifyContent: "center" },
  noPhotoText: { fontFamily: rf.regular, fontSize: 11, color: rd.muted, textAlign: "center" },
  labelRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  qtyRow: { flexDirection: "row", gap: 8 },
  addRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  addBtn: { backgroundColor: rd.yellow, borderRadius: 12, paddingHorizontal: 18, alignSelf: "stretch", alignItems: "center", justifyContent: "center" },
  addBtnText: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
});
