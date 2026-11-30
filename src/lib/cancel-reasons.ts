import { showDialog } from "../components/dialog";

/**
 * Called-off reasons (1 Dec 2026). The server stores the code
 * (Trade.cancelReason) and who called it off; the words are decided here,
 * from the reader's side.
 */
export type CancelReason = "NO_SHOW" | "CHANGED_MIND" | "NOT_AS_DESCRIBED" | "NO_MEETUP" | "TRADED_ELSEWHERE" | "OTHER";

/** The choices, as the person calling it off reads them. */
const CHOICES: { code: CancelReason; label: (partner: string) => string }[] = [
  { code: "NO_SHOW", label: (p) => `${p} didn't show up` },
  { code: "NOT_AS_DESCRIBED", label: () => "The item wasn't as described" },
  { code: "NO_MEETUP", label: () => "We couldn't agree on a meetup" },
  { code: "CHANGED_MIND", label: () => "I changed my mind" },
  { code: "TRADED_ELSEWHERE", label: () => "I traded with someone else" },
  { code: "OTHER", label: () => "Something else" },
];

/**
 * Asks why, after the person has already confirmed calling it off. Resolves
 * the code, or null for "Skip"; the cancel goes ahead either way.
 */
export function askCancelReason(partnerFirst: string): Promise<CancelReason | null> {
  return new Promise((resolve) =>
    showDialog(
      "Why are you calling it off?",
      `${partnerFirst} will see the reason on the trade.`,
      [
        ...CHOICES.map((c) => ({ text: c.label(partnerFirst), onPress: () => resolve(c.code) })),
        { text: "Skip", style: "cancel" as const, onPress: () => resolve(null) },
      ],
      { pose: "worry" },
    ),
  );
}

/**
 * One line for an ended trade: "Paul didn't show up", "You changed your mind",
 * "Kim says you didn't show up". Null when no reason was recorded.
 */
export function cancelReasonLine(reason: string | null | undefined, byMe: boolean | null | undefined, partnerFirst: string): string | null {
  if (!reason || byMe === null || byMe === undefined) return null;
  const me = byMe;
  switch (reason) {
    case "NO_SHOW":
      return me ? `${partnerFirst} didn't show up` : `${partnerFirst} says you didn't show up`;
    case "NOT_AS_DESCRIBED":
      return me ? "The item wasn't as described" : `${partnerFirst} says the item wasn't as described`;
    case "NO_MEETUP":
      return "Couldn't agree on a meetup";
    case "CHANGED_MIND":
      return me ? "You changed your mind" : `${partnerFirst} changed their mind`;
    case "TRADED_ELSEWHERE":
      return me ? "You traded with someone else" : `${partnerFirst} traded with someone else`;
    case "OTHER":
      return me ? "You called it off" : `${partnerFirst} called it off`;
    default:
      return null;
  }
}
