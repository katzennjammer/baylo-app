import * as Location from "expo-location";
import { useEffect, useState } from "react";

import type { Item } from "../api/types";
import { distanceKm } from "./hub-distance";
import { listingArea } from "./listing-area";

/**
 * "2 km" on listing cards (design gap, Phase 2/5 boards 2, 2e, A7), worked out
 * ON THE PHONE (30 Nov 2026). No server change.
 *
 * ── WHERE THE LISTING IS ────────────────────────────────────────────────────
 *
 *   1. The nearest of its hubs, when the endpoint loaded them (the listing
 *      page does; /browse and /home send null).
 *   2. Its pickup point. The public wire carries it rounded to ~1 km unless
 *      you are the owner or the accepted trader, which is why the label below
 *      is never finer than a whole kilometre: a finer number against the
 *      rounded point would claim a precision nobody has.
 *   3. Nothing: the card shows the place name alone, as before.
 *
 * ── WHERE YOU ARE ───────────────────────────────────────────────────────────
 *
 * Passive, like useLastKnownLocation: only with location permission ALREADY
 * granted, only a recent fix, never a prompt. One lookup for the whole app,
 * shared by every tile, so a grid of forty cards asks once, not forty times.
 */

type Point = { latitude: number; longitude: number };

let here: Point | null = null;
let lookedUpAt = 0;
let inFlight: Promise<void> | null = null;
const listeners = new Set<(p: Point | null) => void>();

/** A fix older than this is looked up again the next time a card mounts. */
const STALE_MS = 10 * 60 * 1000;

function lookUp(): void {
  if (inFlight || Date.now() - lookedUpAt < STALE_MS) return;
  inFlight = (async () => {
    try {
      const permission = await Location.getForegroundPermissionsAsync();
      if (!permission.granted) return;
      const last = await Location.getLastKnownPositionAsync({ maxAge: 30 * 60 * 1000, requiredAccuracy: 3000 });
      if (last) {
        here = { latitude: last.coords.latitude, longitude: last.coords.longitude };
        listeners.forEach((l) => l(here));
      }
    } catch {
      // No position. Every card is complete without one.
    } finally {
      lookedUpAt = Date.now();
      inFlight = null;
    }
  })();
}

/** Where the phone is, shared across the app. Null until (unless) known. */
export function useHere(): Point | null {
  const [point, setPoint] = useState<Point | null>(here);
  useEffect(() => {
    listeners.add(setPoint);
    lookUp();
    return () => {
      listeners.delete(setPoint);
    };
  }, []);
  return point;
}

/** Km from `from` to the listing, or null when the listing has no known place. */
export function kmToListing(from: Point, item: Pick<Item, "safeZones" | "pickup">): number | null {
  const hubs = item.safeZones?.filter((h) => h.isActive) ?? [];
  if (hubs.length > 0) {
    return Math.min(...hubs.map((h) => distanceKm(from.latitude, from.longitude, h)));
  }
  if (item.pickup) {
    return distanceKm(from.latitude, from.longitude, {
      latitude: item.pickup.lat,
      longitude: item.pickup.lng,
    } as Parameters<typeof distanceKm>[2]);
  }
  return null;
}

/** Whole kilometres, never finer: "Under 1 km", "2 km", "35 km". */
export function formatListingKm(km: number): string {
  if (km < 1) return "Under 1 km";
  return `${Math.round(km)} km`;
}

/** "2 km" for this listing, or null. */
export function useListingKm(item: Pick<Item, "safeZones" | "pickup">): string | null {
  const from = useHere();
  if (!from) return null;
  const km = kmToListing(from, item);
  // Past 100 km it is another island; the place name says more than a number.
  return km === null || km > 100 ? null : formatListingKm(km);
}

/** "Lapu-Lapu · 2 km", "Lapu-Lapu", "2 km", or null. What the cards show. */
export function useListingPlace(item: Pick<Item, "safeZones" | "pickup" | "owner">): string | null {
  const area = listingArea(item);
  const km = useListingKm(item);
  return [area, km].filter(Boolean).join(" · ") || null;
}
