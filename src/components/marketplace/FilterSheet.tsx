import { useEffect, useMemo, useState } from "react";
import { Animated, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Tappable } from "../Tappable";
import { CONDITIONS, MAX_CATEGORIES, useBrowse, type BrowseFilters } from "../../api/browse";
import { BRACKET_COUNT, bracketOf, bracketRange, type Bracket } from "../../lib/brackets";
import { rd, rf } from "../../theme/redesign";
import { useHere } from "../../lib/listing-distance";
import { useDragToClose } from "../../lib/drag-to-close";

/**
 * Category, condition and value bracket, in a sheet.
 *
 * ── IT EDITS A DRAFT ────────────────────────────────────────────────────────
 *
 * Nothing here touches the live filters until Apply. The sheet holds its own
 * copy, seeded from the current filters each time it opens, and Cancel throws
 * it away. That is the difference between a control panel and a slot machine:
 * live-applying a range as somebody narrows it fires a query per tap, most of
 * them for ranges they never meant.
 *
 * The category RAIL outside the sheet is the opposite — one tap, applied
 * immediately — and the two are not inconsistent. A chip is a single complete
 * decision; a range is not complete until the person stops adjusting it.
 *
 * ── THE RANGE IS IN BRACKETS, NOT LEAVES ────────────────────────────────────
 *
 * Other people's listings show a bracket, not a figure (`src/lib/brackets.ts`),
 * so a "Min Leaves / Max Leaves" pair of number fields would be asking for a
 * unit the results never display — and would let somebody bisect a listing's
 * exact value by narrowing the range until it dropped out. Two rows of bracket
 * chips instead: pick a lowest, pick a highest. Nothing typed.
 *
 * THE WIRE IS UNCHANGED. `/api/v1/browse` still takes `minLeaves`/`maxLeaves`;
 * Apply converts the chosen brackets to their Leaf bounds, and reopening
 * converts the live bounds back to brackets with `bracketOf`, so a range set by
 * any older build still reads correctly here. An inverted pair cannot be
 * built: tapping a lowest above the highest drags the highest with it.
 */

/** The Distance row's choices, in km; null is Any. */
const DISTANCES: readonly (number | null)[] = [1, 2, 5, 10, 25, null];

export function FilterSheet({
  visible,
  filters,
  facets,
  onApply,
  onClose,
}: {
  visible: boolean;
  filters: BrowseFilters;
  facets: { category: string; label: string; count: number }[];
  onApply: (next: BrowseFilters) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const drag = useDragToClose(onClose, visible);
  const [categories, setCategories] = useState<string[]>([]);
  const [condition, setCondition] = useState<string | null>(null);
  const [minBracket, setMinBracket] = useState<Bracket | null>(null);
  const [maxBracket, setMaxBracket] = useState<Bracket | null>(null);
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [km, setKm] = useState<number | null>(null);
  // Where the phone is, if it has said. Distance needs a point to measure from.
  const here = useHere();

  useEffect(() => {
    if (!visible) return;
    setShowAllCategories(false);
    setCategories([...(filters.categories ?? [])]);
    setCondition(filters.condition ?? null);
    setMinBracket(filters.minLeaves != null ? bracketOf(filters.minLeaves) : null);
    setMaxBracket(filters.maxLeaves != null ? bracketOf(filters.maxLeaves) : null);
    setKm(filters.near?.km ?? null);
  }, [visible, filters]);

  const draft = useMemo<BrowseFilters>(
    () => ({
      q: filters.q,
      orgsOnly: filters.orgsOnly,
      businessCategories: filters.businessCategories,
      perishable: filters.perishable,
      sort: filters.sort,
      categories: categories.length > 0 ? categories : undefined,
      condition,
      minLeaves: minBracket !== null ? bracketRange(minBracket).min : null,
      maxLeaves: maxBracket !== null ? bracketRange(maxBracket).max : null,
      near: km !== null && here ? { lat: here.latitude, lng: here.longitude, km } : null,
    }),
    [filters, categories, condition, minBracket, maxBracket, km, here],
  );

  /*
   * "Show 86 results" (board 2c). /browse has no total, so the count is the
   * first page plus "+" while more exist -- the grid's own rule. Debounced so
   * a run of taps costs one request, not one per tap; with the sheet closed
   * the draft equals the live filters and the request is the grid's own.
   */
  const [counted, setCounted] = useState<BrowseFilters>(draft);
  useEffect(() => {
    const t = setTimeout(() => setCounted(draft), 400);
    return () => clearTimeout(t);
  }, [draft]);
  const preview = useBrowse(visible ? counted : filters);
  const settled = counted === draft && !preview.isPending;
  const showLabel = settled
    ? preview.items.length === 0
      ? "No results, show anyway"
      : `Show ${preview.items.length}${preview.hasNextPage ? "+" : ""} ${preview.items.length === 1 && !preview.hasNextPage ? "result" : "results"}`
    : "Show results";

  const apply = () => onApply(draft);

  const clearAll = () => {
    setCategories([]);
    setCondition(null);
    setMinBracket(null);
    setMaxBracket(null);
    setKm(null);
  };

  const pickMin = (b: Bracket) => {
    if (minBracket === b) return setMinBracket(null);
    setMinBracket(b);
    if (maxBracket !== null && maxBracket < b) setMaxBracket(b);
  };
  const pickMax = (b: Bracket) => {
    if (maxBracket === b) return setMaxBracket(null);
    setMaxBracket(b);
    if (minBracket !== null && minBracket > b) setMinBracket(b);
  };

  const toggleCategory = (c: string) =>
    setCategories((prev) =>
      prev.includes(c)
        ? prev.filter((x) => x !== c)
        : prev.length >= MAX_CATEGORIES
          ? prev
          : [...prev, c],
    );

  const shownFacets = showAllCategories ? facets : facets.slice(0, INITIAL_CATEGORIES);
  const rangeHint =
    minBracket !== null || maxBracket !== null
      ? `Brackets ${minBracket ?? 1} to ${maxBracket ?? BRACKET_COUNT} · up to one above your best item is still offerable.`
      : "Up to one above your best item is still offerable.";

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={s.scrim} onPress={onClose} accessibilityLabel="Close filters" />

      <Animated.View style={[s.sheet, { paddingBottom: 18 + insets.bottom }, drag.style]} accessibilityViewIsModal>
        <View style={s.grab} {...drag.panHandlers} accessibilityLabel="Drag down to close"><View style={s.handle} /></View>

        <View style={s.header}>
          <Text style={s.title}>Filters</Text>
          <Tappable onPress={clearAll} accessibilityRole="button" hitSlop={8} pressedStyle={s.pressed}>
            <Text style={s.clearAll}>Clear all</Text>
          </Tappable>
        </View>

        <ScrollView style={s.body} contentContainerStyle={s.bodyContent} showsVerticalScrollIndicator={false}>
          {/* Distance (30 Nov 2026): replaces the place line that sat under
              the Market title. Measured from where the phone is. */}
          <View style={s.group}>
            <Text style={s.label}>
              Distance <Text style={s.labelNote}>{here ? "from where you are" : "turn on location to use this"}</Text>
            </Text>
            <View style={s.wrap}>
              {DISTANCES.map((d) => {
                const on = km === d;
                return (
                  <Tappable
                    key={d ?? "any"}
                    onPress={() => setKm(d)}
                    disabled={!here && d !== null}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on, disabled: !here && d !== null }}
                    style={[s.chip, on ? s.on : s.off, !here && d !== null && { opacity: 0.45 }]}
                    pressedStyle={s.pressed}
                  >
                    <Text style={[s.chipText, on && s.onText]}>{d === null ? "Any" : `${d} km`}</Text>
                  </Tappable>
                );
              })}
            </View>
          </View>

          <View style={s.group}>
            <Text style={s.label}>Category</Text>
            <View style={s.wrap}>
              {shownFacets.map((f) => {
                const on = categories.includes(f.category);
                const blocked = !on && categories.length >= MAX_CATEGORIES;
                return (
                  <Tappable
                    key={f.category}
                    onPress={() => toggleCategory(f.category)}
                    disabled={blocked}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on, disabled: blocked }}
                    accessibilityLabel={`${f.label}, ${f.count}`}
                    style={[s.chip, on ? s.on : s.off, blocked && { opacity: 0.45 }]}
                    pressedStyle={s.pressed}
                  >
                    <Text style={[s.chipText, on && s.onText]}>{`${f.label} ${f.count}`}</Text>
                  </Tappable>
                );
              })}
            </View>
            {facets.length > INITIAL_CATEGORIES ? (
              <Tappable
                onPress={() => setShowAllCategories((v) => !v)}
                accessibilityRole="button"
                style={{ alignSelf: "flex-start" }}
                pressedStyle={s.pressed}
              >
                <Text style={s.link}>{showAllCategories ? "Show fewer" : `Show all ${facets.length}`}</Text>
              </Tappable>
            ) : null}
          </View>

          <View style={s.group}>
            <Text style={s.label}>Condition</Text>
            <View style={s.row}>
              {CONDITIONS.map((c) => {
                const on = condition === c.value;
                return (
                  <Tappable
                    key={c.value}
                    onPress={() => setCondition((prev) => (prev === c.value ? null : c.value))}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    style={[s.cell, on ? s.on : s.off]}
                    pressedStyle={s.pressed}
                  >
                    <Text style={[s.cellText, on && s.onText]} numberOfLines={1} adjustsFontSizeToFit>
                      {c.label}
                    </Text>
                  </Tappable>
                );
              })}
            </View>
          </View>

          <View style={s.group}>
            <Text style={s.label}>
              Lowest bracket <Text style={s.labelNote}>1 is the smallest</Text>
            </Text>
            <BracketGrid prefix="Lowest" selected={minBracket} onPick={pickMin} />
          </View>

          <View style={s.group}>
            <Text style={s.label}>Highest bracket</Text>
            <BracketGrid prefix="Highest" selected={maxBracket} onPick={pickMax} />
            <Text style={s.hint}>{rangeHint}</Text>
          </View>
        </ScrollView>

        <Tappable onPress={apply} accessibilityRole="button" style={s.primary} pressedStyle={s.pressed}>
          <Text style={s.primaryText}>{showLabel}</Text>
        </Tappable>
      </Animated.View>
    </Modal>
  );
}

/** Board 2c's ten equal squares, one row, the chosen one dark. */
function BracketGrid({
  prefix,
  selected,
  onPick,
}: {
  prefix: string;
  selected: Bracket | null;
  onPick: (bracket: Bracket) => void;
}) {
  return (
    <View style={s.brackets} accessibilityLabel={`${prefix} bracket`}>
      {BRACKETS.map((b) => {
        const on = selected === b;
        return (
          <Tappable
            key={b}
            onPress={() => onPick(b)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${prefix} bracket ${b}`}
            style={[s.bracket, on ? s.on : s.off]}
            pressedStyle={s.pressed}
          >
            <Text style={[s.bracketText, on && s.onText]}>{b}</Text>
          </Tappable>
        );
      })}
    </View>
  );
}

/** Categories shown before "Show all N". Board 2c shows five. */
const INITIAL_CATEGORIES = 5;
const BRACKETS: readonly Bracket[] = Array.from({ length: BRACKET_COUNT }, (_, i) => i + 1);

const s = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: rd.sheetScrim },
  sheet: {
    backgroundColor: rd.white,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingTop: 8,
    paddingHorizontal: 16,
    gap: 16,
    maxHeight: "88%",
  },
  grab: { alignSelf: "stretch", alignItems: "center", paddingVertical: 10, marginVertical: -10 },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: rd.chipLine },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontFamily: rf.bold, fontSize: 19, color: rd.ink },
  clearAll: { fontFamily: rf.semi, fontSize: 14, color: rd.green },
  pressed: { opacity: 0.7 },
  body: { flexGrow: 0 },
  bodyContent: { gap: 16 },
  group: { gap: 8 },
  label: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  labelNote: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1 },
  chipText: { fontFamily: rf.semi, fontSize: 13.5, color: rd.ink },
  on: { backgroundColor: rd.ink, borderColor: rd.ink },
  off: { backgroundColor: rd.white, borderColor: rd.chipLine },
  onText: { color: rd.white },
  link: { fontFamily: rf.semi, fontSize: 13.5, color: rd.green },
  row: { flexDirection: "row", gap: 6 },
  cell: { flex: 1, borderRadius: 10, borderWidth: 1, paddingVertical: 8, alignItems: "center" },
  cellText: { fontFamily: rf.semi, fontSize: 13, color: rd.ink },
  brackets: { flexDirection: "row", gap: 4 },
  bracket: { flex: 1, height: 34, borderRadius: 8, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  bracketText: { fontFamily: rf.bold, fontSize: 13.5, color: rd.ink },
  hint: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  primary: { backgroundColor: rd.green, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  primaryText: { fontFamily: rf.bold, fontSize: 16, color: rd.white },
});
