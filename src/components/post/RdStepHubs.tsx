import { useMemo, useState } from "react";
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useHubs } from "../../api/hubs";
import type { SafeZoneHub } from "../../api/types";
import { distanceKm, formatDistanceKm, useLastKnownLocation } from "../../lib/hub-distance";
import { usePost } from "../../post/state";
import { rd, rf } from "../../theme/redesign";
import { rules } from "../../theme/post-tokens";
import { openDirections } from "../map/directions";
import { HubMap } from "../map/HubMap";
import { MapErrorBoundary } from "../map/MapErrorBoundary";
import type { MapHub } from "../map/map-html";
import { MascotEmptyState } from "../MascotEmptyState";
import { Tappable } from "../Tappable";
import { Ticket } from "../paper-kit";
import { PostBack, PostMapGlyph, PostSearch, PostTick, PostX, rdPost } from "./rd-post";

function hubLine(h: SafeZoneHub): string {
  return [h.typeLabel, h.landmark].filter(Boolean).join(" · ");
}

/**
 * Board 17, Post: choose Safe Hubs. A search, the map button, the chosen hubs
 * as chips, then the matches and the hubs near you with a box to tick. The map
 * button opens board 17b, the same choice on a map.
 */
export function RdStepHubs() {
  const { state, dispatch } = usePost();
  return <RdHubsPicker hubIds={state.hubIds} onToggle={(id) => dispatch({ type: "hub/toggle", id })} />;
}

/**
 * The list-and-map hub choice itself, for the post flow and for "Where you can
 * meet" on a live listing (edit-hubs). `extraHubs` are closed hubs the listing
 * still names; `suggested` are the other trader's hubs, listed first.
 */
export function RdHubsPicker({
  hubIds,
  onToggle,
  title = "Where can you meet?",
  sub = `Pick up to ${rules.maxHubs} Safe Hubs. Traders choose one of them when they offer.`,
  extraHubs = [],
  suggested,
}: {
  hubIds: string[];
  onToggle: (id: string) => void;
  title?: string;
  sub?: string;
  extraHubs?: SafeZoneHub[];
  suggested?: Set<string>;
}) {
  const state = { hubIds };
  const { data, isPending, isError } = useHubs();
  const here = useLastKnownLocation();
  const [q, setQ] = useState("");
  const [mapOpen, setMapOpen] = useState(false);

  const hubs = useMemo(() => {
    const listed = data?.hubs ?? [];
    const seen = new Set(listed.map((h) => h.id));
    const all = [...listed, ...extraHubs.filter((h) => !seen.has(h.id))].filter((h) => h.isActive || hubIds.includes(h.id));
    if (!here) return all;
    return [...all].sort((a, b) => distanceKm(here.latitude, here.longitude, a) - distanceKm(here.latitude, here.longitude, b));
  }, [data?.hubs, here, hubIds, extraHubs]);
  const byId = useMemo(() => new Map(hubs.map((h) => [h.id, h])), [hubs]);
  const needle = q.trim().toLowerCase();
  const results = needle ? hubs.filter((h) => `${h.name} ${h.city} ${h.landmark} ${h.typeLabel}`.toLowerCase().includes(needle)) : [];
  const theirs = !needle && suggested ? hubs.filter((h) => suggested.has(h.id) && h.isActive) : [];
  const near = (needle ? hubs.filter((h) => !results.includes(h)).slice(0, 5) : hubs).filter((h) => !theirs.includes(h));
  const chosen = state.hubIds.map((id) => byId.get(id)).filter((h): h is SafeZoneHub => !!h);
  const atLimit = state.hubIds.length >= rules.maxHubs;
  const km = (h: SafeZoneHub) => (here ? formatDistanceKm(distanceKm(here.latitude, here.longitude, h)) : null);
  const toggle = onToggle;

  const row = (h: SafeZoneHub) => {
    const on = state.hubIds.includes(h.id);
    const off = !on && atLimit;
    return (
      <Tappable key={h.id} onPress={off ? undefined : () => toggle(h.id)} disabled={off} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: off }}
        style={[s.row, off && { opacity: 0.5 }]}>
        <View style={[s.box, on ? s.boxOn : s.boxOff]}>{on ? <PostTick /> : null}</View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[s.name, !h.isActive && { textDecorationLine: "line-through" }]} numberOfLines={1}>{h.name}</Text>
          <Text style={rdPost.small} numberOfLines={1}>{hubLine(h)}</Text>
        </View>
        {km(h) ? <Text style={s.km}>{km(h)}</Text> : null}
      </Tappable>
    );
  };

  return (
    <View style={[rdPost.body, { gap: 12 }]}>
      <View>
        <Text style={s.h2}>{title}</Text>
        <Text style={s.sub}>{sub}</Text>
      </View>

      <View style={s.searchRow}>
        <View style={[s.search, needle && { borderColor: rd.green, borderWidth: 1.5 }]}>
          <PostSearch />
          <TextInput value={q} onChangeText={setQ} placeholder="Search hubs" placeholderTextColor={rd.muted} style={s.searchInput} autoCorrect={false} returnKeyType="search" />
          {q ? <Tappable onPress={() => setQ("")} accessibilityRole="button" accessibilityLabel="Clear" hitSlop={10}><PostX /></Tappable> : null}
        </View>
        <Tappable onPress={() => setMapOpen(true)} accessibilityRole="button" accessibilityLabel="Pick on the map" style={s.mapBtn}><PostMapGlyph /></Tappable>
      </View>

      {chosen.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
          <Text style={rdPost.small}>{`${chosen.length} of ${rules.maxHubs}`}</Text>
          {chosen.map((h) => (
            <Tappable key={h.id} onPress={() => toggle(h.id)} accessibilityRole="button" accessibilityLabel={`Remove ${h.name}`} style={s.chip}>
              <Text style={s.chipText} numberOfLines={1}>{h.name}</Text>
              <PostX size={12} color={rd.white} w={3} />
            </Tappable>
          ))}
        </ScrollView>
      ) : null}

      {isPending ? (
        <ActivityIndicator color={rd.green} style={{ marginTop: 20 }} />
      ) : isError || hubs.length === 0 ? (
        <MascotEmptyState pose="search" size={96} title="No Safe Hubs near you yet" message="You can post without one and agree a place in chat." />
      ) : (
        <>
          {needle ? (
            <View>
              <Text style={s.section}>{`Results for "${q.trim()}"`}</Text>
              {results.length ? results.map(row) : <Text style={[rdPost.small, { paddingVertical: 11 }]}>No hub by that name.</Text>}
            </View>
          ) : null}
          {theirs.length ? (
            <View>
              <Text style={s.section}>They already offer</Text>
              {theirs.map(row)}
            </View>
          ) : null}
          {near.length ? (
            <View>
              <Text style={s.section}>{here ? "Near you" : "All Safe Hubs"}</Text>
              {near.map(row)}
            </View>
          ) : null}
        </>
      )}

      <HubPickerMap open={mapOpen} onClose={() => setMapOpen(false)} hubs={hubs} chosen={state.hubIds} onToggle={toggle} here={here} />
    </View>
  );
}

/** Board 17b: the same choice on the map. Tap a pin, then add or remove it. */
function HubPickerMap({ open, onClose, hubs, chosen, onToggle, here }: {
  open: boolean;
  onClose: () => void;
  hubs: SafeZoneHub[];
  chosen: string[];
  onToggle: (id: string) => void;
  here: { latitude: number; longitude: number } | null;
}) {
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const needle = q.trim().toLowerCase();
  // Round 2 (3 Dec 2026): a search shows only the matches, on name, city,
  // landmark or type, and the map refits to them (fitHubs). Before, it
  // filtered the pins but kept the view on you and your chosen hubs, so the
  // matches sat off screen and the search looked broken.
  const matches = (h: SafeZoneHub) => [h.name, h.city, h.landmark, h.typeLabel].filter(Boolean).join(" ").toLowerCase().includes(needle);
  const visible = needle ? hubs.filter(matches) : hubs;
  const mapHubs: MapHub[] = visible.map((h) => ({ id: h.id, name: h.name, type: h.type, latitude: h.latitude, longitude: h.longitude, isActive: h.isActive, nearby: chosen.includes(h.id) }));
  const selected = hubs.find((h) => h.id === selectedId) ?? null;
  const isChosen = selected ? chosen.includes(selected.id) : false;
  const full = chosen.length >= rules.maxHubs;

  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: "#e8ede4" }}>
        <MapErrorBoundary hubs={visible} listHubs={false}>
          <HubMap hubs={mapHubs} userLocation={here} fitHubs={!!needle} interactive selectedHubId={selectedId} onSelectHub={setSelectedId} attributionAt="bottom" style={StyleSheet.absoluteFill} emptyMessage="No hubs match that search." />
        </MapErrorBoundary>

        <View style={[s.mapTop, { top: insets.top + 12 }]} pointerEvents="box-none">
          <Tappable onPress={onClose} accessibilityRole="button" accessibilityLabel="Back to the list" style={s.round}><PostBack size={20} /></Tappable>
          <View style={s.mapSearch}>
            <PostSearch />
            <TextInput value={q} onChangeText={setQ} placeholder="Search hubs" placeholderTextColor={rd.muted} style={s.searchInput} autoCorrect={false} />
          </View>
          <View style={s.count}><Text style={s.countText}>{`${chosen.length} of ${rules.maxHubs}`}</Text></View>
        </View>
        <View style={[s.hintWrap, { top: insets.top + 66 }]} pointerEvents="none">
          <Text style={s.hint}>
            {needle
              ? `${visible.length} ${visible.length === 1 ? "hub matches" : "hubs match"} “${q.trim()}”`
              : "Tap a pin, then add it or take it off"}
          </Text>
        </View>

        <View style={[s.sheet, { paddingBottom: Math.max(18, insets.bottom + 8) }]}>
          <View style={s.grab} />
          {selected ? (
            <>
              <View>
                <Text style={s.sheetName}>{selected.name}</Text>
                <Text style={s.sheetLine}>{hubLine(selected)}</Text>
                <Text style={s.sheetMeta}>{[here ? formatDistanceKm(distanceKm(here.latitude, here.longitude, selected)) : null, selected.city].filter(Boolean).join(" · ")}</Text>
              </View>
              <View style={s.sheetBtns}>
                <Ticket
                  label={isChosen ? "Remove this hub" : full ? `${rules.maxHubs} chosen already` : "Add this hub"}
                  tone={isChosen ? "white" : "yellow"}
                  onPress={() => onToggle(selected.id)}
                  disabled={!isChosen && full}
                  height={48}
                  cutFrom={rd.white}
                  style={{ flex: 1 }}
                />
                <Ticket label="Directions" tone="white" onPress={() => void openDirections({ latitude: selected.latitude, longitude: selected.longitude, name: selected.name })} height={48} cutFrom={rd.white} style={{ width: 136 }} />
              </View>
            </>
          ) : (
            <Text style={[rdPost.small, { textAlign: "center" }]}>Tap a pin to see the hub.</Text>
          )}
          <Ticket label={`Done · ${chosen.length} ${chosen.length === 1 ? "hub" : "hubs"} chosen`} tone="green" onPress={onClose} height={48} cutFrom={rd.white} />
        </View>
      </View>
    </Modal>
  );
}

const shadow = { shadowColor: rd.ink, shadowOpacity: 0.15, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3 };

const s = StyleSheet.create({
  h2: { fontFamily: rf.bold, fontSize: 18, color: rd.ink },
  sub: { fontFamily: rf.regular, fontSize: 13.5, lineHeight: 18.9, color: rd.ink2, marginTop: 3 },
  searchRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  search: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: rd.chipLine, borderRadius: 12, paddingHorizontal: 12, height: 46 },
  searchInput: { flex: 1, fontFamily: rf.regular, fontSize: 15, color: rd.ink, paddingVertical: 0 },
  mapBtn: { width: 46, height: 46, borderRadius: 12, backgroundColor: rd.lineSoft, alignItems: "center", justifyContent: "center" },
  chips: { gap: 6, alignItems: "center" },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: rd.ink, borderRadius: 999, paddingVertical: 6, paddingLeft: 12, paddingRight: 8, maxWidth: 220 },
  chipText: { fontFamily: rf.semi, fontSize: 13, color: rd.white, flexShrink: 1 },
  section: { fontFamily: rf.bold, fontSize: 12.5, letterSpacing: 0.5, textTransform: "uppercase", color: rd.muted },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: rd.lineSoft },
  box: { width: 22, height: 22, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: rd.green },
  boxOff: { borderWidth: 2, borderColor: "#b9c2b3" },
  name: { fontFamily: rf.semi, fontSize: 14.5, color: rd.ink },
  km: { fontFamily: rf.semi, fontSize: 13, color: rd.ink2 },
  mapTop: { position: "absolute", left: 12, right: 12, flexDirection: "row", alignItems: "center", gap: 8 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: rd.white, alignItems: "center", justifyContent: "center", ...shadow },
  mapSearch: { flex: 1, height: 44, borderRadius: 999, backgroundColor: rd.white, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, ...shadow },
  count: { backgroundColor: rd.ink, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 12, ...shadow },
  countText: { fontFamily: rf.bold, fontSize: 13, color: rd.white },
  hintWrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  hint: { backgroundColor: "rgba(18,20,15,0.8)", color: rd.white, borderRadius: 999, overflow: "hidden", paddingVertical: 6, paddingHorizontal: 12, fontFamily: rf.semi, fontSize: 12.5 },
  sheet: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: rd.white, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingTop: 8, paddingHorizontal: 16, gap: 10, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: -4 }, elevation: 12 },
  grab: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: rd.chipLine },
  sheetName: { fontFamily: rf.bold, fontSize: 18, color: rd.ink },
  sheetLine: { fontFamily: rf.regular, fontSize: 13.5, color: rd.ink2, marginTop: 2 },
  sheetMeta: { fontFamily: rf.regular, fontSize: 13, color: rd.muted, marginTop: 2 },
  sheetBtns: { flexDirection: "row", gap: 8 },
  sheetMain: { flex: 1, backgroundColor: rd.yellow, borderRadius: 10, paddingVertical: 13, alignItems: "center" },
  sheetMainText: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  sheetSide: { backgroundColor: rd.control, borderRadius: 10, paddingVertical: 13, paddingHorizontal: 16 },
  sheetSideText: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
});
