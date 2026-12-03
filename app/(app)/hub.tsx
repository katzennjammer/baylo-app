import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback } from "react";
import { ActivityIndicator, FlatList, Share, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Path } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError } from "../../src/api/client";
import { useHubItems } from "../../src/api/hubs";
import { tileOutOfReach, useReach } from "../../src/api/offer";
import type { Item, SafeZoneHub } from "../../src/api/types";
import { useSession } from "../../src/auth/session";
import { openDirections } from "../../src/components/map/directions";
import { HubMap } from "../../src/components/map/HubMap";
import { MapErrorBoundary } from "../../src/components/map/MapErrorBoundary";
import { G } from "../../src/components/market/glyphs";
import { MarketTile } from "../../src/components/market/MarketTile";
import { PAPER, PaperCard, PaperDots, Stamp, Ticket } from "../../src/components/paper-kit";
import { MascotEmptyState } from "../../src/components/MascotEmptyState";
import { BrowseError } from "../../src/components/marketplace/BrowseStates";
import { Splash } from "../../src/components/Splash";
import { Tappable } from "../../src/components/Tappable";
import { RdScreenHead } from "../../src/components/trades/RdScreenHead";
import { goBack } from "../../src/lib/go-back";
import { distanceKm, formatDistanceKm, useLastKnownLocation } from "../../src/lib/hub-distance";
import { openHubOnMap } from "../../src/lib/open-hub-map";
import { rd, rf } from "../../src/theme/redesign";

const DirectionsGlyph = <G size={17} w={2.2} color={rd.ink}><Path d="M3 11l18-8-8 18-2-8z" /></G>;
const ShareGlyph = <G size={17} w={2.2} color={rd.ink}><Path d="M14 4l7 7-7 7M21 11H10a7 7 0 0 0-7 7" /></G>;

/**
 * Board H3, a Safe Hub page: the hub on a small map (tap for the full map),
 * its kind, name and area with how far it is, Directions and Share, then the
 * listings that meet here.
 */
export default function HubScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const viewerId = useSession().session?.user.id ?? null;
  const { gridReach } = useReach();
  const { width } = useWindowDimensions();
  const tile = Math.floor((width - 32 - 10) / 2);
  const here = useLastKnownLocation();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { hub, items, isPending, isError, error, refetch, hasNextPage, isFetchingNextPage, fetchNextPage } = useHubItems(id);

  const onEndReached = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const apiError = error instanceof ApiError ? error : null;
  if (isError && apiError?.code === "UNAUTHENTICATED") return <Splash waitingOn="Signing you back in" />;

  const head = <RdScreenHead title="Safe hub" onBack={() => goBack(router)} />;

  if (!id) {
    return (
      <View style={s.screen}>
        {head}
        <BrowseError headline="Couldn't open this Safe Hub" message="No Safe Hub was named in that link." onRetry={() => goBack(router)} />
      </View>
    );
  }

  const share = (h: SafeZoneHub) => {
    void Share.share({ message: `${displayName(h)}, a Baylo Safe Hub. ${h.landmark ? `${h.landmark}. ` : ""}${h.address}` }).catch(() => {});
  };

  const header = hub ? (
    <View>
      <Tappable onPress={() => openHubOnMap(router, hub.id)} accessibilityRole="button" accessibilityLabel={`Open ${hub.name} on the map`} style={s.map}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <MapErrorBoundary hubs={[hub]} listHubs={false}>
            <HubMap hubs={[hub]} interactive={false} highlightHubId={hub.id} zoomOut={1} style={StyleSheet.absoluteFill} />
          </MapErrorBoundary>
        </View>
      </Tappable>

      {/* Style C (2 Dec 2026): the hub on a paper card with its kind stamped on. */}
      <PaperCard style={s.info}>
        <Stamp label={hub.typeLabel.toUpperCase()} color="#1d4fa0" />
        <Text style={[s.name, !hub.isActive && { textDecorationLine: "line-through" }]}>{displayName(hub)}</Text>
        <Text style={s.area}>{[areaLine(hub), here ? `${formatDistanceKm(distanceKm(here.latitude, here.longitude, hub))} away` : null].filter(Boolean).join(" · ")}</Text>
        {hub.landmark ? <Text style={s.landmark}>{`Where to meet: ${hub.landmark}`}</Text> : null}
        {!hub.isActive ? <Text style={s.inactive}>This is no longer a Safe Hub. These listings are still up, so agree somewhere else to meet.</Text> : null}
        <View style={s.actions}>
          <Ticket label="Directions" icon={DirectionsGlyph} height={46} cutFrom={rd.white} onPress={() => void openDirections({ latitude: hub.latitude, longitude: hub.longitude, name: hub.name })} style={{ flex: 1 }} textStyle={{ fontSize: 15 }} />
          <Ticket label="Share" icon={ShareGlyph} tone="white" height={46} cutFrom={rd.white} onPress={() => share(hub)} style={{ flex: 1 }} textStyle={{ fontSize: 15 }} />
        </View>
      </PaperCard>

      <View style={s.sectionHead}>
        <Text style={s.section} accessibilityRole="header">Listings that meet here</Text>
        {items.length > 0 ? <Text style={s.count}>{`${items.length}${hasNextPage ? "+" : ""}`}</Text> : null}
      </View>
    </View>
  ) : null;

  return (
    <View style={s.screen}>
      <PaperDots />
      {head}
      <FlatList
        data={items}
        keyExtractor={(it) => it.id}
        numColumns={2}
        columnWrapperStyle={s.column}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        ListHeaderComponent={header}
        renderItem={({ item }: { item: Item }) => (
          <MarketTile
            item={item}
            width={tile}
            reach={gridReach}
            viewerId={viewerId}
            reason={item.owner.id !== viewerId && !tileOutOfReach(item, gridReach) ? "Within reach" : "Meets here"}
            onPress={() => router.push({ pathname: "/item", params: { id: item.id } })}
          />
        )}
        ListEmptyComponent={
          isPending ? (
            <ActivityIndicator color={rd.green} style={{ marginTop: 40 }} />
          ) : isError ? (
            <BrowseError
              headline={apiError?.code === "NOT_FOUND" ? "Safe Hub unavailable" : "Couldn't load this Safe Hub"}
              message={apiError?.code === "NOT_FOUND" ? "That Safe Hub no longer exists." : (apiError?.message ?? "Check your mobile data or Wi-Fi and try again.")}
              onRetry={refetch}
            />
          ) : (
            <MascotEmptyState pose="search" title="Nothing meets here yet" message="Listings show up here when their owners pick this Safe Hub." />
          )
        }
        ListFooterComponent={isFetchingNextPage ? <ActivityIndicator color={rd.green} style={{ marginVertical: 18 }} /> : null}
        onEndReached={onEndReached}
        onEndReachedThreshold={0.6}
      />
    </View>
  );
}

/** "Barangay Basak Hall (Lapu-Lapu)" without the city in brackets, when the area line names it. */
function displayName(hub: SafeZoneHub): string {
  const m = hub.name.match(/^(.*\S)\s*\(([^()]+)\)\s*$/);
  if (!m) return hub.name;
  return shortCity(m[2]) === shortCity(hub.city) ? m[1] : hub.name;
}

/** "Basak, Lapu-Lapu City": the address part before the city, then the city. */
function areaLine(hub: SafeZoneHub): string {
  const parts = hub.address.split(",").map((p) => p.trim()).filter(Boolean);
  const at = parts.findIndex((p) => shortCity(p) === shortCity(hub.city));
  return at > 0 ? `${parts[at - 1]}, ${hub.city}` : hub.city;
}

function shortCity(raw: string): string {
  return raw.trim().replace(/\s+city$/i, "").trim().toLowerCase();
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PAPER },
  map: { height: 170, backgroundColor: "#e8ede4" },
  info: { marginTop: -26, marginHorizontal: 16, gap: 2 },
  name: { fontFamily: rf.display, fontSize: 22, color: rd.ink, marginTop: 8 },
  area: { fontFamily: rf.regular, fontSize: 13.5, color: rd.ink2, marginTop: 2 },
  landmark: { fontFamily: rf.regular, fontSize: 13.5, lineHeight: 18.9, color: rd.ink2, marginTop: 6 },
  inactive: { fontFamily: rf.semi, fontSize: 13, lineHeight: 18, color: rd.red, marginTop: 8 },
  actions: { flexDirection: "row", gap: 10, marginTop: 14 },
  sectionHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingTop: 18, paddingHorizontal: 16, paddingBottom: 10 },
  section: { fontFamily: rf.display, fontSize: 19, color: rd.ink },
  count: { fontFamily: rf.bold, fontSize: 13, color: rd.ink2 },
  column: { gap: 10, paddingHorizontal: 16, marginBottom: 14 },
});
