import type { Category } from "../api/post";

/**
 * What the server will write as the description of a standard listing when
 * the box is left blank or holds only a few words (2 Dec 2026).
 *
 * A MIRROR of `describeListing()` in the API's src/lib/auto-description.ts,
 * used only so the review step can show the description before posting. The
 * server writes the real one; if the two ever differ, the listing page shows
 * the server's. Keep the wording in step with that file.
 */

export const SHORT_DESCRIPTION = 20;

const CONDITION_LINE: Record<string, string> = {
  NEW: "Brand new and unused.",
  LIKE_NEW: "Like new: used only a few times, with no visible wear.",
  GOOD: "In good condition, with light signs of use. Works as it should.",
  FAIR: "In fair condition: it shows wear, but it is fully usable.",
  POOR: "In poor condition: heavy wear or damage. Best for parts or repair.",
};

const sentence = (s: string) => {
  const t = s.trim();
  return /[.!?]$/.test(t) ? t : `${t}.`;
};

export function previewDescription(input: {
  title: string;
  description: string;
  category: Category | null;
  condition: string;
  valueLeaves: number | null;
  included: readonly string[];
  wanted: string;
}): string {
  const own = input.description.trim();
  if (own.length >= SHORT_DESCRIPTION) return own;
  const title = input.title.trim() || "Your listing";
  const lines = [own ? `${sentence(title)} ${sentence(own)}` : sentence(title)];
  const cond = CONDITION_LINE[input.condition];
  if (cond) lines.push(cond);
  // Title and condition only (3 Dec 2026): the listing page shows the
  // category, bracket, "Comes with" and "Looking for" itself, and never
  // the leaves value.
  return lines.join("\n");
}

/**
 * Only the owner's own words from a listing's description (3 Dec 2026).
 *
 * The template above (and the server's `describeListing()`) adds lines that
 * the listing page already shows on its own: the category, the bracket WITH
 * its leaves value (which other people must not see), "Comes with",
 * "Looking for", the condition sentence and "Swap at a Baylo Safe Hub."
 * Listings posted before the template was trimmed still carry them, so the
 * page strips them when it shows the text. What is left is what the owner
 * typed; "" when that is nothing but the title.
 */
const TEMPLATE_LINES = [/^Category:/i, /^Bracket \d+ on Baylo/i, /^Comes with:/i, /^Looking for:/i, /^Swap at a Baylo Safe Hub\.?$/i];
const CONDITION_SENTENCES = new Set(Object.values(CONDITION_LINE));

export function ownerWords(description: string, title: string): string {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const kept = description
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !TEMPLATE_LINES.some((re) => re.test(l)) && !CONDITION_SENTENCES.has(l));
  const text = kept.join("\n").trim();
  return norm(text) === norm(title) || norm(text) === "" ? "" : text;
}
