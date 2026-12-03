import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Keyboard, Linking, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useHubItems, useHubs } from "../src/api/hubs";
import type { SafeZoneHub } from "../src/api/types";
import { openDirections } from "../src/components/map/directions";
import { HubMap } from "../src/components/map/HubMap";
import { MapErrorBoundary } from "../src/components/map/MapErrorBoundary";
import type { MapHub } from "../src/components/map/map-html";
import { PostBack, PostSearch, PostX } from "../src/components/post/rd-post";
import { Tappable } from "../src/components/Tappable";
import { RdPin } from "../src/components/market/glyphs";
import { goBack } from "../src/lib/go-back";
import { distanceKm, formatDistanceKm } from "../src/lib/hub-distance";
import { ensureLocation } from "../src/lib/location-ask";
import { SUPPORT_EMAIL } from "../src/lib/suspension";
import { showDialog } from "../src/components/dialog";
import { rd, rf } from "../src/theme/redesign";
import { MarketTile } from "../src/components/market/MarketTile";
import { Stamp, Ticket } from "../src/components/paper-kit";

/** The half sheet's paper. */
const SHEET = "#fffdf6";

type Point = { latitude: number; longitude: number };

const FILTERS: { key: string; label: string; types: string[] | null }[] = [
  { key: "all", label: "All hubs", types: null },
  { key: "mall", label: "Malls", types: ["mall"] },
  { key: "gov", label: "Gov't", types: ["barangay_hall", "city_hall", "government"] },
  { key: "police", label: "Police", types: ["police_station"] },
];

/**
 * Board 13, the Safe Hub map: the whole screen is the map. Back and a hub
 * search on top, type filters under them, and a sheet for the chosen hub with
 * directions and the listings that meet there. Opened from Market's map
 * button, the Menu's Safe Hubs tile and a listing's or hub page's map.
 */
export default function HubMapScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { hub: focusId } = useLocalSearchParams<{ hub?: string }>();
  const hubsQuery = useHubs();
  const [here, setHere] = useState<Point | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(focusId ?? null);
  /** The results list under the search box (30 Nov 2026, john's phone test). */
  const [listOpen, setListOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    void ensureLocation("Baylo shows the Safe Hubs nearest to you. Your location stays on your phone.").then((p) => {
      if (alive && p) setHere(p);
    });
    return () => {
      alive = false;
    };
  }, []);

  const hubs = useMemo(() => {
    const all = hubsQuery.data?.hubs ?? [];
    return here ? [...all].sort((a, b) => distanceKm(here.latitude, here.longitude, a) - distanceKm(here.latitude, here.longitude, b)) : all;
  }, [hubsQuery.data?.hubs, here]);
  const types = FILTERS.find((f) => f.key === filter)?.types ?? null;
  const needle = q.trim().toLowerCase();
  // Name, city, landmark and street address all count, so "Gaisano", "Mandaue"
  // and "A.C. Cortes" each find the hub.
  const visible = hubs.filter((h) => (!types || types.includes(h.type)) && (!needle || `${h.name} ${h.city} ${h.landmark ?? ""} ${h.address ?? ""}`.toLowerCase().includes(needle)));
  // THE SEARCH BUG (john's phone test, 30 Nov): with a position, the map
  // opens on "you + the hubs marked nearby", and nothing was marked, so the
  // matches for "Gaisano" sat off screen while the map stayed on you. Marking
  // the matches as nearby makes the map fit you AND them.
  const mapHubs: MapHub[] = visible.map((h) => ({ id: h.id, name: h.name, type: h.type, latitude: h.latitude, longitude: h.longitude, isActive: h.isActive, nearby: !!needle, listings: h.listingCount }));
  /** A hub picked from the results list: the map opens centred on it. */
  const [picked, setPicked] = useState<string | undefined>(undefined);

  // With a position and nothing chosen, the nearest hub is shown in the sheet.
  useEffect(() => {
    if (!selectedId && here && visible[0]) setSelectedId(visible[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [here, hubsQuery.data?.hubs]);

  const selected = visible.find((h) => h.id === selectedId) ?? null;
  const city = hubs[0]?.city?.replace(/\s+city$/i, "");

  return (
    <View style={s.screen}>
      {hubsQuery.isPending ? (
        <ActivityIndicator color={rd.green} style={{ marginTop: insets.top + 140 }} />
      ) : (
        <MapErrorBoundary hubs={visible} onOpenHub={(id) => router.push({ pathname: "/hub", params: { id } })}>
          <HubMap
            hubs={mapHubs}
            userLocation={here}
            interactive
            focusHubId={picked ?? focusId}
            selectedHubId={selectedId}
            onSelectHub={setSelectedId}
            attributionAt="top"
            emptyMessage={needle ? `No Safe Hubs match "${q.trim()}".` : "No Safe Hubs of this kind yet."}
            style={StyleSheet.absoluteFill}
          />
        </MapErrorBoundary>
      )}

      <View style={[s.top, { top: insets.top + 12 }]} pointerEvents="box-none">
        <Tappable onPress={() => goBack(router)} accessibilityRole="button" accessibilityLabel="Back" style={s.round}><PostBack /></Tappable>
        <View style={s.search}>
          <PostSearch />
          <TextInput
            value={q}
            onChangeText={(v) => { setQ(v); setSelectedId(null); setListOpen(true); }}
            onFocus={() => setListOpen(true)}
            onSubmitEditing={() => {
              Keyboard.dismiss();
              setListOpen(false);
              if (visible[0]) {
                setSelectedId(visible[0].id);
                setPicked(visible[0].id);
              }
            }}
            placeholder={city ? `Search hubs in ${city}` : "Search hubs"}
            placeholderTextColor={rd.muted}
            style={s.searchInput}
            returnKeyType="search"
            autoCorrect={false}
            accessibilityLabel="Search hubs"
          />
          {q ? <Tappable onPress={() => { setQ(""); setListOpen(false); }} accessibilityRole="button" accessibilityLabel="Clear" hitSlop={10}><PostX /></Tappable> : null}
        </View>
      </View>
      {listOpen && needle && hubsQuery.isSuccess ? (
        <View style={[s.results, { top: insets.top + 62 }]}>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 300 }}>
            {visible.slice(0, 8).map((h) => (
              <Tappable
                key={h.id}
                onPress={() => {
                  Keyboard.dismiss();
                  setListOpen(false);
                  setSelectedId(h.id);
                  setPicked(h.id);
                }}
                accessibilityRole="button"
                accessibilityLabel={`${h.name}, ${h.city}`}
                style={s.resultRow}
                pressedStyle={{ backgroundColor: rd.lineSoft }}
              >
                <View style={s.resultPin}><RdPin size={18} color={rd.green} /></View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.resultName} numberOfLines={1}>{h.name}</Text>
                  <Text style={s.resultMeta} numberOfLines={1}>
                    {[h.typeLabel, h.city?.replace(/\s+city$/i, ""), here ? formatDistanceKm(distanceKm(here.latitude, here.longitude, h)) : null].filter(Boolean).join(" · ")}
                  </Text>
                </View>
              </Tappable>
            ))}
            {/* Always offered, and the only row when nothing matches: a place
                that is not a Safe Hub yet can be suggested to Baylo by email. */}
            <Tappable
              onPress={() => requestHub(q.trim())}
              accessibilityRole="button"
              accessibilityLabel={`Ask Baylo to add ${q.trim()} as a Safe Hub`}
              style={[s.resultRow, visible.length > 0 && s.resultAskTop]}
              pressedStyle={{ backgroundColor: rd.lineSoft }}
            >
              <View style={[s.resultPin, { backgroundColor: "#e7f3e9" }]}><Text style={s.plus}>+</Text></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.resultName} numberOfLines={1}>
                  {visible.length === 0 ? `No Safe Hub called "${q.trim()}"` : "Not the place you meant?"}
                </Text>
                <Text style={[s.resultMeta, { color: rd.green, fontFamily: rf.semi }]} numberOfLines={1}>Ask Baylo to add it as a Safe Hub</Text>
              </View>
            </Tappable>
          </ScrollView>
        </View>
      ) : null}
      {listOpen && needle ? null : <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[s.chipsWrap, { top: insets.top + 66 }]} contentContainerStyle={s.chips}>
        {FILTERS.map((f) => {
          const on = f.key === filter;
          return (
            <Tappable key={f.key} onPress={() => { setFilter(f.key); setSelectedId(null); }} accessibilityRole="button" accessibilityState={{ selected: on }} style={[s.chip, on && s.chipOn]}>
              <Text style={[s.chipText, on && s.chipTextOn]}>{f.label}</Text>
            </Tappable>
          );
        })}
      </ScrollView>}

      {selected ? (
        <HubCard hub={selected} here={here} bottom={insets.bottom} onOpen={() => router.push({ pathname: "/hub", params: { id: selected.id } })} onItem={(id) => router.push({ pathname: "/item", params: { id } })} />
      ) : hubsQuery.isSuccess ? (
        <View style={[s.sheet, { paddingBottom: Math.max(18, insets.bottom + 8) }]}>
          <View style={s.grab} />
          <Text style={s.hint}>{`${visible.length} Safe ${visible.length === 1 ? "Hub" : "Hubs"}. Tap a pin to see what meets there.`}</Text>
        </View>
      ) : null}
    </View>
  );
}

function HubCard({ hub, here, bottom, onOpen, onItem }: { hub: SafeZoneHub; here: Point | null; bottom: number; onOpen: () => void; onItem: (id: string) => void }) {
  const { items, hasNextPage, isPending, isError } = useHubItems(hub.id);
  const { width } = useWindowDimensions();
  const km = here ? formatDistanceKm(distanceKm(here.latitude, here.longitude, hub)) : null;
  const n = `${items.length}${hasNextPage ? "+" : ""}`;
  const count = isPending ? "Looking for listings…" : isError ? "Listings unavailable right now" : items.length === 0 ? "No listings meet here yet" : `${n} ${items.length === 1 && !hasNextPage ? "listing meets" : "listings meet"} here`;
  const tile = Math.floor((width - 32 - 10) / 2);

  // Market C (john, 2 Dec 2026): a half sheet on paper. The hub's kind as a
  // stamp, a Directions ticket, and the listings that meet here as ticket tiles.
  return (
    <View style={[s.sheet, { paddingBottom: Math.max(18, bottom + 8), maxHeight: "58%" }]}>
      <View style={s.grab} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingBottom: 4 }}>
        <View style={s.cardHead}>
          <View style={{ flex: 1, minWidth: 0 }}>
            {hub.typeLabel ? <Stamp label={hub.typeLabel.toUpperCase()} size={10.5} /> : null}
            <Text style={[s.name, !hub.isActive && { textDecorationLine: "line-through" }]} numberOfLines={2}>{hub.name}</Text>
            <Text style={s.meta} numberOfLines={2}>{[hub.landmark, km, hub.tradeCount ? `${hub.tradeCount} ${hub.tradeCount === 1 ? "trade" : "trades"}` : null].filter(Boolean).join(" · ")}</Text>
          </View>
          <Ticket
            label="Directions"
            height={40}
            cutFrom={SHEET}
            onPress={() => void openDirections({ latitude: hub.latitude, longitude: hub.longitude, name: hub.name })}
            style={{ paddingHorizontal: 18 }}
            textStyle={{ fontSize: 14 }}
          />
        </View>
        {!hub.isActive ? <Text style={[s.meta, { color: rd.red }]}>No longer a Safe Hub. Agree somewhere else to meet.</Text> : null}
        <Tappable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${count}. Open the hub`}>
          <Text style={s.count}>{count}</Text>
        </Tappable>
        {items.length > 0 ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            {items.slice(0, 4).map((it) => (
              <MarketTile key={it.id} item={it} width={tile} onPress={() => onItem(it.id)} reach={null} viewerId={null} cutFrom={SHEET} />
            ))}
          </View>
        ) : null}
        {items.length > 0 ? (
          <Tappable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`See all ${n} listings at ${hub.name}`} style={s.seeAll}>
            <Text style={s.seeAllText}>{`See all ${n} listings ›`}</Text>
          </Tappable>
        ) : null}
      </ScrollView>
    </View>
  );
}

/**
 * "Ask Baylo to add it": opens the phone's mail app to bayloplatform@gmail.com with the
 * place filled in. Safe Hubs are checked by hand (all 22 coordinates were
 * confirmed in person), so a request is a message to a person, not a form.
 */
function requestHub(place: string) {
  const subject = `Safe Hub request: ${place}`;
  const body =
    `Hi Baylo,\n\nPlease add this place as a Safe Hub:\n\nName: ${place}\nCity or barangay: \nWhy it's a good meetup spot (guards, CCTV, open late...): \n\nThanks!`;
  const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  void Linking.openURL(url).catch(() =>
    showDialog("No mail app found", `Email ${SUPPORT_EMAIL} with the place's name and city, and we'll look at it.`),
  );
}

const shadow = { shadowColor: rd.ink, shadowOpacity: 0.15, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3 };

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#e8ede4" },
  top: { position: "absolute", left: 12, right: 12, flexDirection: "row", gap: 8 },
  round: { width: 44, height: 44, borderRadius: 12, backgroundColor: rd.white, alignItems: "center", justifyContent: "center", ...shadow },
  search: { flex: 1, height: 44, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: SHEET, borderRadius: 12, borderWidth: 2, borderStyle: "dashed", borderColor: "#e0d3b8", paddingHorizontal: 12, ...shadow },
  searchInput: { flex: 1, fontFamily: rf.regular, fontSize: 15, color: rd.ink, paddingVertical: 0 },
  results: { position: "absolute", left: 12, right: 12, backgroundColor: rd.white, borderRadius: 16, paddingVertical: 4, overflow: "hidden", ...shadow },
  resultRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
  resultAskTop: { borderTopWidth: 1, borderTopColor: rd.lineSoft },
  resultPin: { width: 34, height: 34, borderRadius: 17, backgroundColor: rd.lineSoft, alignItems: "center", justifyContent: "center" },
  plus: { fontFamily: rf.bold, fontSize: 20, color: rd.green, marginTop: -2 },
  resultName: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  resultMeta: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted, marginTop: 1 },
  chipsWrap: { position: "absolute", left: 0, right: 0, flexGrow: 0 },
  chips: { gap: 8, paddingHorizontal: 12, paddingBottom: 6 },
  chip: { backgroundColor: rd.white, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 12, ...shadow },
  chipOn: { backgroundColor: rd.yellow },
  chipText: { fontFamily: rf.semi, fontSize: 13, color: rd.ink },
  chipTextOn: { fontFamily: rf.bold, color: rd.ink },
  sheet: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: SHEET, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 8, paddingHorizontal: 16, gap: 10, shadowColor: rd.ink, shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: -4 }, elevation: 12 },
  grab: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "#d5dbd0" },
  hint: { fontFamily: rf.regular, fontSize: 13.5, color: rd.muted, textAlign: "center", paddingBottom: 4 },
  cardHead: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  name: { fontFamily: rf.display, fontSize: 19, color: rd.ink, marginTop: 6 },
  meta: { fontFamily: rf.regular, fontSize: 13, color: rd.muted },
  directions: { backgroundColor: rd.lineSoft, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 12 },
  directionsText: { fontFamily: rf.bold, fontSize: 13, color: rd.ink },
  count: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  thumb: { width: 110, gap: 4 },
  thumbImg: { width: 110, height: 84, borderRadius: 10 },
  thumbBracket: { fontFamily: rf.bold, fontSize: 12, color: rd.green },
  thumbTitle: { fontFamily: rf.semi, fontSize: 13, color: rd.ink },
  seeAll: { height: 40, alignItems: "center", justifyContent: "center" },
  seeAllText: { fontFamily: rf.bold, fontSize: 14, color: rd.green },
});
