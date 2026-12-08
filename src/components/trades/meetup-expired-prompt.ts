import { showDialog } from "../dialog";

export function showMeetupExpiredPrompt(partner: string, onReschedule: () => void) {
  showDialog(
    "Meetup time passed",
    `The planned time with ${partner} was more than a day ago. Your trade is still active. Pick a new hub and time for ${partner} to agree to; this reschedule won't use a suggestion.`,
    [
      { text: "Later", style: "cancel" },
      { text: "Reschedule", onPress: onReschedule },
    ],
    { pose: "search" },
  );
}
