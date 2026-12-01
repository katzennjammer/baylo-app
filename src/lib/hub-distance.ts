import * as Location from "expo-location";
import { useEffect, useState } from "react";

import type { SafeZoneHub } from "../api/types";

/** Great-circle distance from a point to a hub, in km. */
export function distanceKm(latitude: number, longitude: number, hub: SafeZoneHub): number {
  const earthRadiusKm = 6371;
  const latDelta = ((hub.latitude - latitude) * Math.PI) / 180;
  const lngDelta = ((hub.longitude - longitude) * Math.PI) / 180;
  const originLatitude = (latitude * Math.PI) / 180;
  const hubLatitude = (hub.latitude * Math.PI) / 180;
  const a =
    Math.sin(latDelta / 2) ** 2 +
    Math.sin(lngDelta / 2) ** 2 * Math.cos(originLatitude) * Math.cos(hubLatitude);
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** `1.2 km`, `14 km`, or `Nearby` under 100 m. */
export function formatDistanceKm(km: number): string {
  if (km < 0.1) return "Nearby";
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

/**
 * The phone's last known position — PASSIVE: only when location permission is
 * already granted, only a fix from the last 15 minutes within 2 km, never a
 * prompt and never a wait on a fresh fix. Null otherwise, and the caller is
 * expected to be complete without it. The marketplace map owns the full
 * lookup (and its permission prompt).
 */
export function useLastKnownLocation(): { latitude: number; longitude: number } | null {
  const [location, setLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (!permission.granted) return;
        const last = await Location.getLastKnownPositionAsync({ maxAge: 15 * 60 * 1000, requiredAccuracy: 2000 });
        if (last && !cancelled) setLocation({ latitude: last.coords.latitude, longitude: last.coords.longitude });
      } catch {
        // No position. Nothing that reads this needs one.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return location;
}

/**
 * How close counts as "arriving" for the automatic "Are you at the hub?"
 * question (29 Nov 2026). 1 km, not the 300 m the Show-code hint uses: GPS
 * inside a mall is often hundreds of metres off, and the question should be
 * waiting when you step out of the jeepney or the car park, not after you
 * have found the spot. It only ASKS; "I'm here" is still the person's tap.
 */
export const AUTO_ASK_KM = 1;

/**
 * Watches the phone's position while `enabled`, and returns the distance in
 * km the first time it is within `AUTO_ASK_KM` of `hub` (null until then).
 *
 * FOREGROUND AND PASSIVE: only when location permission is ALREADY granted —
 * it never prompts, so the in-context ask in ensureLocation stays the only
 * one — and only while the screen that uses it is mounted. Balanced accuracy,
 * every 50 m or 15 s, so an open trade screen does not drain the battery.
 */
export function useNearHub(hub: SafeZoneHub | null, enabled: boolean): number | null {
  const [nearKm, setNearKm] = useState<number | null>(null);
  const lat = hub?.latitude;
  const lng = hub?.longitude;
  useEffect(() => {
    setNearKm(null);
    if (!enabled || lat == null || lng == null) return;
    let cancelled = false;
    let sub: Location.LocationSubscription | null = null;
    void (async () => {
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (!permission.granted || cancelled) return;
        const target = { latitude: lat, longitude: lng } as SafeZoneHub;
        const check = (p: Location.LocationObject) => {
          if (cancelled) return;
          const km = distanceKm(p.coords.latitude, p.coords.longitude, target);
          if (km <= AUTO_ASK_KM) {
            setNearKm(km);
            sub?.remove();
            sub = null;
          }
        };
        sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, distanceInterval: 50, timeInterval: 15_000 },
          check,
        );
        if (cancelled) sub.remove();
      } catch {
        // No position: the Show code button still works the old way.
      }
    })();
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [enabled, lat, lng]);
  return nearKm;
}
