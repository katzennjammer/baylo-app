import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import { ApiError } from "../../src/api/client";
import { CATEGORIES } from "../../src/api/post";
import { Splash } from "../../src/components/Splash";
import {
  activeFilterCount,
  isFiltered,
  useBrowse,
  usePerishablesInScope,
  type BrowseFilters,
} from "../../src/api/browse";
import {
  type BrowseSort,
  type BrowseView,
} from "../../src/components/marketplace/BrowseControls";
import { Tappable } from "../../src/components/Tappable";
import { FilterSheet } from "../../src/components/marketplace/FilterSheet";
import { RemovableChip } from "../../src/components/RemovableChip";
import { SEARCH_HELPER_CLEARANCE, SearchHelper } from "../../src/components/search-helper/SearchHelper";
import { useDockScroll, useDockSpace } from "../../src/lib/dock";
import { MARKETPLACE_FILTERS_PARAM, parseMarketplaceFilters } from "../../src/lib/marketplace-link";
import {
  BrowseEmpty,
  BrowseError,
  BrowseNoMatches,
  BrowseSkeleton,
} from "../../src/components/marketplace/BrowseStates";
import { useReach, tileOutOfReach } from "../../src/api/offer";
import { useSession } from "../../src/auth/session";
import { HowTradingWorks } from "../../src/components/market/HowTradingWorks";
import { MarketChips, MarketSearchRow, type MarketChip } from "../../src/components/market/MarketControls";
import { MarketTile } from "../../src/components/market/MarketTile";
import { HubStrip } from "../../src/components/market/HubStrip";
import { Highlight, PAPER, PaperDots } from "../../src/components/paper-kit";
import { FoodNote, FoodRow } from "../../src/components/market/food";
import { RdCheckBadge, RdClock } from "../../src/components/market/glyphs";
import { ensureLocation } from "../../src/lib/location-ask";
import { sizedImage } from "../../src/media/image-url";
import { useRecommended } from "../../src/api/recommended";
import { MASCOT } from "../../src/media/mascots";
import { rd, rf } from "../../src/theme/redesign";
import { Image } from "expo-image";
import { hasSeenReachExplainer, markReachExplainerSeen } from "../../src/lib/reach-flag";
import { usePullToRefresh } from "../../src/lib/pull-to-refresh";
import { useRefetchOnFocus } from "../../src/lib/refetch-on-focus";
import { border, color, radius, space } from "../../src/theme/tokens";
import type { Item } from "../../src/api/types";
import { useNearbyShops } from "../../src/api/spotlight";
import { useHere } from "../../src/lib/listing-distance";
import { formatDistanceKm } from "../../src/lib/hub-distance";
import { KNOWN_BUSINESS_CATEGORIES, businessCategoryLabel } from "../../src/lib/business-category";


/** The category whose chip opens board 2e's food list. */
const FOOD_CATEGORY = "FOOD";

/** Board 2's grid: 14 at the sides, 10 between the columns. */
const GRID_X = 14;
const GRID_GAP = 10;


/**
 * The Marketplace tab — category browsing and search.
 *
 * A DIFFERENT MODE FROM THE FEED, and the two-column grid is the visible half
 * of that. Home answers "what did people post"; this answers "what is out
 * there", which is a comparison task — equal boxes, scannable, no social row
 * and no owner. See the note on GridTile for what is deliberately absent.
 *
 * ── WHAT /api/v1/browse ACTUALLY TAKES ──────────────────────────────────────
 *
 *   q          1–100 chars, matched against title OR DESCRIPTION
 *   category   one value or up to five, comma-separated
 *   condition  one value
 *   minLeaves / maxLeaves
 *   cursor, limit, lat, lng, radiusKm, sort
 *
 * The route parses with `z.strictObject`, so an unknown parameter is a 400
 * rather than something ignored. An earlier version of this file claimed the
 * route already took `condition` — it did not, and that comment is why the
 * filter was designed against an endpoint that would have rejected it.
 * `condition`, `minLeaves` and `maxLeaves` were added to the route for this
 * screen; the response shape was left alone.
 *
 * ── THE MAP VIEW IS A DIFFERENT QUESTION, NOT A DIFFERENT LAYOUT ────────────
 *
 * The toggle swaps the grid for a map of Safe-Zone HUBS — and hubs are not
 * items. GET /api/v1/hubs takes `city` and `type` and nothing this screen's
 * filters produce, so none of the search box, the category rail or the filter
 * sheet narrows what is pinned.
 *
 * The controls are therefore REMOVED in map mode rather than disabled. A search
 * box above a map that ignores it is a bug report waiting to be filed; an
 * absent one is a mode. See the note on `ViewToggle`.
 *
 * `sort=nearest` and `radiusKm` exist on the browse route and are still unused
 * for LISTINGS. Hub distance is computed on-device once the map has a position,
 * so listing search never receives coordinates.
 *
 * ── SEARCH OPENS ITS OWN PAGE ───────────────────────────────────────────────
 *
 * Round 2 (john, 30 Nov 2026): the box is not typed into here. Tapping it
 * opens the search page (app/search.tsx) on Listings: recent searches and
 * categories, suggestions while typing, then the results there. The box shows
 * the query a link arrived with (`q`), and its × clears it.
 */
/**
 * Hidden tabs a search result leads into. Focus moving to one of these keeps
 * the search; see "The search does not outlive the visit" below. `messages`
 * because an item's "Message" goes there and back comes through the item.
 */
const SEARCH_DRILL_DOWNS = new Set(["item", "user", "hub", "connections", "messages"]);

export default function MarketplaceScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const [listScrolling, setListScrolling] = useState(false);
  const isListScrolling = useRef(false);
  const scrollStopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearScrollStopTimer = useCallback(() => {
    if (scrollStopTimer.current !== null) {
      clearTimeout(scrollStopTimer.current);
      scrollStopTimer.current = null;
    }
  }, []);

  const setScrolling = useCallback(
    (scrolling: boolean) => {
      clearScrollStopTimer();
      if (isListScrolling.current === scrolling) return;
      isListScrolling.current = scrolling;
      setListScrolling(scrolling);
    },
    [clearScrollStopTimer],
  );

  const finishDragAfterPause = useCallback(() => {
    clearScrollStopTimer();
    scrollStopTimer.current = setTimeout(() => {
      scrollStopTimer.current = null;
      setScrolling(false);
    }, 160);
  }, [clearScrollStopTimer, setScrolling]);

  useEffect(
    () => () => {
      clearScrollStopTimer();
    },
    [clearScrollStopTimer],
  );

  const [filters, setFilters] = useState<BrowseFilters>({});
  const [sheetOpen, setSheetOpen] = useState(false);
  // The floating dock (30 Nov 2026): room under the lists, and the scroll that hides it.
  const dockSpace = useDockSpace();
  const onDockScroll = useDockScroll();

  /** Grid or map. See the note in the header on why this is a mode, not a skin. */
  const [view, setView] = useState<BrowseView>("grid");


  // ── Arriving from Home ────────────────────────────────────────────────────
  //
  // Home's "Barter now" sends `category`; its "See all" sends none. Both send
  // `applyAt`, a nonce, and the effect is keyed on THAT rather than on the
  // category. This screen is a tab and stays mounted, so the params are not an
  // initial state: they are an instruction that can arrive any number of
  // times, including twice with the same category after the user cleared the
  // chip in between. A tab-bar tap leaves the params where they were, so it
  // re-applies nothing.
  //
  // It REPLACES the filters rather than adding to them: "Explore Food" landing
  // on Food-and-whatever-you-searched-last-week is not what was tapped. After
  // that it is an ordinary chip — the rail's toggle deselects it like any
  // other, which is how the user gets back to everything.
  //
  // Home's search box sends `q` the same way, so what was typed there is what
  // gets searched here -- including the shop-name matches above the grid.
  //
  // The search helper sends `filters`: a WHOLE filter set as one JSON param
  // (several categories, bracket range, condition, shops, perishable). It wins
  // over category/q when present, and is parsed like any input from outside --
  // see src/lib/marketplace-link.ts. Same nonce, same replace-not-merge rule.
  const {
    category: arrivingCategory,
    q: arrivingQuery,
    [MARKETPLACE_FILTERS_PARAM]: arrivingFilters,
    openFilters: arrivingOpenFilters,
    hub: arrivingHub,
    map: arrivingMap,
    applyAt,
  } = useLocalSearchParams<{
    /** "1": open on the hubs map (the Menu's Safe Hubs tile). */
    map?: string;
    /** A hub to show on the map, selected. See openHubOnMap(). */
    hub?: string;
    openFilters?: string;
    category?: string;
    q?: string;
    filters?: string;
    applyAt?: string;
  }>();
  useEffect(() => {
    if (!applyAt) return;
    // The hubs map is its own screen now (board 13). Old links still land.
    if (arrivingMap === "1" || arrivingHub) {
      router.push({ pathname: "/hub-map", params: arrivingHub ? { hub: arrivingHub } : {} });
      return;
    }
    // Home's filter button: open the filter sheet over the grid, and keep
    // the filters already set. This screen stays mounted, so without the
    // explicit grid it reopened on whatever view was left -- the map.
    if (arrivingOpenFilters === "1") {
      setView("grid");
      setSheetOpen(true);
      return;
    }
    const whole = parseMarketplaceFilters(arrivingFilters);
    if (whole) {
      setFilters(whole);
      setView("grid");
      return;
    }
    const known = (CATEGORIES as readonly string[]).includes(arrivingCategory ?? "");
    const q = arrivingQuery?.trim().replace(/^@+/, "").slice(0, 100) || undefined;
    setFilters({ ...(known ? { categories: [arrivingCategory!] } : {}), ...(q ? { q } : {}) });
    setView("grid");
    // The arriving params are read with the nonce they came with, never on their own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applyAt]);

  /**
   * The grid's reach bracket: one above the viewer's best item, capped by
   * their tier. Null until the shelf has loaded.
   */
  const { gridReach: reach } = useReach();
  /**
   * Whose grid this is. The browse route includes the viewer's own listings,
   * and those tiles show the exact value where everyone else's show a bracket
   * — the same owner test `FeedCard` makes. The session is guaranteed by the
   * (app) layout gate, so this is never null here.
   */
  const viewerId = useSession().session?.user.id ?? null;

  const {
    items,
    facets,
    businessFacets,
    isPending,
    isError,
    error,
    refetch,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useBrowse(filters);

  // Another device's post shows up here when this tab is returned to. Ours is
  // already here — the post mutation invalidated this query before it closed.
  useRefetchOnFocus(refetch);
  const { refreshing, onRefresh } = usePullToRefresh(refetch);

  /**
   * Tile width, from the real viewport rather than a percentage.
   *
   * `width: "48%"` looks equivalent and is not: with a `gap` between the
   * columns the two 48% tiles plus the gap can exceed the row, and RN wraps the
   * second one to a line of its own on narrow devices. Computing the pixel
   * width means the arithmetic is stated once and cannot disagree with the gap.
   */
  const tileWidth = useMemo(
    () => Math.floor((width - GRID_X * 2 - GRID_GAP) / 2),
    [width],
  );


  // One category at a time on the chips (5 Nov 2026): tapping another one
  // switches to it, tapping the selected one again shows everything. The
  // filter panel and Help me find can still set several on purpose; the
  // first chip tap after that narrows to just the one tapped.
  const toggleCategory = useCallback((category: string) => {
    setFilters((f) => {
      const current = f.categories ?? [];
      if (current.length === 1 && current[0] === category) return { ...f, categories: undefined };
      return { ...f, categories: [category] };
    });
  }, []);

  /**
   * "Shops only" (the old Organizations pill; same `orgsOnly` filter).
   *
   * Cleared to `undefined` rather than set to `false`, so the filter object
   * and its query key are identical to what they were before the pill was ever
   * tapped. Leaving a `false` behind would give the same query two cache keys
   * and refetch the whole first page every time the pill was turned off.
   */
  //
  // Turning it off also clears the shop-type chips under it: they only exist
  // while it is on, and the server refuses a shop type without it.
  const toggleOrgsOnly = useCallback(() => {
    setFilters((f) =>
      f.orgsOnly
        ? { ...f, orgsOnly: undefined, businessCategories: undefined }
        : { ...f, orgsOnly: true },
    );
  }, []);

  /**
   * A shop-type chip under "Shops only". One at a time (john, 1 Dec 2026),
   * like the category chips: another one switches to it, the picked one again
   * shows every shop.
   */
  const toggleBusinessCategory = useCallback((businessCategory: string) => {
    setFilters((f) => {
      const current = f.businessCategories ?? [];
      if (current.length === 1 && current[0] === businessCategory) return { ...f, businessCategories: undefined };
      return { ...f, businessCategories: [businessCategory] };
    });
  }, []);

  /** The shop-type chips under "Shops only": every category with shops, plus any picked one. */
  const shopCategoryChips = useMemo<MarketChip[]>(() => {
    const picked = filters.businessCategories ?? [];
    const seen = new Set<string>();
    const out: MarketChip[] = [];
    // The server's counts when it sends them; every known shop type otherwise
    // (an older server, or the first page still loading), so the row is never
    // missing under "Shops only".
    for (const f of businessFacets.length > 0 ? businessFacets : KNOWN_BUSINESS_CATEGORIES.map((c) => ({ businessCategory: c, label: "", count: null as number | null }))) {
      if (!f.businessCategory) continue;
      seen.add(f.businessCategory);
      out.push({
        key: `cat-${f.businessCategory}`,
        label: f.count != null ? `${f.label || businessCategoryLabel(f.businessCategory)} · ${f.count}` : f.label || businessCategoryLabel(f.businessCategory),
        selected: picked.includes(f.businessCategory),
        onPress: () => toggleBusinessCategory(f.businessCategory),
      });
    }
    for (const c of picked) {
      if (seen.has(c)) continue;
      out.push({ key: `cat-${c}`, label: businessCategoryLabel(c), selected: true, onPress: () => toggleBusinessCategory(c) });
    }
    return out;
  }, [businessFacets, filters.businessCategories, toggleBusinessCategory]);

  // ── The search does not outlive the visit ─────────────────────────────────
  //
  // This screen is a tab and stays mounted, so its useState outlives leaving
  // it: search "Baylo", go Home, come back through "See all" (a plain push
  // with no `applyAt`), and the box still said Baylo. Nothing persisted it on
  // purpose; it just never died (25 Sep 2026).
  //
  // Focus/blur cannot tell the two journeys apart: the listing and profile a
  // result opens are hidden TABS too (see app/(app)/_layout.tsx), so opening
  // an item blurs this screen exactly as going Home does. What differs is
  // WHERE focus went. The tab navigator's state is watched while this screen
  // is in the background: focus moving to a drill-down keeps the search, so
  // back from an item still shows the results it came from; focus moving
  // anywhere else clears it, so the next visit starts on an empty box. Only
  // the search -- the chips are a separate, visible decision.
  //
  // Screens on the ROOT stack above the tabs (offer, notifications, settings)
  // do not change this navigator's state, so they keep the search as well.
  const navigation = useNavigation();
  useEffect(
    () =>
      navigation.addListener("state", (e) => {
        const state = (e.data as { state?: { index: number; routes: { name: string }[] } }).state;
        const focused = state?.routes[state.index]?.name;
        if (!focused || focused === "marketplace" || SEARCH_DRILL_DOWNS.has(focused)) return;
        setFilters((f) => (f.q === undefined ? f : { ...f, q: undefined }));
      }),
    [navigation],
  );

  const clearEverything = useCallback(() => {
    setFilters({});
  }, []);

  const openItem = useCallback(
    (item: Item) => router.push({ pathname: "/item", params: { id: item.id } }),
    [router],
  );

  const onEndReached = useCallback(() => {
    // The isFetchingNextPage guard is not optional: FlatList re-fires
    // onEndReached on every layout pass near the bottom, and without it a slow
    // page is requested repeatedly with the SAME cursor — which is how a keyset
    // list renders one page twice.
    if (hasNextPage && !isFetchingNextPage) fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  /*
   * The one-time `How trading works` sheet.
   *
   * Two conditions: the grid must actually contain an out-of-reach tile, and
   * this account must not have dismissed it before.
   *
   * The flag file is read on mount and again each time the tab regains focus —
   * not on every render, which would put a synchronous file read in the render
   * path of a scrolling grid. The focus re-read exists for one reason: the
   * dev-only reset in Settings clears the flag while this tab stays mounted
   * behind it, and the demo has to show the sheet on the way back.
   *
   * "Never shown again, including after the threshold moves" is what
   * `dismissed` protects: once it is true nothing re-opens the sheet, even if
   * the shelf changes and a different set of tiles goes grey.
   */
  const [dismissed, setDismissed] = useState(() => hasSeenReachExplainer());
  useFocusEffect(
    useCallback(() => {
      setDismissed(hasSeenReachExplainer());
    }, []),
  );
  // The tile's own predicate, so the prompt and the grey cannot disagree.
  const anyOutOfReach =
    reach !== null && items.some((i) => i.owner.id !== viewerId && tileOutOfReach(i, reach));
  const showPrompt = !dismissed && anyOutOfReach && view === "grid";

  const filtering = isFiltered(filters);
  const filterCount = activeFilterCount(filters);

  /**
   * The sort control's state, read off the filters rather than held beside
   * them, so the two cannot disagree. "Ending soon" is the API's `expiring`,
   * which the server allows only with perishable=true: choosing it turns the
   * perishables filter on (its removable chip shows that), and removing that
   * chip drops the sort with it. "Newest" clears only the sort.
   */
  const sort: BrowseSort = filters.sort === "expiring" && filters.perishable === true ? "endingSoon" : "newest";
  const setSort = useCallback((next: BrowseSort) => {
    setFilters((f) =>
      next === "endingSoon" ? { ...f, perishable: true, sort: "expiring" } : { ...f, sort: undefined },
    );
  }, []);

  /**
   * Whether the sort control is offered at all: only when the rail's scope
   * (categories, Shops only) has a perishable listed right now -- one
   * `limit=1` probe per scope, see usePerishablesInScope. While a new scope's
   * answer loads, the previous one stands, so the control does not flicker.
   */
  const perishableProbe = usePerishablesInScope(filters, view === "grid");
  const sortAvailable = perishableProbe.data === true;

  // "Ending soon" on a scope with nothing perishable is an empty grid with no
  // way to see why. Back to Newest -- and the perishables filter goes with it,
  // because Ending soon is what turned that filter on (see setSort), and
  // leaving it would keep the grid empty. Only on a SETTLED answer for this
  // scope, never on the previous scope's placeholder.
  const probeEmpty =
    perishableProbe.data === false && !perishableProbe.isPlaceholderData && !perishableProbe.isFetching;
  useEffect(() => {
    if (probeEmpty && sort === "endingSoon") {
      setFilters((f) => ({ ...f, sort: undefined, perishable: null }));
    }
  }, [probeEmpty, sort]);

  /**
   * "20+ items": /browse returns pages and a cursor, never a total, so the
   * count is what has loaded plus a "+" while more pages exist. Not
   * monospace: it is a phrase, not a column of figures.
   */
  const countLabel = `${items.length}${hasNextPage ? "+" : ""} ${items.length === 1 && !hasNextPage ? "item" : "items"}`;

  // ── Board 2: the redesigned header ──────────────────────────────────────

  /** Food mode (board 2e): the Food chip, or perishables only, as a list. */
  const foodMode =
    filters.perishable === true ||
    (filters.categories?.length === 1 && filters.categories[0] === FOOD_CATEGORY);
  const forYou = !filtering;

  /**
   * "Picked for you": on the unfiltered grid the server's recommendations go
   * first, each with its own reason ("From a trader you know", "Popular right
   * now", "New on Baylo"), then everything else in the browse order. Nothing
   * is listed twice.
   */
  const recommended = useRecommended();
  const gridItems = useMemo(() => {
    if (!forYou) return items;
    const picked = recommended.data?.items ?? [];
    if (picked.length === 0) return items;
    const seen = new Set(picked.map((i) => i.id));
    return [...picked, ...items.filter((i) => !seen.has(i.id))];
  }, [forYou, items, recommended.data]);
  const reasons = useMemo(() => {
    const m = new Map<string, string>();
    for (const i of recommended.data?.items ?? []) m.set(i.id, i.recommendation.reasonLabel);
    return m;
  }, [recommended.data]);

  // Board 2h: EVERY verified shop, from the server (1 Dec 2026), nearest
  // first when the phone's position is known (the "Near me" point, else the
  // last known fix; never a prompt), and only the picked shop type. An older
  // server without the list falls back to the shops in the loaded listings.
  const lastHere = useHere();
  const shopPoint = filters.near ? { latitude: filters.near.lat, longitude: filters.near.lng } : lastHere;
  const pickedShopType = filters.businessCategories?.length === 1 ? filters.businessCategories[0] : undefined;
  const nearbyShops = useNearbyShops(shopPoint, pickedShopType, !!filters.orgsOnly);
  const shopsHere = useMemo(() => {
    const near = nearbyShops.data ?? [];
    if (near.length > 0) {
      return near.map((o, i) => ({ org: { id: o.id, name: o.name, logoUrl: o.logoUrl }, ownerId: o.orgUserId, i, km: o.distanceKm }));
    }
    const seen = new Map<string, { org: { id: string; name: string; logoUrl: string | null }; ownerId: string; i: number; km: number | null }>();
    for (const it of items) {
      const o = it.owner.org;
      if (o && o.verified && !seen.has(o.id)) seen.set(o.id, { org: o, ownerId: it.owner.id, i: seen.size, km: null });
    }
    return [...seen.values()];
  }, [items, nearbyShops.data]);

  const selectedCategories = filters.categories ?? [];
  const chips: MarketChip[] = [
    { key: "for-you", label: "For you", selected: forYou, onPress: clearEverything },
    // "Near me" (30 Nov 2026): listings whose pickup point or Safe Hub is
    // within 5 km. Asks for location only when tapped.
    {
      key: "near",
      label: filters.near ? `Near me · ${filters.near.km} km` : "Near me",
      selected: !!filters.near,
      removable: true,
      onPress: () => {
        if (filters.near) {
          setFilters((f) => ({ ...f, near: null }));
          return;
        }
        void ensureLocation("To show listings within 5 km of you.").then((here) => {
          if (here) setFilters((f) => ({ ...f, near: { lat: here.latitude, lng: here.longitude, km: 5 } }));
        });
      },
    },
    // A chosen category sits right after "For you", as on board 2e.
    ...facets
      .filter((f) => selectedCategories.includes(f.category))
      .map((f) => ({
        key: f.category,
        label: `${f.label} ${f.count}`,
        selected: true,
        onPress: () => toggleCategory(f.category),
      })),
    { key: "shops", label: "Shops only", selected: filters.orgsOnly ?? false, onPress: toggleOrgsOnly, removable: true },
    ...facets
      .filter((f) => !selectedCategories.includes(f.category))
      .map((f) => ({
        key: f.category,
        label: `${f.label} ${f.count}`,
        selected: false,
        onPress: () => toggleCategory(f.category),
      })),
  ];

  const header = (
    <View style={s.head}>
      {/* No "Market" title or place line (30 Nov 2026): the dock already
          says where you are, and distance is a choice in the filter sheet. */}
      <View style={s.pad}>
        {/* Round 2 (john, 30 Nov 2026): the box opens the search page, the
            same one as the top bar's magnifier, on Listings. No dropdown. */}
        <MarketSearchRow
          value={filters.q ?? ""}
          onOpen={() =>
            router.push({ pathname: "/search", params: { scope: "listings", ...(filters.q ? { q: filters.q } : {}) } })
          }
          onClear={() => {
            setFilters((f) => (f.q === undefined ? f : { ...f, q: undefined }));
          }}
          filterActive={filterCount > 0}
          onFilter={() => setSheetOpen(true)}
          view={view}
          onView={(next) => (next === "map" ? router.push("/hub-map") : setView(next))}
        />
      </View>

      {/* Market C (john, 2 Dec 2026): the Safe Hubs as a small map strip. */}
      {filters.orgsOnly || foodMode ? null : <HubStrip onOpen={() => router.push("/hub-map")} />}

      <MarketChips chips={chips} />
      {/* Shop categories, right under "Shops only" (30 Nov 2026). */}
      {filters.orgsOnly && shopCategoryChips.length > 0 ? (
        <View style={s.subRail}>
          <MarketChips chips={shopCategoryChips} />
        </View>
      ) : null}
      {/* Board 2h: the shops behind the listings, as a row of logos. */}
      {filters.orgsOnly && shopsHere.length > 0 ? (
        <View style={{ gap: 10, paddingTop: 14 }}>
          <Text style={[s.pad, s.shopsH2]}>{shopPoint ? "Verified shops near you" : "Verified shops"}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
            {shopsHere.map((o) => (
              <Tappable
                key={o.org.id}
                onPress={() => router.push({ pathname: "/user", params: { id: o.ownerId } })}
                accessibilityRole="button"
                accessibilityLabel={o.km != null ? `Open ${o.org.name}, ${formatDistanceKm(o.km)} away` : `Open ${o.org.name}`}
                style={s.shop}
              >
                <View style={[s.shopLogo, { backgroundColor: SHOP_TINTS[o.i % SHOP_TINTS.length] }]}>
                  {o.org.logoUrl ? (
                    <Image source={{ uri: sizedImage(o.org.logoUrl, "thumb") }} contentFit="cover" style={[StyleSheet.absoluteFill, { borderRadius: 29 }]} />
                  ) : (
                    <Text style={s.shopInitials}>{o.org.name.split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("")}</Text>
                  )}
                  <View style={s.shopCheck}>
                    <RdCheckBadge size={14} />
                  </View>
                </View>
                <Text style={s.shopName} numberOfLines={2}>{o.org.name}</Text>
                {o.km != null ? <Text style={s.shopKm}>{formatDistanceKm(o.km)}</Text> : null}
              </Tappable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {filters.perishable === false ? (
        <View style={s.activeRow}>
          <RemovableChip
            label="No perishables"
            onRemove={() => setFilters((f) => ({ ...f, perishable: null, sort: undefined }))}
          />
        </View>
      ) : null}

      {foodMode ? (
        <>
          <View style={[s.sectionRow, s.pad]}>
            <Text style={s.h2Food}>Fresh food nearby</Text>
          </View>
          {/* Round 2 design F1 (john, 30 Nov 2026): a two-part switch,
              Closing soon or Newest, in the chips' shape. */}
          {sortAvailable ? <FoodSortSwitch sort={sort} onChange={setSort} /> : null}
          <FoodNote />
        </>
      ) : gridItems.length > 0 ? (
        <View style={[s.sectionRow, s.pad]}>
          {forYou ? (
            <View style={{ flexDirection: "row", alignItems: "flex-end" }} accessibilityLiveRegion="polite" accessibilityLabel="Picked for you">
              <Text style={s.h2}>Picked </Text>
              <Highlight style={s.h2}>for you</Highlight>
            </View>
          ) : (
            <Text style={s.h2} accessibilityLiveRegion="polite">
              {filters.orgsOnly ? `From shops · ${items.length}${hasNextPage ? "+" : ""}` : countLabel}
            </Text>
          )}
        </View>
      ) : null}
    </View>
  );

  // A 401 gets the Splash rather than an error state: by the time a query fails
  // with UNAUTHENTICATED the interceptor has already tried to refresh and
  // cleared the session, so the guard in (app)/_layout is about to replace this
  // whole tree with the login screen. An error card would flash for one frame.
  //
  // Splash rather than a blank frame — see the longer note at the matching
  // branch in (app)/index.tsx. Short version: when the redirect lands this is
  // indistinguishable from blank, and when it does not, blank was a white
  // screen that named neither what it was waiting on nor which origin it could
  // not reach.
  const apiError = error instanceof ApiError ? error : null;
  if (isError && apiError?.code === "UNAUTHENTICATED") {
    return <Splash waitingOn="Signing you back in" />;
  }

  const emptyState = isPending ? (
    <BrowseSkeleton tileWidth={tileWidth} />
  ) : isError ? (
    <BrowseError
      message={apiError?.message ?? "Check your mobile data or Wi-Fi and try again. Nothing you posted was lost."}
      onRetry={refetch}
    />
  ) : filtering ? (
    <BrowseNoMatches
      query={filters.q ?? ""}
      filterCount={filterCount}
      orgsOnly={filters.orgsOnly ?? false}
      shopsMatched={false}
      onClear={clearEverything}
    />
  ) : (
    <BrowseEmpty onPost={() => router.push("/post-item")} />
  );

  const refresh = (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={onRefresh}
      tintColor={rd.green}
      colors={[rd.green]}
      progressBackgroundColor={rd.white}
    />
  );

  const scrollHandlers = {
    onScrollBeginDrag: () => setScrolling(true),
    onScrollEndDrag: finishDragAfterPause,
    onMomentumScrollBegin: () => setScrolling(true),
    onMomentumScrollEnd: () => setScrolling(false),
  };

  return (
    <View style={s.screen}>
      <PaperDots />
      {foodMode ? (
        <FlatList
          key="food"
          data={items}
          keyExtractor={keyOf}
          renderItem={({ item }) => <FoodRow item={item} onPress={openItem} />}
          contentContainerStyle={{ paddingBottom: dockSpace + SEARCH_HELPER_CLEARANCE }}
          ListHeaderComponent={header}
          ListEmptyComponent={emptyState}
          ListFooterComponent={
            isFetchingNextPage ? (
              <View style={s.footer}>
                <ActivityIndicator color={rd.green} />
              </View>
            ) : items.length > 0 && !hasNextPage ? (
              <View style={s.foodEnd}>
                <Image source={MASCOT.search} contentFit="contain" style={s.foodEndDuck} accessibilityLabel="Chiggy" />
                <Text style={s.foodEndText}>That's all the food near you right now</Text>
              </View>
            ) : (
              <View style={s.footerSpacer} />
            )
          }
          onEndReached={onEndReached}
          onEndReachedThreshold={0.6}
          refreshControl={refresh}
          keyboardShouldPersistTaps="handled"
          onScroll={onDockScroll}
          scrollEventThrottle={16}
          {...scrollHandlers}
        />
      ) : (
        <FlatList
          key="grid"
          data={gridItems}
          keyExtractor={keyOf}
          renderItem={({ item }) => (
            <MarketTile
              item={item}
              width={tileWidth}
              onPress={openItem}
              reach={reach}
              viewerId={viewerId}
              reason={reasons.get(item.id) ?? null}
              shop={!!filters.orgsOnly}
            />
          )}
          numColumns={2}
          columnWrapperStyle={s.column}
          contentContainerStyle={{ paddingBottom: space.trending.y + dockSpace + SEARCH_HELPER_CLEARANCE }}
          ListHeaderComponent={header}
          ListEmptyComponent={emptyState}
          ListFooterComponent={
            isFetchingNextPage ? (
              <View style={s.footer}>
                <ActivityIndicator color={rd.green} />
              </View>
            ) : (
              <View style={s.footerSpacer} />
            )
          }
          onEndReached={onEndReached}
          onEndReachedThreshold={0.6}
          refreshControl={refresh}
          keyboardShouldPersistTaps="handled"
          onScroll={onDockScroll}
          scrollEventThrottle={16}
          {...scrollHandlers}
        />
      )}

      {/* Posting food is the dock's + → Post food now (30 Nov 2026); the
          bar that was pinned at this list's foot would sit under the dock. */}

      <FilterSheet
        visible={sheetOpen}
        filters={filters}
        facets={facets}
        onApply={(next) => {
          setFilters(next);
          setSheetOpen(false);
        }}
        onClose={() => setSheetOpen(false)}
      />

      {/* The floating "Need help?" helper (board 1k). "See all in Market"
          sets this grid's filters in place. It sits just above the floating
          dock, and stays at that height while the dock is away. */}
      <SearchHelper
        bottom={dockSpace}
        onSeeAll={(next) => {
          setFilters(next);
          setView("grid");
        }}
      />

      {/* Board 2b, once per account, the first time a faded tile shows. */}
      {showPrompt ? (
        <HowTradingWorks
          reachablePhoto={
            gridItems.find((i) => i.owner.id !== viewerId && reach !== null && !tileOutOfReach(i, reach))?.images[0] ?? null
          }
          fadedPhoto={
            gridItems.find((i) => i.owner.id !== viewerId && reach !== null && tileOutOfReach(i, reach))?.images[0] ?? null
          }
          onGotIt={() => {
            // The write happens here and nowhere else: "Got it" is the one way out.
            markReachExplainerSeen();
            setDismissed(true);
          }}
        />
      ) : null}
    </View>
  );
}

const keyOf = (item: Item) => item.id;

const SHOP_TINTS = ["#f4efe4", "#e3ecf7", "#f6e3d6", "#f6d35a"];

/**
 * Food's sort (round 2 design F1, 30 Nov 2026): a small two-part switch under
 * the title. The Newest / Ending soon toggle is gone from the rest of Market.
 */
function FoodSortSwitch({ sort, onChange }: { sort: BrowseSort; onChange: (next: BrowseSort) => void }) {
  const opts: { key: BrowseSort; label: string }[] = [
    { key: "endingSoon", label: "Closing soon" },
    { key: "newest", label: "Newest" },
  ];
  return (
    <View style={[s.pad, s.sortWrap]}>
      <View style={s.sortSeg} accessibilityRole="radiogroup" accessibilityLabel="Sort food">
        {opts.map((o) => {
          const on = sort === o.key;
          return (
            <Tappable
              key={o.key}
              onPress={() => onChange(o.key)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              style={[s.sortOpt, on && s.sortOptOn]}
            >
              {o.key === "endingSoon" ? <RdClock size={13} color={on ? rd.white : rd.ink2} /> : null}
              <Text style={[s.sortOptText, on && { color: rd.white }]}>{o.label}</Text>
            </Tappable>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  modeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: space.screenX,
    marginTop: 10,
    marginBottom: 2,
  },
  screen: { flex: 1, backgroundColor: PAPER },
  // ── board 2 ──
  head: { paddingTop: 12, gap: 12, paddingBottom: 12 },
  pad: { paddingHorizontal: 14 },
  sectionRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12 },
  h2: { fontFamily: rf.display, fontSize: 20, color: rd.ink, flexShrink: 1 },
  h2Food: { fontFamily: rf.bold, fontSize: 18, color: rd.ink, flexShrink: 1 },
  sortWrap: { flexDirection: "row", paddingBottom: 8 },
  sortSeg: { flexDirection: "row", backgroundColor: rd.control, borderRadius: 999, padding: 3 },
  sortOpt: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999 },
  sortOptOn: { backgroundColor: rd.ink },
  sortOptText: { fontFamily: rf.bold, fontSize: 13, color: rd.ink2 },
  foodEnd: { alignItems: "center", gap: 6, paddingTop: 22, paddingHorizontal: 24, paddingBottom: 12 },
  foodEndDuck: { width: 72, height: 72 },
  foodEndText: { fontFamily: rf.bold, fontSize: 15, color: rd.ink, textAlign: "center" },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.browse.searchGap,
    paddingHorizontal: space.screenX,
    paddingTop: space.browse.searchY,
  },
  rail: { paddingVertical: space.browse.chipsY },
  subRail: { paddingTop: space.browse.chipsY },
  activeRow: { flexDirection: "row", paddingHorizontal: 14 },
  countRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.browse.searchGap,
    paddingHorizontal: space.browse.gridX,
    paddingBottom: space.browse.countY,
  },
  countText: { flexShrink: 1, color: color.inkSecondary },
  // `gap` on the wrapper spaces the columns; the row spacing is the same value
  // so the grid reads as a grid rather than as rows of pairs.
  column: { gap: GRID_GAP, paddingHorizontal: GRID_X, marginBottom: 14 },
  footer: { paddingVertical: space.trending.y },
  footerSpacer: { height: space.trending.y },
  shopsH2: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  shop: { width: 76, alignItems: "center", gap: 5 },
  shopLogo: { width: 58, height: 58, borderRadius: 29, alignItems: "center", justifyContent: "center" },
  shopInitials: { fontFamily: rf.display, fontSize: 19, color: rd.ink },
  shopCheck: { position: "absolute", right: -2, bottom: -2, backgroundColor: rd.white, borderRadius: 999, padding: 1 },
  shopName: { fontFamily: rf.semi, fontSize: 12, lineHeight: 14.5, color: rd.ink, textAlign: "center" },
  shopKm: { fontFamily: rf.regular, fontSize: 11, color: rd.muted, textAlign: "center" },
});
