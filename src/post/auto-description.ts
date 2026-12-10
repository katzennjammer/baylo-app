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

const joinAnd = (xs: string[]) =>
  xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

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
  /**
   * The description is still the one the photo detection wrote (10 Dec
   * 2026). It describes the item, not the swap, so the condition, "comes
   * with" and wants sentences follow it instead of being dropped.
   */
  fromPhoto?: boolean;
}): string {
  const own = input.description.trim();
  if (own.length >= SHORT_DESCRIPTION && !(input.fromPhoto && own)) return own;
  const title = input.title.trim() || "Your listing";
  const lines = [input.fromPhoto && own ? sentence(own) : own ? `${sentence(title)} ${sentence(own)}` : sentence(title)];
  const cond = CONDITION_LINE[input.condition];
  if (cond) lines.push(cond);
  // Plain sentences, as the server writes them (3 Dec 2026): no category
  // label, no bracket, never the leaves value, no Safe Hub line.
  const included = input.included.map((x) => x.trim()).filter(Boolean);
  if (included.length > 0) lines.push(`Comes with ${joinAnd(included)}.`);
  const wants = input.wanted.trim().replace(/[.\s]+$/, "");
  if (wants) lines.push(`Open to ${wants} in exchange.`);
  return lines.join("\n");
}

/**
 * The description as the listing page shows it (3 Dec 2026).
 *
 * Listings posted before the template was rewritten carry lines the page
 * must not show: "Category: …. Bracket N on Baylo (N leaves)." gives away
 * the leaves value, and "Comes with: …", "Looking for: …" and "Swap at a
 * Baylo Safe Hub." repeat the chips and the map in list form. Those lines
 * are dropped; everything else, the owner's words and the plain sentences,
 * is kept. "" when what is left is only the title.
 */
const OLD_TEMPLATE_LINES = [/^Category:/i, /^Bracket \d+ on Baylo/i, /^Comes with:/i, /^Looking for:/i, /^Swap at a Baylo Safe Hub\.?$/i];

export function aboutText(description: string, title: string): string {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const text = description
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !OLD_TEMPLATE_LINES.some((re) => re.test(l)))
    .join("\n")
    .trim();
  return norm(text) === norm(title) ? "" : text;
}
