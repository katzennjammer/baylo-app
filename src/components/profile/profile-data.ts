import type { ProfileReview } from "../../api/reviews";
import type { Item, LiveOffer } from "../../api/types";
import { bracketOf } from "../../lib/brackets";
import type { RdChipSpec } from "./RdProfile";

/** "Rising Trader" → "Rising trader", as the boards write it. */
export function tierLabel(tier: string | null | undefined): string | null {
  if (!tier) return null;
  const t = tier.trim();
  return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
}

/** The first part of a place: "Mactan" from "Mactan, Lapu-Lapu City". */
export function shortPlace(location: string | null | undefined): string | null {
  const first = location?.split(",")[0]?.trim();
  return first ? first : null;
}

/** "B2", or null for a listing that was never valued. */
export function bracketTag(valueLeaves: number | null): string | null {
  return valueLeaves === null ? null : `B${bracketOf(valueLeaves)}`;
}

/**
 * Chips under someone's name (board 7). Since 30 Nov 2026 (design C2 + R2)
 * ID verified is the blue check's note and the tier is the ribbon on the
 * photo, so only points (your own) and the place are chips.
 */
export function personChips(p: { idVerified: boolean; tier: string | null; location: string | null; points?: number | null }): RdChipSpec[] {
  const chips: RdChipSpec[] = [];
  if (p.points !== undefined && p.points !== null) chips.push({ key: "points", label: `${p.points.toLocaleString()} points`, gold: true });
  const place = p.points === undefined ? shortPlace(p.location) : null;
  if (place) chips.push({ key: "place", label: place, icon: "pin" });
  return chips;
}

/** A shop's chips (board 7b). A verified shop was checked against its DTI papers. */
export function shopChips(org: { verified: boolean }, location: string | null): RdChipSpec[] {
  const chips: RdChipSpec[] = [];
  if (org.verified) {
    chips.push({ key: "dti", label: "DTI verified", icon: "check" });
    chips.push({ key: "shop", label: "Verified shop", icon: "check" });
  }
  const place = location?.trim();
  if (place) chips.push({ key: "place", label: place, icon: "pin" });
  return chips;
}

/** PENDING offers you received, counted per listing. */
export function offersPerItem(offers: LiveOffer[] | undefined): Map<string, number> {
  const m = new Map<string, number>();
  for (const o of offers ?? []) {
    if (o.direction !== "received" || o.status !== "PENDING") continue;
    m.set(o.post.id, (m.get(o.post.id) ?? 0) + 1);
  }
  return m;
}

/** The tag on one of YOUR tiles (board 8): offers, "B2 · Live", "Traded"... */
export function ownTileLabel(item: Item, offers: number): { label: string | null; yellow?: boolean; dim?: boolean } {
  if (item.hiddenByModerator) return { label: "Hidden", dim: true };
  if (item.status === "AVAILABLE" && offers > 0) return { label: `${offers} ${offers === 1 ? "offer" : "offers"}`, yellow: true };
  if (item.status === "AVAILABLE") {
    const b = bracketTag(item.valueLeaves);
    return { label: b ? `${b} · Live` : "Live" };
  }
  if (item.status === "IN_TRADE") return { label: "In a trade" };
  if (item.status === "PENDING_REVIEW") return { label: "In review" };
  if (item.status === "VALUE_REJECTED") return { label: "Not approved", dim: true };
  if (item.status === "TRADED") return { label: "Traded", dim: true };
  if (item.status === "OWNED") return { label: "Got in a trade" };
  if (item.status === "EXPIRED") return { label: "Expired", dim: true };
  return { label: bracketTag(item.valueLeaves) };
}

/** How many reviews gave 1..5 stars, from the ones loaded. Index 0 is 1 star. */
export function starCounts(reviews: ProfileReview[], all?: Record<"1" | "2" | "3" | "4" | "5", number>): number[] {
  // The server's count over every review when it sends one (30 Nov 2026);
  // otherwise the reviews loaded so far.
  if (all) return [all["1"], all["2"], all["3"], all["4"], all["5"]];
  const c = [0, 0, 0, 0, 0];
  for (const r of reviews) {
    const i = Math.min(5, Math.max(1, Math.round(r.rating))) - 1;
    c[i]! += 1;
  }
  return c;
}
