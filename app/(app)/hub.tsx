import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback } from "react";
import { ActivityIndicator, FlatList, Share, StyleSheet, Text, View } from "react-native";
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
import { MascotEmptyState } from "../../src/components/MascotEmptyState";
import { BrowseError } from "../../src/components/marketplace/BrowseStates";
import { Splash } from "../../src/components/Splash";
import { Tappable } from "../../src/components/Tappable";
import { RdScreenHead } from "../../src/components/trades/RdScreenHead";
import { bracketOf } from "../../src/lib/brackets";
import { goBack } from "../../src/lib/go-back";
import { distanceKm, formatDistanceKm, useLastKnownLocation } from "../../src/lib/hub-distance";
import { openHubOnMap } from "../../src/lib/open-hub-map";
import { sizedImage } from "../../src/media/image-url";
import { rd, rf } from "../../src/theme/redesign";

const DirectionsGlyph = () => <G size={17} w={2.2} color={rd.ink}><Path d="M3 11l18-8-8 18-2-8z" /></G>;
const ShareGlyph = () => <G size={17} w={2.2} color={rd.ink}><Path d="M14 4l7 7-7 7M21 11H10a7 7 0 0 0-7 7" /></G>;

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

      <View style={s.info}>
        <Text style={s.kind}>{hub.typeLabel}</Text>
        <Text style={[s.name, !hub.isActive && { textDecorationLine: "line-through" }]}>{displayName(hub)}</Text>
        <Text style={s.area}>{[areaLine(hub), here ? `${formatDistanceKm(distanceKm(here.latitude, here.longitude, hub))} away` : null].filter(Boolean).join(" · ")}</Text>
        {hub.landmark ? <Text style={s.landmark}>{`Where to meet: ${hub.landmark}`}</Text> : null}
        {!hub.isActive ? <Text style={s.inactive}>This is no longer a Safe Hub. These listings are still up, so agree somewhere else to meet.</Text> : null}
        <View style={s.actions}>
          <Tappable onPress={() => void openDirections({ latitude: hub.latitude, longitude: hub.longitude, name: hub.name })} accessibilityRole="link" style={s.action}>
            <DirectionsGlyph />
            <Text style={s.actionText}>Directions</Text>
          </Tappable>
          <Tappable onPress={() => share(hub)} accessibilityRole="button" style={s.action}>
            <ShareGlyph />
            <Text style={s.actionText}>Share</Text>
          </Tappable>
        </View>
      </View>

      <View style={s.sectionHead}>
        <Text style={s.section} accessibilityRole="header">Listings that meet here</Text>
        {items.length > 0 ? <Text style={s.count}>{`${items.length}${hasNextPage ? "+" : ""}`}</Text> : null}
      </View>
    </View>
  ) : null;

  return (
    <View style={s.screen}>
      {head}
      <FlatList
        data={items}
        keyExtractor={(it) => it.id}
        numColumns={2}
        columnWrapperStyle={s.column}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        ListHeaderComponent={header}
        renderItem={({ item }: { item: Item }) => (
          <HubTile
            item={item}
            reachable={item.owner.id !== viewerId && !tileOutOfReach(item, gridReach)}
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

function HubTile({ item, reachable, onPress }: { item: Item; reachable: boolean; onPress: () => void }) {
  const b = item.valueLeaves !== null ? bracketOf(item.valueLeaves) : null;
  return (
    <Tappable onPress={onPress} accessibilityRole="button" accessibilityLabel={item.title} style={s.tile}>
      <View>
        {item.images[0] ? <Image source={{ uri: sizedImage(item.images[0], "card") }} contentFit="cover" style={s.photo} /> : <View style={[s.photo, { backgroundColor: rd.control }]} />}
        {b ? <View style={s.badge}><Text style={s.badgeText}>{`B${b}`}</Text></View> : null}
      </View>
      <Text style={s.tileMeta} numberOfLines={1}>{[b ? `Bracket ${b}` : null, reachable ? "Within reach" : "Meets here"].filter(Boolean).join(" · ")}</Text>
      <Text style={s.tileTitle} numberOfLines={2}>{item.title}</Text>
      <Text style={s.tileOwner} numberOfLines={1}>{item.owner.org?.name ?? item.owner.name}</Text>
    </Tappable>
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
  screen: { flex: 1, backgroundColor: rd.white },
  map: { height: 180, borderBottomWidth: 1, borderBottomColor: rd.line, backgroundColor: "#e8ede4" },
  info: { paddingTop: 14, paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: rd.line },
  kind: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  name: { fontFamily: rf.bold, fontSize: 21, color: rd.ink, marginTop: 1 },
  area: { fontFamily: rf.regular, fontSize: 13.5, color: rd.ink2, marginTop: 2 },
  landmark: { fontFamily: rf.regular, fontSize: 13.5, lineHeight: 18.9, color: rd.ink2, marginTop: 6 },
  inactive: { fontFamily: rf.semi, fontSize: 13, lineHeight: 18, color: rd.red, marginTop: 8 },
  actions: { flexDirection: "row", gap: 8, marginTop: 12 },
  action: { flexDirection: "row", alignItems: "center", gap: 7, borderWidth: 1, borderColor: rd.chipLine, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 14 },
  actionText: { fontFamily: rf.semi, fontSize: 14, color: rd.ink },
  sectionHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingTop: 14, paddingHorizontal: 16, paddingBottom: 10 },
  section: { fontFamily: rf.bold, fontSize: 17, color: rd.ink },
  count: { fontFamily: rf.regular, fontSize: 13, color: rd.muted },
  column: { gap: 10, paddingHorizontal: 16, marginBottom: 14 },
  tile: { flex: 1, minWidth: 0, maxWidth: "48.6%", gap: 3 },
  photo: { width: "100%", height: 150, borderRadius: 10 },
  badge: { position: "absolute", left: 6, bottom: 6, backgroundColor: rd.scrimBadge, borderRadius: 4, paddingVertical: 2, paddingHorizontal: 6 },
  badgeText: { fontFamily: rf.bold, fontSize: 11, color: rd.white },
  tileMeta: { fontFamily: rf.bold, fontSize: 12, color: rd.green },
  tileTitle: { fontFamily: rf.semi, fontSize: 14, lineHeight: 17.5, color: rd.ink },
  tileOwner: { fontFamily: rf.regular, fontSize: 12, color: rd.muted },
});
