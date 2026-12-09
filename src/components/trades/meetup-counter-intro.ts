import * as SecureStore from "expo-secure-store";

import { currentSession } from "../../api/client";
import { showDialog } from "../dialog";

const KEY_PREFIX = "baylo.meetupCounterIntro.";
const seenThisProcess = new Set<string>();
const checking = new Set<string>();

function keyFor(userId: string): string {
  return KEY_PREFIX + userId.replace(/[^A-Za-z0-9._-]/g, "_");
}

function showIntro(onContinue: () => void) {
  showDialog(
    "Before you suggest another",
    "You each get 3 counters when responding to the other trader’s plan. Changing your own unanswered suggestion, or picking a new time after the old one passed, doesn’t count. After 3 counters you get one last suggestion, at the fairest hub Baylo picks for you both. After that you can only agree, or cancel for free.",
    [
      { text: "Not now", style: "cancel" },
      { text: "Continue", onPress: onContinue },
    ],
    { pose: "search" },
  );
}

export function showMeetupCounterIntro(onContinue: () => void) {
  const userId = currentSession()?.user.id;
  if (!userId) {
    showIntro(onContinue);
    return;
  }

  if (seenThisProcess.has(userId)) {
    onContinue();
    return;
  }
  if (checking.has(userId)) return;

  checking.add(userId);
  void SecureStore.getItemAsync(keyFor(userId)).then(
    (seen) => {
      checking.delete(userId);
      if (seen === "1") {
        seenThisProcess.add(userId);
        onContinue();
        return;
      }

      seenThisProcess.add(userId);
      void SecureStore.setItemAsync(keyFor(userId), "1").catch((error: unknown) => {
        console.warn("[meetup] could not save counter intro seen state:", error);
      });
      showIntro(onContinue);
    },
    (error: unknown) => {
      checking.delete(userId);
      console.warn("[meetup] could not read counter intro seen state:", error);
      seenThisProcess.add(userId);
      showIntro(onContinue);
    },
  );
}
