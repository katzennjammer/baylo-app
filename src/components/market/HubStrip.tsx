import { StyleSheet, Text, View } from "react-native";

import { useHubs } from "../../api/hubs";
import { rd, rf } from "../../theme/redesign";
import { HubMap } from "../map/HubMap";
import { MapErrorBoundary } from "../map/MapErrorBoundary";
import { RdMap } from "./glyphs";
import { Tappable } from "../Tappable";

/**
 * Market C (john, 2 Dec 2026): a small, still map of the Safe Hubs above the
 * chips, framed like a taped photo. One tap anywhere opens the full map, the
 * same place the map button goes.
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
    <Tappable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${label}. Open the map`} style={s.frame}>
      <View style={s.map} pointerEvents="none">
        <MapErrorBoundary hubs={active} onOpenHub={onOpen}>
          <HubMap hubs={mapHubs} interactive={false} attributionAt="top" style={StyleSheet.absoluteFill} />
        </MapErrorBoundary>
      </View>
      <View style={s.tag} pointerEvents="none">
        <RdMap size={14} color={rd.ink} />
        <Text style={s.tagText} numberOfLines={1}>{label}</Text>
        <Text style={s.open}>Open map ›</Text>
      </View>
    </Tappable>
  );
}

const s = StyleSheet.create({
  frame: {
    height: 150,
    marginHorizontal: 14,
    borderRadius: 14,
    borderWidth: 4,
    borderColor: rd.white,
    backgroundColor: "#eaefe3",
    overflow: "hidden",
    shadowColor: "#503c14",
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  map: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
  tag: {
    position: "absolute",
    left: 8,
    right: 8,
    bottom: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#fffdf6",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  tagText: { flex: 1, fontFamily: rf.bold, fontSize: 12.5, color: rd.ink },
  open: { fontFamily: rf.bold, fontSize: 12.5, color: rd.green },
});
