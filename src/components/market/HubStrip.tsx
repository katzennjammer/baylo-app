import { StyleSheet, Text, View } from "react-native";

import { useHubs } from "../../api/hubs";
import { rd, rf } from "../../theme/redesign";
import { HubMap } from "../map/HubMap";
import { MapErrorBoundary } from "../map/MapErrorBoundary";
import { Ticket } from "../paper-kit";
import { RdMap } from "./glyphs";
import { Tappable } from "../Tappable";

/**
 * Market C (john, 2 Dec 2026): a small, still map of the Safe Hubs above the
 * chips, framed like a taped photo. One tap anywhere opens the full map, the
 * same place the map button goes.
 *
 * Round 2 (3 Dec 2026): the map keeps its size, but hubs that sit on top of
 * each other merge into numbered green bubbles, and the label bar moved under
 * the map with an Open map ticket so it no longer covers the pins.
 */
export function HubStrip({ onOpen }: { onOpen: () => void }) {
  const hubs = useHubs();
  const active = (hubs.data?.hubs ?? []).filter((h) => h.isActive);
  if (!hubs.isSuccess || active.length === 0) return null;
  const mapHubs = active.map((h) => ({
    id: h.id,
    name: h.name,
    type: h.type,
    latitude: h.latitude,
    longitude: h.longitude,
    isActive: h.isActive,
    listings: h.listingCount,
  }));
  const label = `${active.length} Safe ${active.length === 1 ? "Hub" : "Hubs"}`;

  return (
    <Tappable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${label}. Open the map`} style={s.card}>
      <View style={s.frame} pointerEvents="none">
        <MapErrorBoundary hubs={active} onOpenHub={onOpen}>
          <HubMap hubs={mapHubs} interactive={false} cluster attributionAt="top" style={StyleSheet.absoluteFill} />
        </MapErrorBoundary>
      </View>
      <View style={s.bar}>
        <RdMap size={15} color={rd.ink} />
        <Text style={s.barText} numberOfLines={1}>{label}</Text>
        <Ticket label="Open map" onPress={onOpen} height={34} cutFrom={rd.white} style={s.ticket} textStyle={s.ticketText} />
      </View>
    </Tappable>
  );
}

const s = StyleSheet.create({
  card: {
    marginHorizontal: 14,
    borderRadius: 14,
    padding: 5,
    backgroundColor: rd.white,
    shadowColor: "#503c14",
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  frame: {
    height: 150,
    borderRadius: 10,
    backgroundColor: "#eaefe3",
    overflow: "hidden",
  },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 6,
    paddingTop: 7,
    paddingBottom: 2,
  },
  barText: { flex: 1, fontFamily: rf.bold, fontSize: 13.5, color: rd.ink },
  ticket: { paddingHorizontal: 22 },
  ticketText: { fontSize: 13 },
});
