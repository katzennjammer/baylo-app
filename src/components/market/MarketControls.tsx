import { forwardRef } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { rd, rf } from "../../theme/redesign";
import { Tappable } from "../Tappable";
import { RdClose, RdFilterLines, RdGrid, RdMap, RdSearch } from "./glyphs";

/**
 * Board 2's one toolbar row: the "Search listings" pill with the filter
 * button at its end (a red dot while a filter is on), and the Grid | Map
 * switch beside it. Market searches LISTINGS only; people, shops and hubs are
 * found from the magnifier in the top bar (comment on 2e, 29 Nov 2026).
 *
 * With `onOpen` (round 2, 30 Nov 2026) the pill is not typed into: tapping it
 * opens the search page, and it only shows the current query.
 */
export const MarketSearchRow = forwardRef<
  TextInput,
  {
    value: string;
    onChange?: (next: string) => void;
    onSubmit?: () => void;
    /** Open the search page instead of typing here. */
    onOpen?: () => void;
    onClear: () => void;
    placeholder?: string;
    filterActive?: boolean;
    onFilter?: () => void;
    view: "grid" | "map";
    onView: (next: "grid" | "map") => void;
  }
>(function MarketSearchRow(
  { value, onChange, onSubmit, onOpen, onClear, placeholder = "Search listings", filterActive, onFilter, view, onView },
  ref,
) {
  return (
    <View style={s.row}>
      <View style={s.field}>
        <RdSearch size={18} color={rd.muted} />
        {onOpen ? (
          <Tappable onPress={onOpen} accessibilityRole="search" accessibilityLabel={value ? `Search: ${value}` : placeholder} style={s.opener}>
            <Text style={[s.openerText, !value && { color: rd.muted }]} numberOfLines={1}>{value || placeholder}</Text>
          </Tappable>
        ) : (
        <TextInput
          ref={ref}
          value={value}
          onChangeText={onChange}
          onSubmitEditing={onSubmit}
          returnKeyType="search"
          placeholder={placeholder}
          placeholderTextColor={rd.muted}
          autoCorrect={false}
          maxLength={100}
          style={s.input}
          accessibilityLabel={placeholder}
        />
        )}
        {value.length > 0 ? (
          <Tappable onPress={onClear} accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8} style={s.clear}>
            <RdClose size={16} color={rd.muted} />
          </Tappable>
        ) : null}
        {onFilter ? (
          <Tappable
            onPress={onFilter}
            accessibilityRole="button"
            accessibilityLabel={filterActive ? "Filters, on" : "Filters"}
            style={s.filter}
            pressedStyle={s.pressed}
          >
            <RdFilterLines size={18} color={rd.ink} />
            {filterActive ? <View style={s.dot} /> : null}
          </Tappable>
        ) : null}
      </View>
      <View style={s.toggle} accessibilityRole="radiogroup" accessibilityLabel="View">
        <Tappable
          onPress={() => onView("grid")}
          accessibilityRole="radio"
          accessibilityState={{ selected: view === "grid" }}
          accessibilityLabel="Grid view"
          style={[s.seg, view === "grid" && s.segOn]}
        >
          <RdGrid size={18} color={rd.ink} />
        </Tappable>
        <Tappable
          onPress={() => onView("map")}
          accessibilityRole="radio"
          accessibilityState={{ selected: view === "map" }}
          accessibilityLabel="Map view: Safe Hubs"
          style={[s.seg, view === "map" && s.segOn]}
        >
          <RdMap size={18} color={rd.ink} />
        </Tappable>
      </View>
    </View>
  );
});

export type MarketChip = { key: string; label: string; selected: boolean; onPress: () => void; /** Board 2h: an × on the selected chip. */ removable?: boolean };

/** The chip rail: yellow when on, white when off (Market C). */
export function MarketChips({ chips }: { chips: MarketChip[] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
      {chips.map((c) => (
        <Tappable
          key={c.key}
          onPress={c.onPress}
          accessibilityRole="button"
          accessibilityState={{ selected: c.selected }}
          style={[s.chip, c.selected ? s.chipOn : s.chipOff]}
          pressedStyle={s.pressed}
        >
          <Text style={s.chipText}>{c.label}</Text>
          {c.selected && c.removable ? <RdClose size={13} color={rd.ink} /> : null}
        </Tappable>
      ))}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  opener: { flex: 1, alignSelf: "stretch", justifyContent: "center" },
  openerText: { fontFamily: rf.regular, fontSize: 14.5, color: rd.ink },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  // Market C (john, 2 Dec 2026): a dashed box on the paper.
  field: {
    flex: 1,
    minWidth: 0,
    height: 44,
    borderRadius: 12,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: "#e0d3b8",
    backgroundColor: "#fffdf6",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingLeft: 12,
    paddingRight: 6,
  },
  input: { flex: 1, minWidth: 0, fontFamily: rf.regular, fontSize: 14.5, color: rd.ink, paddingVertical: 0 },
  clear: { width: 24, height: 24, alignItems: "center", justifyContent: "center" },
  filter: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: rd.white,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: {
    position: "absolute",
    top: 3,
    right: 3,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: rd.red,
    borderWidth: 1.5,
    borderColor: rd.white,
  },
  pressed: { opacity: 0.7 },
  toggle: {
    flexDirection: "row",
    backgroundColor: rd.white,
    borderRadius: 12,
    padding: 3,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  seg: { width: 36, height: 38, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  segOn: { backgroundColor: rd.yellow },
  chips: { gap: 8, paddingHorizontal: 14, paddingVertical: 3 },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 7,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  chipOn: { backgroundColor: rd.yellow },
  chipOff: { backgroundColor: rd.white },
  chipText: { fontFamily: rf.semi, fontSize: 13.5, color: rd.ink },
});
