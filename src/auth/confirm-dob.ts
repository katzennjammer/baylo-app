import { showDialog } from "../components/dialog";
import { formatLongDate, type DateParts } from "../lib/dob";

/**
 * Asks before a date of birth is saved (12 Dec 2026). The server writes it
 * once and no screen edits it afterwards, so a mis-picked day or year would
 * leave the account unable to match its own ID. Shared by the create-account
 * form and the Google date-of-birth step.
 */
export function confirmDateOfBirth(dob: DateParts, onYes: () => void) {
  showDialog(
    "Is this your date of birth?",
    `${formatLongDate(dob)}\n\nYou can't change it later.`,
    [{ text: "Edit", style: "cancel" }, { text: "Yes, that's correct", onPress: onYes }],
  );
}
