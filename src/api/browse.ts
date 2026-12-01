import { useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { apiV1 } from "./client";
import type { BrowsePayload } from "./types";

/**
 * GET /api/v1/browse — the Marketplace tab.
 *
 * Paginated as an infinite query for the same reason /home is: the route is
 * keyset-paginated and `meta.nextCursor` is the cursor, its absence the end.
 *
 * THE FILTERS ARE PART OF THE QUERY KEY. That is what makes changing one a new
 * query rather than a mutation of the current one — TanStack keeps the old
 * result cached under its own key, so clearing a filter comes back instantly
 * and the paginated pages of one filter set can never be appended to another's.
 *
 * ── What the server accepts, exactly ────────────────────────────────────────
 *
 *   q          1–100 chars. Matches title OR DESCRIPTION, not title alone.
 *   category   one value, or several comma-separated (max 5).
 *   condition  one value.
 *   orgsOnly   "true", or absent.
 *   businessCategory  comma-separated shop categories; ONLY with orgsOnly.
 *   minLeaves  / maxLeaves — inclusive bounds; min may not exceed max.
 *   perishable "true" (perishables only) or "false" (standard only), or absent.
 *   sort       "recent" (default), "nearest" (needs lat/lng), or "expiring"
 *              (needs perishable=true).
 *   cursor, limit, lat, lng, radiusKm
 *
 * ANYTHING ELSE IS A 400, not an ignored parameter: the route parses with
 * `z.strictObject`, so an unknown key is rejected outright. Do not add a filter
 * here before it exists there.
 *
 * WHY MULTIPLE CATEGORIES ARE COMMA-SEPARATED and not a repeated parameter:
 * the server's parseQuery() refuses `?category=A&category=B` before zod sees
 * it, because resolving a repeat by a first-or-last rule is a guess about what
 * the caller meant. The list has to arrive inside one value.
 */

export interface BrowseFilters {
  /** Free text. Matches title or description — see the note above. */
  q?: string;
  /** Zero or more category enum values. Empty means unfiltered. */
  categories?: readonly string[];
  condition?: string | null;
  minLeaves?: number | null;
  maxLeaves?: number | null;
  /**
   * The Organizations pill: only listings posted by an organisation.
   *
   * NOT A CATEGORY, although it sits in the category rail and looks like one.
   * `categories` is the ITEM taxonomy; this is a fact about the POSTER, and as
   * a category value a shop's rice would have to be either FOOD or
   * Organizations. As a separate filter the two compose, which is what
   * somebody tapping both pills means.
   *
   * It is also why this does NOT count toward `activeFilterCount()`: that
   * badge counts the FILTER SHEET's controls, and this one lives on the rail
   * where its own pill already shows it is on. Counting it would put a "1" on
   * a sheet containing nothing.
   */
  orgsOnly?: boolean;
  /**
   * The chips under the Organizations pill: kinds of SHOP (Sari-sari store,
   * Apparel...), from Organization.businessCategory. AND with everything else,
   * OR among themselves -- the same arrangement `categories` has.
   *
   * Meaningless without `orgsOnly`, and the server 400s on it alone, so the
   * pill's toggle clears it and `toQueryString` never sends it by itself.
   */
  businessCategories?: readonly string[];
  /**
   * Perishables only (true), standard listings only (false), or both (null /
   * absent). Item.isPerishable, a fact the POSTER sets -- NOT the Food
   * category: a jar of honey is Food and standard, a bouquet is perishable
   * and Plants. Needs a server with the parameter (orgs-and-perishables,
   * 67d5e8e); an older one 400s on it, so only send it when it is set.
   */
  perishable?: boolean | null;
  /**
   * "expiring": soonest trade window first. The server REQUIRES perishable
   * true with it and 400s otherwise. Absent is the server's default, newest
   * first. Home's Exclusive rail is the one caller.
   */
  sort?: "expiring";
  /**
   * Only listings within `km` of this point (30 Nov 2026, the Distance row in
   * the filter sheet). Sent as lat, lng and radiusKm, which the server's browse
   * route already accepts: radiusKm without lat and lng is a 400 there, so the
   * three travel together or not at all.
   */
  near?: { lat: number; lng: number; km: number } | null;
}

/** Mirrors MAX_CATEGORIES in the server's browse route. */
export const MAX_CATEGORIES = 5;

/**
 * The condition ladder, mirrored from the server's CONDITION_VALUES.
 *
 * A HAND-KEPT COPY, and the honest word for it. No endpoint enumerates the
 * conditions — items carry a resolved `conditionLabel`, which is enough to
 * RENDER one but not to OFFER all five as a filter before any item has loaded.
 * Same arrangement as SIGNUP_GRANT_LEAVES in EmptyFeed: written down in one
 * place so it is findable, and it goes stale silently if the server's enum
 * changes. The labels match `CONDITION_LABELS` in the server's v1/taxonomy.ts.
 */
export const CONDITIONS: readonly { value: string; label: string }[] = [
  { value: "NEW", label: "New" },
  { value: "LIKE_NEW", label: "Like new" },
  { value: "GOOD", label: "Good" },
  { value: "FAIR", label: "Fair" },
  { value: "POOR", label: "Poor" },
];

/** True when anything is narrowing the list beyond the plain feed. */
export function isFiltered(f: BrowseFilters): boolean {
  return (
    !!f.q?.trim() ||
    (f.categories?.length ?? 0) > 0 ||
    f.orgsOnly === true ||
    !!f.condition ||
    f.perishable != null ||
    f.minLeaves != null ||
    f.maxLeaves != null
  );
}

/** How many of the sheet's controls are set — the badge on the filter button. */
export function activeFilterCount(f: BrowseFilters): number {
  let n = 0;
  if ((f.categories?.length ?? 0) > 0) n += 1;
  if (f.condition) n += 1;
  if (f.minLeaves != null || f.maxLeaves != null) n += 1;
  if (f.near) n += 1;
  return n;
}

function toQueryString(filters: BrowseFilters, cursor: string | null, limit?: number): string {
  const p = new URLSearchParams();

  const q = filters.q?.trim();
  if (q) p.set("q", q);
  if (limit != null) p.set("limit", String(limit));

  // One value or a comma-separated list. Never a repeated parameter.
  if (filters.categories && filters.categories.length > 0) {
    p.set("category", filters.categories.join(","));
  }
  if (filters.condition) p.set("condition", filters.condition);

  // Only ever sent as "true". The server reads the absent parameter as false,
  // so sending "false" would be a no-op that changes the cache key -- two keys
  // for one query, and a refetch every time the pill is turned off.
  if (filters.orgsOnly) p.set("orgsOnly", "true");
  if (filters.orgsOnly && filters.businessCategories && filters.businessCategories.length > 0) {
    p.set("businessCategory", filters.businessCategories.join(","));
  }

  // `!= null` rather than truthiness: 0 is a legitimate lower bound and `if
  // (min)` would silently drop it, which reads as "the filter did nothing".
  if (filters.minLeaves != null) p.set("minLeaves", String(filters.minLeaves));
  if (filters.maxLeaves != null) p.set("maxLeaves", String(filters.maxLeaves));

  // Tri-state: "false" is a real filter here (standard listings only), unlike
  // orgsOnly, so it is sent. Absent is both.
  if (filters.perishable != null) p.set("perishable", String(filters.perishable));
  // Only with perishable=true: the server 400s `expiring` without it, and a
  // filter change elsewhere (the sheet, the helper, a removed chip) must not be
  // able to turn a sort into an error. Dropped rather than sent.
  if (filters.sort === "expiring" && filters.perishable === true) p.set("sort", filters.sort);

  // All three or none: the server refuses radiusKm without a point.
  if (filters.near) {
    p.set("lat", filters.near.lat.toFixed(4));
    p.set("lng", filters.near.lng.toFixed(4));
    p.set("radiusKm", String(filters.near.km));
  }

  if (cursor) p.set("cursor", cursor);

  const s = p.toString();
  return s ? `?${s}` : "";
}

interface BrowsePage {
  payload: BrowsePayload;
  nextCursor: string | null;
}

async function fetchBrowsePage(
  filters: BrowseFilters,
  cursor: string | null,
): Promise<BrowsePage> {
  const { data, meta } = await apiV1<BrowsePayload>(
    `/api/v1/browse${toQueryString(filters, cursor)}`,
  );
  return {
    payload: data,
    nextCursor: typeof meta.nextCursor === "string" ? meta.nextCursor : null,
  };
}

/**
 * The key. Normalised so that two filter objects meaning the same thing produce
 * the same key — categories sorted, blank strings folded to undefined — or the
 * cache would miss on a set the user has already fetched.
 */
function browseKey(f: BrowseFilters) {
  return [
    "browse",
    {
      q: f.q?.trim() || undefined,
      categories: f.categories?.length ? [...f.categories].sort() : undefined,
      // Folded to undefined when off, for the same reason the blank strings
      // are: `false` and `undefined` are the same query and must be the same
      // cache key.
      orgsOnly: f.orgsOnly ? true : undefined,
      businessCategories:
        f.orgsOnly && f.businessCategories?.length ? [...f.businessCategories].sort() : undefined,
      condition: f.condition || undefined,
      minLeaves: f.minLeaves ?? undefined,
      maxLeaves: f.maxLeaves ?? undefined,
      perishable: f.perishable ?? undefined,
      // Keyed as sent: an `expiring` that toQueryString() drops is no sort.
      sort: f.sort === "expiring" && f.perishable === true ? f.sort : undefined,
      // Rounded as sent, so a phone that moves a few metres is the same query.
      near: f.near ? `${f.near.lat.toFixed(4)},${f.near.lng.toFixed(4)},${f.near.km}` : undefined,
    },
  ] as const;
}

export function useBrowse(filters: BrowseFilters) {
  const query = useInfiniteQuery({
    queryKey: browseKey(filters),
    queryFn: ({ pageParam }) => fetchBrowsePage(filters, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    // A filter change should not blank the grid while the new page loads —
    // the previous result stays on screen until the new one lands, which is
    // what makes chip-tapping feel like filtering rather than reloading.
    placeholderData: (previous) => previous,
  });

  const pages = query.data?.pages ?? [];

  return {
    ...query,
    items: dedupeById(pages.flatMap((p) => p.payload.items)),
    /**
     * The category rail's source of truth.
     *
     * From page 0's facets rather than a hardcoded enum, so the rail lists
     * exactly the categories that have something visible in them — a chip that
     * leads to an empty grid is a worse control than a missing chip. The server
     * computes facets UNFILTERED on purpose, so they do not vanish as you use
     * them.
     */
    facets: pages[0]?.payload.facets.categories ?? [],
    /** Kinds of shop with something available. Empty unless `orgsOnly`. */
    businessFacets: pages[0]?.payload.facets.businessCategories ?? [],
    /**
     * Shops whose NAME matched `q`, for the top card. From page 0, which is
     * the only page the server fills it on.
     */
    orgMatches: pages[0]?.payload.organizations ?? [],
  };
}

/** A small, debounced-friendly first page for Marketplace's inline suggestions. */
export function useBrowseSuggestions(filters: BrowseFilters, enabled = true) {
  const query = filters.q?.trim() ?? "";
  return useQuery({
    queryKey: ["browse-suggestions", browseKey(filters)[1]],
    queryFn: async () => {
      const { data } = await apiV1<BrowsePayload>(
        `/api/v1/browse${toQueryString(filters, null, 4)}`,
      );
      return data.items;
    },
    enabled: enabled && query.length >= 2,
    staleTime: 30_000,
  });
}

/**
 * Whether the rail's current scope — its categories and "Shops only" (with
 * its shop kinds) — has ANY perishable listed right now. The Marketplace sort
 * control ("Newest / Ending soon") shows only when it does.
 *
 * DATA, NOT A CATEGORY LIST (1 Oct 2026). The post flow lets every category be
 * perishable (the toggle is not gated, and the server's create schema checks
 * the perishable fields, never the category), so there is no list of
 * "perishable categories" to hide the control by. What is actually listed is
 * the only honest answer.
 *
 * ONE ROW. The same /browse the grid reads, with `perishable=true&limit=1`:
 * a listing or none. Keyed on the rail's scope ONLY, so typing a search or
 * opening the filter sheet does not re-ask; the question is "can this category
 * have an Ending soon order", not "does this exact result set".
 *
 * `placeholderData` keeps the previous answer while a new scope loads, so the
 * control never blinks out and back on a category tap. `undefined` means no
 * answer has ever arrived.
 */
export function usePerishablesInScope(filters: BrowseFilters, enabled: boolean) {
  const scope: BrowseFilters = {
    categories: filters.categories,
    orgsOnly: filters.orgsOnly,
    businessCategories: filters.businessCategories,
    perishable: true,
  };
  return useQuery({
    queryKey: ["browse-perishable-probe", browseKey(scope)[1]],
    queryFn: async () => {
      const qs = toQueryString(scope, null);
      const { data } = await apiV1<BrowsePayload>(`/api/v1/browse${qs}&limit=1`);
      return data.items.length > 0;
    },
    enabled,
    placeholderData: (previous) => previous,
    staleTime: 60_000,
  });
}

/**
 * First occurrence wins, order preserved. Same reasoning as useHome's copy: the
 * keyset cursor cannot produce an overlap, but a refetch re-runs every page
 * against a table that has moved on, so page 0 can return a row page 1 already
 * had. The stale copy is the one dropped.
 */
function dedupeById<T extends { id: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const row of rows) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    out.push(row);
  }
  return out;
}
