import type { ComponentProps } from "react";
import type { Ionicons } from "@expo/vector-icons";

import type { Category } from "../api/post";

/**
 * WHAT'S INCLUDED (1 Dec 2026, server column Item.included).
 *
 * The owner ticks what comes with a listing on the Details step; the listing
 * shows it under "Comes with"; on the swap-code screen each trader ticks off
 * what the other's listing promised. Stored as the LABELS themselves (the
 * owner can type their own), so the icon is worked out here from the words.
 */

export const MAX_INCLUDED = 8;
export const MAX_INCLUDED_LENGTH = 32;

type IconName = ComponentProps<typeof Ionicons>["name"];

/** Suggestions per category. Perishables get their own list, whatever the category. */
const BY_CATEGORY: Partial<Record<Category, string[]>> = {
  ELECTRONICS: ["Charger", "Box", "Earphones", "Case", "Receipt", "Memory card", "SIM tool", "Manual"],
  GAMING: ["Controller", "Charger", "Cables", "Box", "Game discs", "Receipt"],
  MUSIC: ["Case", "Cables", "Charger", "Box", "Manual", "Receipt"],
  CLOTHING: ["Tags still on", "Box", "Dust bag", "Receipt"],
  BAGS: ["Dust bag", "Strap", "Tags still on", "Box", "Receipt"],
  ACCESSORIES: ["Box", "Dust bag", "Pouch", "Receipt", "Warranty card"],
  BEAUTY: ["Box", "Sealed pack", "Receipt"],
  FURNITURE: ["Chair", "Screws", "Keys", "Manual"],
  TOOLS: ["Case", "Charger", "Battery", "Bits", "Manual"],
  SPORTS: ["Bag", "Case", "Pump", "Box"],
  BIKES: ["Lock", "Lights", "Pump", "Helmet"],
  TOYS: ["Box", "Batteries", "Manual"],
  BOOKS: ["Dust jacket", "Bookmark"],
  COLLECTIBLES: ["Box", "Case", "Certificate"],
  PETS: ["Leash", "Bowl", "Cage"],
  PLANTS: ["Pot", "Saucer", "Soil"],
};
const PERISHABLE = ["Container", "Sealed pack", "Cooler or ice", "Utensils", "Expiry date on pack", "Receipt"];
const FALLBACK = ["Box", "Case", "Receipt", "Manual"];

export function includedSuggestions(category: Category | null, perishable: boolean): string[] {
  if (perishable) return PERISHABLE;
  return (category && BY_CATEGORY[category]) || FALLBACK;
}

/**
 * The icon for a label, from its words. First match wins, so the more specific
 * words come first ("cooler" before "case"). Nothing matched: a plain tick,
 * never a wrong picture.
 */
const ICON_RULES: [RegExp, IconName][] = [
  [/charg|adapter|plug|power/i, "flash-outline"],
  [/batter/i, "battery-charging-outline"],
  [/ear ?phone|headphone|headset|earbud|airpod/i, "headset-outline"],
  [/controller|joystick|gamepad/i, "game-controller-outline"],
  [/disc|\bcd\b|dvd|game/i, "disc-outline"],
  [/cooler|ice|frozen/i, "snow-outline"],
  [/expir|best before|date/i, "calendar-outline"],
  [/receipt|invoice/i, "receipt-outline"],
  [/warrant|certificate|guarantee/i, "shield-checkmark-outline"],
  [/manual|guide|instruction|papers?/i, "document-text-outline"],
  [/memory|sd card|chip/i, "hardware-chip-outline"],
  [/sim/i, "key-outline"],
  [/key|lock/i, "key-outline"],
  [/tag/i, "pricetag-outline"],
  [/utensil|spoon|fork|cutlery|plate|chopstick/i, "restaurant-outline"],
  [/container|tupper|jar|bowl|pot\b|saucer/i, "archive-outline"],
  [/seal|pack|box/i, "cube-outline"],
  [/dust bag|pouch|bag/i, "bag-handle-outline"],
  [/case|cover|sleeve/i, "phone-portrait-outline"],
  [/cable|wire|cord|strap|leash/i, "git-commit-outline"],
  [/screw|bit|tool|pump/i, "construct-outline"],
  [/shirt|cloth/i, "shirt-outline"],
];

export function includedIcon(label: string): IconName {
  for (const [re, icon] of ICON_RULES) if (re.test(label)) return icon;
  return "checkmark-circle-outline";
}

/** Trimmed, one space between words, no repeats (case ignored), capped. Mirrors the server. */
export function cleanIncluded(list: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const label = raw.replace(/\s+/g, " ").trim().slice(0, MAX_INCLUDED_LENGTH);
    const key = label.toLowerCase();
    if (!label || seen.has(key)) continue;
    seen.add(key);
    out.push(label);
    if (out.length === MAX_INCLUDED) break;
  }
  return out;
}
