import { CATEGORY_LABELS, type Category } from "../api/post";
import { bracketOf } from "../lib/brackets";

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
  const facts = [`Category: ${input.category ? CATEGORY_LABELS[input.category] : CATEGORY_LABELS.OTHER}.`];
  if (input.valueLeaves != null && input.valueLeaves > 0) {
    facts.push(`Bracket ${bracketOf(input.valueLeaves)} on Baylo (${input.valueLeaves.toLocaleString("en-US")} leaves).`);
  }
  lines.push(facts.join(" "));
  if (input.included.length > 0) lines.push(`Comes with: ${input.included.join(", ")}.`);
  const wants = input.wanted.trim();
  if (wants) lines.push(`Looking for: ${wants.replace(/[.\s]+$/, "")}.`);
  lines.push("Swap at a Baylo Safe Hub.");
  return lines.join("\n");
}
