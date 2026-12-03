import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useBrowse, useBrowseSuggestions, type BrowseFilters } from "../src/api/browse";
import { useHubs } from "../src/api/hubs";
import { followButtonLabel, useFollow, usePublicProfile } from "../src/api/profile";
import { useSession } from "../src/auth/session";
import type { Item, SafeZoneHub, UserSearchResult } from "../src/api/types";
import { useUserSearch, useUserSearchSuggestions } from "../src/api/users";
import { FilterSheet } from "../src/components/marketplace/FilterSheet";
import { RdBack, RdCheckBadge, RdChevron, RdClock, RdClose, RdFillIn, RdFilterLines, RdPin, RdSearch } from "../src/components/market/glyphs";
import { FALLBACK_CATEGORY_ICON, HOME_CATEGORY_ICONS } from "../src/components/home-redesign/category-icon-map";
import { Tappable } from "../src/components/Tappable";
import type { Category } from "../src/api/post";
import { bracketLabel, bracketOf } from "../src/lib/brackets";
import { businessCategoryLabel } from "../src/lib/business-category";
import { listingArea } from "../src/lib/listing-area";
import { marketplaceWithFilters } from "../src/lib/marketplace-link";
import { addRecent, removeRecent, useRecentSearches, type RecentEntry } from "../src/lib/recent-searches";
import { sizedImage } from "../src/media/image-url";
import { rd, rf } from "../src/theme/redesign";
import { DASH, FIELD, Highlight, NOTE, PAPER, PaperDots, Ticket } from "../src/components/paper-kit";

/**
 * The top bar's search (boards 1c, 1d and 1j; redesign phase 2).
 *
 * One box for everything, like Facebook's: listings, people, shops and Safe
 * Hubs. Three states of one screen:
 *
 *   1c  empty      Recent searches (and what you opened) and top
 *                  categories, each with a round coloured icon
 *   1d  typing     suggested searches, then live matches grouped into
 *                  Listings, People and shops, Hubs, and "See all results"
 *   1j  results    tabs All · Listings · People · Shops · Hubs
 *
 * Market's own box searches listings only; this is where people, shops and
 * hubs are found. Every request here is one the app already makes:
 * /api/v1/browse (and its suggestions), /api/v1/users/search, /api/v1/hubs
 * (the curated table, filtered on the phone).
 */
type Tab = "all" | "listings" | "people" | "shops" | "hubs";

export default function SearchScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const input = useRef<TextInput>(null);
  // `?q=` opens straight on results (the Sent list's "Find similar", Nov 2026).
  // `?scope=listings` comes from Market's box (round 2, 30 Nov 2026): the
  // page says "Search Market" and results open on Listings.
  const { q: startQ, scope } = useLocalSearchParams<{ q?: string; scope?: string }>();
  const fromMarket = scope === "listings";
  const [text, setText] = useState(startQ ?? "");
  /** The submitted query; null while not showing results. */
  const [submitted, setSubmitted] = useState<string | null>(startQ?.trim() ? startQ.trim() : null);
  const [tab, setTab] = useState<Tab>(fromMarket ? "listings" : "all");
  const [debounced, setDebounced] = useState("");
  const [sheet, setSheet] = useState(false);

  const typed = text.trim();
  useEffect(() => {
    const t = setTimeout(() => setDebounced(typed), 300);
    return () => clearTimeout(t);
  }, [typed]);

  useEffect(() => {
    const t = setTimeout(() => input.current?.focus(), 200);
    return () => clearTimeout(t);
  }, []);

  const submit = (q: string) => {
    const value = q.trim().slice(0, 100);
    if (!value) return;
    Keyboard.dismiss();
    setText(value);
    setSubmitted(value);
    setTab(fromMarket ? "listings" : "all");
    addRecent({ kind: "query", label: value });
  };

  const backToTyping = () => {
    setSubmitted(null);
    setTimeout(() => input.current?.focus(), 50);
  };

  const openItem = (item: Item) => router.push({ pathname: "/item", params: { id: item.id } });
  const openUser = (u: UserSearchResult) => {
    addRecent({
      kind: "user",
      id: u.id,
      label: u.org ? u.org.name : u.name,
      sub: personMeta(u),
      avatar: u.org ? u.org.logoUrl : u.avatar,
      shop: !!u.org,
    });
    router.push({ pathname: "/user", params: { id: u.id } });
  };
  const openHub = (h: SafeZoneHub) => {
    addRecent({ kind: "hub", id: h.id, label: h.name, sub: `Safe Hub · ${h.typeLabel}` });
    router.push({ pathname: "/hub", params: { id: h.id } });
  };

  return (
    <View style={[s.screen, { paddingTop: insets.top }]}>
      <PaperDots />
      {submitted === null ? (
        <View style={s.bar}>
          <Tappable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back" style={s.back}>
            <RdBack size={22} color={rd.ink} />
          </Tappable>
          <View style={s.field}>
            <TextInput
              ref={input}
              value={text}
              onChangeText={setText}
              onSubmitEditing={() => submit(text)}
              returnKeyType="search"
              placeholder={fromMarket ? "Search Market" : "Search Baylo"}
              placeholderTextColor={rd.muted}
              autoCorrect={false}
              autoCapitalize="none"
              maxLength={100}
              selectionColor={rd.green}
              cursorColor={rd.green}
              style={s.input}
              accessibilityLabel={fromMarket ? "Search Market" : "Search Baylo"}
            />
            {text.length > 0 ? (
              <Tappable onPress={() => setText("")} accessibilityRole="button" accessibilityLabel="Clear" hitSlop={8}>
                <RdClose size={16} color={rd.muted} />
              </Tappable>
            ) : null}
          </View>
        </View>
      ) : (
        <View style={[s.bar, { paddingBottom: 6 }]}>
          <Tappable onPress={backToTyping} accessibilityRole="button" accessibilityLabel="Back" style={s.back}>
            <RdBack size={22} color={rd.ink} />
          </Tappable>
          <Tappable onPress={backToTyping} accessibilityRole="button" accessibilityLabel={`Search: ${submitted}. Edit`} style={s.field}>
            <Text style={s.inputText} numberOfLines={1}>
              {submitted}
            </Text>
          </Tappable>
          <Tappable onPress={() => setSheet(true)} accessibilityRole="button" accessibilityLabel="Filters" style={s.filterBtn}>
            <RdFilterLines size={18} color={rd.ink} />
          </Tappable>
        </View>
      )}

      {submitted !== null ? (
        <Results query={submitted} tab={tab} onTab={setTab} sheet={sheet} onSheet={setSheet} onItem={openItem} onUser={openUser} onHub={openHub} />
      ) : typed.length >= 2 ? (
        <Typing
          query={typed}
          debounced={debounced}
          onSubmit={submit}
          onFill={(q) => {
            setText(`${q} `);
            input.current?.focus();
          }}
          onItem={openItem}
          onUser={openUser}
          onHub={openHub}
        />
      ) : (
        <Start
          onQuery={submit}
          onOpen={(e) => {
            if (e.kind === "user") router.push({ pathname: "/user", params: { id: e.id } });
            if (e.kind === "hub") router.push({ pathname: "/hub", params: { id: e.id } });
          }}
          onCategory={(category) => router.push(marketplaceWithFilters({ categories: [category] }))}
        />
      )}
    </View>
  );
}

/* ───────────────────────────── 1c · empty ───────────────────────────── */

/** Round 2 (30 Nov 2026): each top category gets a soft coloured circle. */
const CATEGORY_TINTS = [
  { bg: "#e3eefc", fg: "#1d6fd6" },
  { bg: "#fbe7ef", fg: "#b8336a" },
  { bg: "#fff1c2", fg: "#a66d00" },
  { bg: "#e7f3e9", fg: "#0f6a24" },
  { bg: "#fde8dc", fg: "#c0581c" },
  { bg: "#ece6fa", fg: "#6a42c2" },
] as const;
const TILE_TILT = [-2, 1.5, -1, 2, -1.5, 1];

function Start({
  onQuery,
  onOpen,
  onCategory,
}: {
  onQuery: (q: string) => void;
  onOpen: (e: RecentEntry) => void;
  onCategory: (category: string) => void;
}) {
  const recent = useRecentSearches();
  const [all, setAll] = useState(false);
  const shown = all ? recent : recent.slice(0, 6);
  // "Popular": the categories with the most listings right now, from the
  // same facets Market's chips show.
  const { facets } = useBrowse({});
  const popular = [...facets].sort((a, b) => b.count - a.count).slice(0, 6);

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }}>
      {recent.length > 0 ? (
        <>
          <View style={s.secHead}>
            <Highlight style={s.h2}>Recent</Highlight>
            {recent.length > 6 ? (
              <Tappable onPress={() => setAll((v) => !v)} accessibilityRole="button" hitSlop={8}>
                <Text style={s.link}>{all ? "Show less" : "See all"}</Text>
              </Tappable>
            ) : null}
          </View>
          {/* Recent searches on a taped sticky note (design A, john, 3 Dec 2026). */}
          <View style={s.note}>
            <View style={s.tape} />
            {shown.map((e, i) => (
              <Tappable
                key={e.kind === "query" ? `q:${e.label}` : `${e.kind}:${e.id}`}
                onPress={() => (e.kind === "query" ? onQuery(e.label) : onOpen(e))}
                accessibilityRole="button"
                style={[s.noteRow, i > 0 && s.noteSep]}
                pressedStyle={s.rowPressed}
              >
                {e.kind === "user" ? (
                  <View style={s.avatarRing}>
                    <Avatar name={e.label} uri={e.avatar} shop={e.shop} size={34} />
                  </View>
                ) : (
                  <View style={s.noteCircle}>
                    {e.kind === "hub" ? <RdPin size={17} color={rd.muted} w={2} /> : <RdClock size={17} color={rd.muted} />}
                  </View>
                )}
                <View style={s.rowText}>
                  <Text style={e.kind === "query" ? s.rowTitle : s.nameBold} numberOfLines={1}>
                    {e.label}
                  </Text>
                  {e.kind !== "query" ? (
                    <Text style={s.rowSub} numberOfLines={1}>
                      {e.sub}
                    </Text>
                  ) : null}
                </View>
                <Tappable onPress={() => removeRecent(e)} accessibilityRole="button" accessibilityLabel={`Remove ${e.label}`} hitSlop={10}>
                  <RdClose size={15} color={rd.muted} />
                </Tappable>
              </Tappable>
            ))}
          </View>
        </>
      ) : null}

      {popular.length > 0 ? (
        <>
          <View style={[s.secHead, { paddingTop: 24 }]}>
            <Highlight style={s.h2}>Top categories</Highlight>
          </View>
          {/* Categories as tilted white sticker tiles, three to a row. */}
          <View style={s.catGrid}>
            {popular.map((f, i) => {
              const Icon = HOME_CATEGORY_ICONS[f.category as Category] ?? FALLBACK_CATEGORY_ICON;
              const tint = CATEGORY_TINTS[i % CATEGORY_TINTS.length]!;
              return (
                <Tappable
                  key={f.category}
                  onPress={() => onCategory(f.category)}
                  accessibilityRole="button"
                  accessibilityLabel={f.label}
                  style={[s.catTile, { transform: [{ rotate: `${TILE_TILT[i % TILE_TILT.length]}deg` }] }]}
                  pressedStyle={s.rowPressed}
                >
                  <View style={[s.catCircle, { backgroundColor: tint.bg }]}>
                    <Icon size={22} color={tint.fg} weight="bold" />
                  </View>
                  <Text style={s.catLabel} numberOfLines={2}>
                    {f.label}
                  </Text>
                </Tappable>
              );
            })}
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

/* ───────────────────────────── 1d · typing ──────────────────────────── */

function Typing({
  query,
  debounced,
  onSubmit,
  onFill,
  onItem,
  onUser,
  onHub,
}: {
  query: string;
  debounced: string;
  onSubmit: (q: string) => void;
  onFill: (q: string) => void;
  onItem: (item: Item) => void;
  onUser: (u: UserSearchResult) => void;
  onHub: (h: SafeZoneHub) => void;
}) {
  const ready = debounced.length >= 2;
  const items = useBrowseSuggestions({ q: debounced }, ready);
  const users = useUserSearchSuggestions(debounced, ready);
  const hubsQuery = useHubs();
  const hubs = matchHubs(hubsQuery.data?.hubs ?? [], query).slice(0, 2);
  const listings = (items.data ?? []).slice(0, 3);
  const people = (users.data ?? []).slice(0, 3);

  // Suggested searches: what you typed, then listing titles that start with
  // it (lower-cased, distinct), as on board 1d.
  const lower = query.toLowerCase();
  const suggestions = [
    query,
    ...Array.from(
      new Set(
        (items.data ?? [])
          .map((i) => i.title.trim().toLowerCase())
          .filter((t) => t !== lower && t.includes(lower)),
      ),
    ),
  ].slice(0, 3);

  const loading = !ready || items.isPending || users.isPending;

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }}>
      <View style={{ paddingVertical: 6 }}>
        {suggestions.map((sug) => (
          <Tappable key={sug} onPress={() => onSubmit(sug)} accessibilityRole="button" accessibilityLabel={`Search ${sug}`} style={s.row} pressedStyle={s.rowPressed}>
            <View style={s.circle}>
              <RdSearch size={18} color={rd.ink} />
            </View>
            <View style={s.rowText}>
              <Highlighted text={sug} query={query} />
            </View>
            <Tappable onPress={() => onFill(sug)} accessibilityRole="button" accessibilityLabel={`Fill in ${sug}`} hitSlop={10}>
              <RdFillIn size={18} color={rd.muted} />
            </Tappable>
          </Tappable>
        ))}
      </View>
      <View style={s.dashRule} />

      {listings.length > 0 ? (
        <>
          <Text style={s.group}>Listings</Text>
          {listings.map((item) => (
            <Tappable key={item.id} onPress={() => onItem(item)} accessibilityRole="button" style={s.row} pressedStyle={s.rowPressed}>
              <View style={s.thumb}>
                {item.images[0] ? <Image source={{ uri: sizedImage(item.images[0], "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
              </View>
              <View style={s.rowText}>
                <Text style={s.rowTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={s.rowSub} numberOfLines={1}>
                  {listingMeta(item)}
                </Text>
              </View>
            </Tappable>
          ))}
        </>
      ) : null}

      {people.length > 0 ? (
        <>
          <Text style={s.group}>People and shops</Text>
          {people.map((u) => (
            <Tappable key={u.id} onPress={() => onUser(u)} accessibilityRole="button" style={s.row} pressedStyle={s.rowPressed}>
              <Avatar name={u.org ? u.org.name : u.name} uri={u.org ? u.org.logoUrl : u.avatar} shop={!!u.org} size={40} />
              <View style={s.rowText}>
                <Text style={s.rowTitle} numberOfLines={1}>
                  {u.org ? u.org.name : u.name}
                </Text>
                <Text style={s.rowSub} numberOfLines={1}>
                  {personMeta(u)}
                </Text>
              </View>
            </Tappable>
          ))}
        </>
      ) : null}

      {hubs.length > 0 ? (
        <>
          <Text style={s.group}>Hubs</Text>
          {hubs.map((h) => (
            <HubRow key={h.id} hub={h} onPress={onHub} size={40} />
          ))}
        </>
      ) : null}

      {loading && listings.length === 0 && people.length === 0 ? (
        <ActivityIndicator color={rd.green} style={{ marginTop: 16 }} />
      ) : null}

      <Ticket label={`See all results for "${query}"`} tone="white" height={46} onPress={() => onSubmit(query)} style={{ marginHorizontal: 16, marginTop: 14 }} textStyle={{ fontSize: 14.5 }} />
    </ScrollView>
  );
}

/* ───────────────────────────── 1j · results ─────────────────────────── */

function Results({
  query,
  tab,
  onTab,
  sheet,
  onSheet: setSheet,
  onItem,
  onUser,
  onHub,
}: {
  query: string;
  tab: Tab;
  onTab: (t: Tab) => void;
  /** The filter sheet (listings), opened from the button in the top bar. */
  sheet: boolean;
  onSheet: (open: boolean) => void;
  onItem: (item: Item) => void;
  onUser: (u: UserSearchResult) => void;
  onHub: (h: SafeZoneHub) => void;
}) {
  const { width } = useWindowDimensions();
  const [filters, setFilters] = useState<BrowseFilters>({ q: query });
  useEffect(() => setFilters((f) => ({ ...f, q: query })), [query]);

  const browse = useBrowse(filters);
  const userSearch = useUserSearch(query);
  const hubsQuery = useHubs();
  const users = useMemo(() => userSearch.data?.pages.flatMap((p) => p.users) ?? [], [userSearch.data]);
  const people = users.filter((u) => !u.org);
  const shops = users.filter((u) => !!u.org);
  const hubs = matchHubs(hubsQuery.data?.hubs ?? [], query);
  const tileWidth = Math.floor((width - 32 - 10) / 2);
  const more = (n: number, hasMore: boolean) => `${n}${hasMore ? "+" : ""}`;
  const listingCount = more(browse.items.length, !!browse.hasNextPage);
  const usersMore = !!userSearch.hasNextPage;

  const tabs: { key: Tab; label: string }[] = [
    { key: "all", label: "All" },
    { key: "listings", label: browse.isPending ? "Listings" : `Listings ${listingCount}` },
    { key: "people", label: userSearch.isPending ? "People" : `People ${more(people.length, usersMore)}` },
    { key: "shops", label: userSearch.isPending ? "Shops" : `Shops ${more(shops.length, usersMore)}` },
    { key: "hubs", label: "Hubs" },
  ];

  const tabRow = (
    <View style={s.tabsWrap}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabs}>
        {tabs.map((t) => (
          <Ticket
            key={t.key}
            label={t.label}
            onPress={() => onTab(t.key)}
            tone={tab === t.key ? "yellow" : "white"}
            height={34}
            style={{ paddingHorizontal: 22 }}
            textStyle={{ fontSize: 13 }}
            accessibilityLabel={`${t.label}${tab === t.key ? ", selected" : ""}`}
          />
        ))}
      </ScrollView>
    </View>
  );

  const sheetEl = (
    <FilterSheet
      visible={sheet}
      filters={filters}
      facets={browse.facets}
      onApply={(next) => {
        setFilters({ ...next, q: query });
        setSheet(false);
        onTab("listings");
      }}
      onClose={() => setSheet(false)}
    />
  );

  if (tab === "listings") {
    return (
      <View style={{ flex: 1 }}>
        {tabRow}
        <FlatList
          data={browse.items}
          keyExtractor={(i) => i.id}
          numColumns={2}
          columnWrapperStyle={{ gap: 10, paddingHorizontal: 16 }}
          contentContainerStyle={{ paddingTop: 12, paddingBottom: 24, gap: 12 }}
          renderItem={({ item }) => <ResultTile item={item} width={tileWidth} onPress={onItem} />}
          onEndReached={() => {
            if (browse.hasNextPage && !browse.isFetchingNextPage) browse.fetchNextPage();
          }}
          onEndReachedThreshold={0.6}
          ListEmptyComponent={browse.isPending ? <ActivityIndicator color={rd.green} style={{ marginTop: 24 }} /> : <Empty what="listings" query={query} />}
          ListFooterComponent={browse.isFetchingNextPage ? <ActivityIndicator color={rd.green} style={{ marginVertical: 16 }} /> : null}
        />
        {sheetEl}
      </View>
    );
  }

  if (tab === "people" || tab === "shops") {
    const list = tab === "people" ? people : shops;
    return (
      <View style={{ flex: 1 }}>
        {tabRow}
        <FlatList
          data={list}
          keyExtractor={(u) => u.id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 4 }}
          renderItem={({ item }) => <PersonRow user={item} onPress={onUser} />}
          onEndReached={() => {
            if (userSearch.hasNextPage && !userSearch.isFetchingNextPage) void userSearch.fetchNextPage();
          }}
          onEndReachedThreshold={0.6}
          ListEmptyComponent={userSearch.isPending ? <ActivityIndicator color={rd.green} style={{ marginTop: 24 }} /> : <Empty what={tab} query={query} />}
        />
        {sheetEl}
      </View>
    );
  }

  if (tab === "hubs") {
    return (
      <View style={{ flex: 1 }}>
        {tabRow}
        <FlatList
          data={hubs}
          keyExtractor={(h) => h.id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 4 }}
          renderItem={({ item }) => <HubRow hub={item} onPress={onHub} size={44} bare />}
          ListEmptyComponent={hubsQuery.isPending ? <ActivityIndicator color={rd.green} style={{ marginTop: 24 }} /> : <Empty what="hubs" query={query} />}
        />
        {sheetEl}
      </View>
    );
  }

  const nothing =
    !browse.isPending && !userSearch.isPending && browse.items.length === 0 && users.length === 0 && hubs.length === 0;

  return (
    <View style={{ flex: 1 }}>
      {tabRow}
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}>
        {browse.isPending && userSearch.isPending ? <ActivityIndicator color={rd.green} style={{ marginTop: 24 }} /> : null}
        {nothing ? <Empty what="results" query={query} /> : null}

        {browse.items.length > 0 ? (
          <>
            <View style={s.resHead}>
              <Highlight style={s.h3}>Listings</Highlight>
              <Tappable onPress={() => onTab("listings")} accessibilityRole="button" hitSlop={8}>
                <Text style={s.link}>{`See all ${listingCount}`}</Text>
              </Tappable>
            </View>
            <View style={s.grid}>
              {browse.items.slice(0, 4).map((item) => (
                <ResultTile key={item.id} item={item} width={tileWidth} onPress={onItem} />
              ))}
            </View>
          </>
        ) : null}

        {users.length > 0 ? (
          <>
            {browse.items.length > 0 ? <View style={s.gap} /> : null}
            <View style={[s.resHead, { paddingBottom: 2 }]}>
              <Highlight style={s.h3}>People and shops</Highlight>
              {users.length > 3 ? (
                <Tappable onPress={() => onTab(people.length > 0 ? "people" : "shops")} accessibilityRole="button" hitSlop={8}>
                  <Text style={s.link}>See all</Text>
                </Tappable>
              ) : null}
            </View>
            {users.slice(0, 3).map((u) => (
              <PersonRow key={u.id} user={u} onPress={onUser} />
            ))}
          </>
        ) : null}

        {hubs.length > 0 ? (
          <>
            {browse.items.length > 0 || users.length > 0 ? <View style={s.gap} /> : null}
            <View style={[s.resHead, { paddingBottom: 2 }]}>
              <Highlight style={s.h3}>Hubs</Highlight>
            </View>
            {hubs.slice(0, 3).map((h) => (
              <HubRow key={h.id} hub={h} onPress={onHub} size={44} bare />
            ))}
          </>
        ) : null}
      </ScrollView>
      {sheetEl}
    </View>
  );
}

/* ───────────────────────────── pieces ───────────────────────────── */

function matchHubs(hubs: SafeZoneHub[], query: string): SafeZoneHub[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  return hubs.filter(
    (h) => h.name.toLowerCase().includes(q) || h.city.toLowerCase().includes(q) || h.typeLabel.toLowerCase().includes(q),
  );
}

function listingMeta(item: Item): string {
  const owner = item.owner.org ? item.owner.org.name : item.owner.name;
  return [
    item.valueLeaves !== null ? bracketLabel(bracketOf(item.valueLeaves)) : null,
    owner,
    item.owner.org ? "Shop" : listingArea(item),
  ]
    .filter(Boolean)
    .join(" · ");
}

function personMeta(u: UserSearchResult): string {
  if (u.org) {
    return ["Shop", businessCategoryLabel(u.org.businessCategory), u.org.verified ? "verified" : null].filter(Boolean).join(" · ");
  }
  return [
    "Trader",
    u.location?.trim() || null,
    u.totalTrades > 0 ? `${u.totalTrades} ${u.totalTrades === 1 ? "trade" : "trades"}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function initials(name: string): string {
  return name.trim().charAt(0).toUpperCase() || "?";
}

function Avatar({ name, uri, shop, size }: { name: string; uri: string | null; shop: boolean; size: number }) {
  const style = { width: size, height: size, borderRadius: size / 2 };
  if (uri) return <Image source={{ uri: sizedImage(uri, "thumb") }} contentFit="cover" style={style} />;
  return (
    <View style={[style, s.initials, { backgroundColor: shop ? "#f4efe4" : rd.yellow }]}>
      <Text style={s.initialsText}>{shop ? shopInitials(name) : initials(name)}</Text>
    </View>
  );
}

function shopInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("") || "?";
}

function Highlighted({ text, query }: { text: string; query: string }) {
  const i = text.toLowerCase().indexOf(query.toLowerCase());
  if (i < 0) return <Text style={s.rowTitle}>{text}</Text>;
  return (
    <Text style={s.rowTitle} numberOfLines={1}>
      {text.slice(0, i)}
      <Text style={{ fontFamily: rf.bold }}>{text.slice(i, i + query.length)}</Text>
      {text.slice(i + query.length)}
    </Text>
  );
}

function HubRow({ hub, onPress, size, bare }: { hub: SafeZoneHub; onPress: (h: SafeZoneHub) => void; size: number; bare?: boolean }) {
  return (
    <Tappable onPress={() => onPress(hub)} accessibilityRole="button" style={bare ? s.card : s.row} pressedStyle={s.rowPressed}>
      <View style={[s.circle, { width: size, height: size, borderRadius: size / 2 }]}>
        <RdPin size={20} color={rd.ink} w={2} />
      </View>
      <View style={s.rowText}>
        <Text style={bare ? s.nameBold : s.rowTitle} numberOfLines={1}>
          {hub.name}
        </Text>
        <Text style={s.rowSub} numberOfLines={1}>{`Safe Hub · ${hub.typeLabel}`}</Text>
      </View>
    </Tappable>
  );
}

function PersonRow({ user, onPress }: { user: UserSearchResult; onPress: (u: UserSearchResult) => void }) {
  const name = user.org ? user.org.name : user.name;
  return (
    <Tappable onPress={() => onPress(user)} accessibilityRole="button" style={s.card} pressedStyle={s.rowPressed}>
      <Avatar name={name} uri={user.org ? user.org.logoUrl : user.avatar} shop={!!user.org} size={44} />
      <View style={s.rowText}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Text style={[s.nameBold, { flexShrink: 1 }]} numberOfLines={1}>
            {name}
          </Text>
          {user.org?.verified ? <RdCheckBadge size={14} /> : null}
        </View>
        <Text style={s.rowSub} numberOfLines={1}>
          {personMeta(user)}
        </Text>
      </View>
      {user.org ? (
        <View style={s.viewBtn}>
          <Text style={s.viewBtnText}>View</Text>
        </View>
      ) : (
        <FollowPill userId={user.id} />
      )}
    </Tappable>
  );
}

/**
 * Board 1j's Follow button on a person result (design gap, 30 Nov 2026).
 *
 * Search results carry no follow status, so each row reads the person's
 * profile -- the same cached query their profile screen uses, so opening it
 * next is instant. Until that answers, the pill says View. A tap on Follow
 * follows; Following and Requested open the profile, where unfollowing lives,
 * so a stray tap in a list never drops a follow.
 */
function FollowPill({ userId }: { userId: string }) {
  const viewerId = useSession().session?.user.id ?? null;
  const own = viewerId === userId;
  const profile = usePublicProfile(own ? undefined : userId);
  const follow = useFollow();
  const status = profile.data?.follow.status;

  if (own || !status) {
    return (
      <View style={s.viewBtn}>
        <Text style={s.viewBtnText}>View</Text>
      </View>
    );
  }
  const label = followButtonLabel(status, profile.data?.follow.followsYou ?? false);
  if (status !== "NONE") {
    return (
      <View style={s.viewBtn}>
        <Text style={s.viewBtnText}>{label}</Text>
      </View>
    );
  }
  return (
    <Tappable
      onPress={() => follow.mutate({ userId })}
      disabled={follow.isPending}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={s.followBtn}
    >
      <Text style={s.followBtnText}>{label}</Text>
    </Tappable>
  );
}

const POL_TILT = [-1.5, 1, -0.8, 1.6];

function ResultTile({ item, width, onPress }: { item: Item; width: number; onPress: (item: Item) => void }) {
  const bracket = item.valueLeaves !== null ? bracketOf(item.valueLeaves) : null;
  const owner = item.owner.org ? item.owner.org.name : item.owner.name.split(/\s+/)[0];
  const area = listingArea(item);
  return (
    <Tappable onPress={() => onPress(item)} accessibilityRole="button" accessibilityLabel={item.title} style={[s.polaroid, { width, transform: [{ rotate: `${POL_TILT[item.id.charCodeAt(item.id.length - 1) % POL_TILT.length]}deg` }] }]} pressedStyle={{ opacity: 0.8 }}>
      <View style={s.tilePhoto}>
        {item.images[0] ? <Image source={{ uri: sizedImage(item.images[0], "card") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
        {bracket !== null ? (
          <View style={s.badge}>
            <Text style={s.badgeText}>{`B${bracket}`}</Text>
          </View>
        ) : null}
      </View>
      <Text style={s.tileTitle} numberOfLines={2}>
        {item.title}
      </Text>
      <Text style={s.tileMeta} numberOfLines={1}>
        {[owner, item.owner.org ? null : area].filter(Boolean).join(" · ")}
      </Text>
    </Tappable>
  );
}

function Empty({ what, query }: { what: string; query: string }) {
  return (
    <View style={{ paddingVertical: 32, alignItems: "center", gap: 4 }}>
      <Text style={s.nameBold}>{`No ${what} for "${query}"`}</Text>
      <Text style={s.rowSub}>Try a shorter word, or check the spelling.</Text>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PAPER },
  note: { marginHorizontal: 14, marginTop: 10, backgroundColor: NOTE, borderRadius: 3, paddingHorizontal: 12, paddingVertical: 4, transform: [{ rotate: "-0.6deg" }], shadowColor: "#503c14", shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  tape: { position: "absolute", top: -9, left: "42%", width: 54, height: 17, backgroundColor: "rgba(240,190,40,0.85)", transform: [{ rotate: "-3deg" }], zIndex: 2 },
  noteRow: { flexDirection: "row", alignItems: "center", gap: 11, paddingVertical: 8 },
  noteSep: { borderTopWidth: 1, borderStyle: "dashed", borderTopColor: "#e6d9a8" },
  noteCircle: { width: 34, height: 34, borderRadius: 17, backgroundColor: rd.white, borderWidth: 1.5, borderColor: DASH, alignItems: "center", justifyContent: "center" },
  avatarRing: { borderRadius: 20, borderWidth: 2.5, borderColor: rd.white },
  catGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: 14, paddingTop: 10 },
  catTile: { width: "30.5%", backgroundColor: rd.white, borderRadius: 12, paddingTop: 12, paddingBottom: 10, paddingHorizontal: 6, alignItems: "center", gap: 7, shadowColor: "#503c14", shadowOpacity: 0.12, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  catLabel: { fontFamily: rf.bold, fontSize: 12.5, color: rd.ink, textAlign: "center" },
  dashRule: { height: 0, borderTopWidth: 2, borderStyle: "dashed", borderTopColor: DASH, marginHorizontal: 16, marginVertical: 6 },
  gap: { height: 10 },
  card: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 12, marginBottom: 8, backgroundColor: rd.white, borderRadius: 12, shadowColor: "#503c14", shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  polaroid: { backgroundColor: rd.white, padding: 6, paddingBottom: 9, gap: 3, shadowColor: "#000", shadowOpacity: 0.13, shadowRadius: 5, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  bar: { flexDirection: "row", alignItems: "center", gap: 6, paddingTop: 10, paddingBottom: 10, paddingLeft: 6, paddingRight: 12 },
  back: { width: 38, height: 38, borderRadius: 19, marginLeft: 6, marginRight: 2, backgroundColor: rd.white, alignItems: "center", justifyContent: "center", shadowColor: "#503c14", shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  field: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: DASH,
    backgroundColor: FIELD,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  input: { flex: 1, fontFamily: rf.regular, fontSize: 15.5, color: rd.ink, paddingVertical: 0 },
  inputText: { flex: 1, fontFamily: rf.regular, fontSize: 15.5, color: rd.ink },
  secHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingTop: 14, paddingBottom: 6, paddingHorizontal: 16 },
  h2: { fontFamily: rf.display, fontSize: 20, color: rd.ink },
  catCircle: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  h3: { fontFamily: rf.bold, fontSize: 16, color: rd.ink },
  link: { fontFamily: rf.semi, fontSize: 14, color: rd.green },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, paddingHorizontal: 16 },
  rowPressed: { opacity: 0.7 },
  circle: { width: 40, height: 40, borderRadius: 20, backgroundColor: rd.field, alignItems: "center", justifyContent: "center" },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: rf.semi, fontSize: 15, color: rd.ink },
  rowSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  nameBold: { fontFamily: rf.bold, fontSize: 14.5, color: rd.ink },
  initials: { alignItems: "center", justifyContent: "center" },
  initialsText: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  group: {
    paddingTop: 12,
    paddingBottom: 4,
    paddingHorizontal: 16,
    fontFamily: rf.bold,
    fontSize: 13,
    color: rd.muted,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  thumb: { width: 40, height: 40, borderRadius: 8, overflow: "hidden", backgroundColor: rd.control },
  tabsWrap: {},
  tabs: { paddingHorizontal: 14, paddingTop: 4, paddingBottom: 8, gap: 8 },
  filterBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: rd.white, borderWidth: 1.5, borderColor: DASH, alignItems: "center", justifyContent: "center" },
  resHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingTop: 12, paddingBottom: 8 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tilePhoto: { height: 120, borderRadius: 2, overflow: "hidden", backgroundColor: rd.control },
  badge: { position: "absolute", left: 6, bottom: 6, backgroundColor: rd.scrimBadge, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  badgeText: { fontFamily: rf.bold, fontSize: 11, color: rd.white },
  tileTitle: { fontFamily: rf.semi, fontSize: 13.5, color: rd.ink },
  tileMeta: { fontFamily: rf.regular, fontSize: 11.5, color: rd.muted },
  viewBtn: { backgroundColor: rd.white, borderWidth: 1.5, borderStyle: "dashed", borderColor: "#e0d3b8", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 4.5 },
  viewBtnText: { fontFamily: rf.bold, fontSize: 13, color: rd.ink },
  followBtn: { backgroundColor: rd.yellow, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  followBtnText: { fontFamily: rf.bold, fontSize: 13, color: rd.ink },
});
