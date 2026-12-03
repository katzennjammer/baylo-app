import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";

import { ApiError, verifyEmailToken } from "../src/api/client";
import { useSession } from "../src/auth/session";
import { MINT, PAPER, PAPER_INK2, PaperDots, PaperNote, Stamp, StickerBadge, Ticket } from "../src/components/paper-kit";
import { MASCOT } from "../src/media/mascots";
import { rd, rf } from "../src/theme/redesign";

/**
 * Where a verification link lands when it opens the app.
 *
 * `baylo://verify?token=…`, or `https://<host>/verify?token=…` once Android App
 * Links are configured (see README). The token is POSTed to
 * /api/auth/verify-email, which is the same code path the emailed link's GET
 * uses — one place where a token is validated and spent, two transports.
 *
 * OUTSIDE BOTH ROUTE GROUPS, deliberately. (auth) redirects away when a session
 * exists and (app) redirects away when one does not, and this screen has to
 * work in both states: the link is opened by a signed-out tester on a fresh
 * install just as often as by someone already signed in. A route at the top
 * level is subject to neither guard.
 *
 * The redemption runs whether or not anyone is signed in, because the token IS
 * the credential — it identifies the account by itself. Being signed in only
 * changes where "Continue" goes afterwards.
 *
 * IT IS SAFE THAT THIS MIGHT RUN TWICE. `consumeVerificationToken()` deletes
 * the row conditionally and only the caller whose delete reported one row
 * proceeds, and `markVerified()` credits nothing on an account already
 * verified. A second redemption of the same token answers "invalid", and this
 * screen says so plainly rather than pretending — a user who taps the link
 * twice has, in fact, already verified.
 */
export default function VerifyScreen() {
  const { session } = useSession();
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ token?: string }>();
  const token = typeof params.token === "string" ? params.token.trim() : "";

  const [state, setState] = useState<
    | { status: "working" }
    | { status: "done"; alreadyVerified: boolean; leaves: number }
    | { status: "failed"; message: string }
  >({ status: "working" });

  useEffect(() => {
    if (!token) {
      setState({
        status: "failed",
        message: "That link had no verification token in it. Open the link from the email again.",
      });
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const result = await verifyEmailToken(token);
        if (cancelled) return;
        // The cached home payload still says isVerified: false, and Home's
        // reminder bar reads that. Drop it so the next paint agrees with the
        // server — otherwise "Continue to Baylo" lands on a screen still asking
        // the user to do the thing they just did.
        void qc.invalidateQueries({ queryKey: ["home"] });
        setState({
          status: "done",
          alreadyVerified: result.alreadyVerified,
          leaves: result.leavesAwarded,
        });
      } catch (err) {
        if (cancelled) return;
        setState({
          status: "failed",
          message:
            err instanceof ApiError
              ? err.message
              : "Could not reach the server to check that link.",
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [token, qc]);

  // Signed in → the app. Signed out → sign in, which is the only useful place
  // to be: verification does not create a session, it only marks an account.
  const onContinue = () => router.replace(session ? "/(app)" : "/(auth)/login");
  const continueLabel = session ? "Continue to Baylo" : "Sign in";

  const done = state.status === "done";
  const failed = state.status === "failed";
  const title =
    state.status === "working"
      ? "Checking your link…"
      : done
        ? state.alreadyVerified
          ? "Already verified"
          : "You're verified"
        : "That link did not work";
  const sub =
    state.status === "working"
      ? "One moment."
      : done
        ? state.alreadyVerified
          ? "This account was already confirmed, so nothing was credited twice."
          : "Your email address is confirmed."
        : "Links expire after 24 hours and can be used once. Sign in and ask for a new one from your profile.";

  // Style C (john, 2 Dec 2026): Chiggy celebrating on a mint badge with a
  // VERIFIED stamp, on the dotted paper.
  return (
    <View style={{ flex: 1, backgroundColor: PAPER }}>
      <PaperDots />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 40, paddingHorizontal: 22, paddingBottom: insets.bottom + 24 }}>
        <StickerBadge
          source={failed ? MASCOT.worry : MASCOT.celebrate}
          size={190}
          color={failed ? "#f3c9bf" : MINT}
          extra={
            done ? (
              <View style={{ position: "absolute", left: 0, right: 0, bottom: -6, alignItems: "center" }}>
                <Stamp label="VERIFIED" color={rd.green} size={16} />
              </View>
            ) : null
          }
        />
        <Text style={{ fontFamily: rf.display, fontSize: 26, color: rd.ink, textAlign: "center", marginTop: 22 }}>{title}</Text>
        <Text style={{ fontFamily: rf.regular, fontSize: 14, lineHeight: 20, color: PAPER_INK2, textAlign: "center", marginTop: 6 }}>{sub}</Text>

        {done && state.leaves > 0 ? (
          <PaperNote style={{ marginTop: 16 }}>
            <Text style={{ fontFamily: rf.regular, fontSize: 13, lineHeight: 19, color: rd.ink, textAlign: "center" }}>
              <Text style={{ fontFamily: rf.bold }}>{state.leaves} points</Text> credited to your balance.
            </Text>
          </PaperNote>
        ) : null}
        {failed ? (
          <PaperNote style={{ marginTop: 16 }} color="#fbece8">
            <Text style={{ fontFamily: rf.medium, fontSize: 13, lineHeight: 19, color: rd.red, textAlign: "center" }}>{state.message}</Text>
          </PaperNote>
        ) : null}

        <View style={{ flexGrow: 1, minHeight: 32 }} />
        {state.status === "working" ? null : <Ticket label={continueLabel} onPress={onContinue} />}
      </ScrollView>
    </View>
  );
}
