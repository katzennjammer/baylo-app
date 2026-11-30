import { useQuery } from "@tanstack/react-query";

import { apiV1 } from "./client";

/**
 * GET /api/v1/organizations/spotlight — Home's Shop Spotlights.
 *
 * VERIFIED shops with something available, at most `cap` of them, in an
 * hourly rotation the server owns (the same one /featured uses). This renders
 * what it is given, in the order given.
 *
 * NOT A RANKING. The server draws the shops at random for the hour on
 * purpose; a list of shops ordered by merit is the deferred "Verified shops"
 * section, which does not exist yet.
 */
export interface SpotlightShop {
  id: string;
  /** The shop's backing account: its storefront is /user?id=<this>. */
  orgUserId: string;
  name: string;
  logoUrl: string | null;
  bannerUrl: string | null;
  description: string | null;
  businessCategory: string;
  businessCategoryLabel: string;
  availableCount: number;
  /** Newest listing with a photo; the newest outright if none has one. */
  newestListing: {
    id: string;
    title: string;
    imageUrl: string | null;
    category: string;
    categoryLabel: string;
  } | null;
}

export const SPOTLIGHT_KEY = ["spotlight"] as const;

export function useShopSpotlight() {
  return useQuery({
    queryKey: SPOTLIGHT_KEY,
    placeholderData: (previous) => previous,
    queryFn: () => apiV1<{ shops: SpotlightShop[] }>("/api/v1/organizations/spotlight"),
    select: (r) => r.data.shops,
  });
}

/** A shop from GET /api/v1/organizations/nearby: the spotlight's fields and how far. */
export interface NearbyShop extends Omit<SpotlightShop, "newestListing"> {
  /** To its nearest live listing's pickup point or Safe Hub; null without a point. */
  distanceKm: number | null;
  newestListing: { id: string; title: string; imageUrl: string | null } | null;
}

/**
 * Market's "Verified shops near you" (1 Dec 2026): EVERY verified shop with a
 * live listing, nearest first when there is a point, by name otherwise, and
 * narrowed to one shop type when one is picked. An older server's 404 reads
 * as an empty list, so the caller falls back.
 */
export function useNearbyShops(at: { latitude: number; longitude: number } | null, businessCategory: string | undefined, enabled = true) {
  // Rounded so a phone drifting a few metres does not refetch.
  const lat = at ? Math.round(at.latitude * 1000) / 1000 : null;
  const lng = at ? Math.round(at.longitude * 1000) / 1000 : null;
  return useQuery({
    queryKey: ["shops-nearby", lat, lng, businessCategory ?? null],
    placeholderData: (previous) => previous,
    queryFn: async () => {
      const p = new URLSearchParams();
      if (lat !== null && lng !== null) {
        p.set("lat", String(lat));
        p.set("lng", String(lng));
      }
      if (businessCategory) p.set("businessCategory", businessCategory);
      try {
        return (await apiV1<{ shops: NearbyShop[] }>(`/api/v1/organizations/nearby?${p.toString()}`)).data.shops;
      } catch {
        return [] as NearbyShop[];
      }
    },
    enabled,
    staleTime: 5 * 60_000,
  });
}
