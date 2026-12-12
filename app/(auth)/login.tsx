import { useCallback, useEffect, useRef, useState } from "react";
import { Text, TextInput, View, useWindowDimensions } from "react-native";
import { router, useFocusEffect } from "expo-router";

import {
  ApiError,
  requestPasswordReset,
  submitDateOfBirth,
  type GoogleExchange,
} from "../../src/api/client";
import { getApiBase } from "../../src/api/config";
import { useGoogleSignIn } from "../../src/auth/google";
import { takeGoogleRequest } from "../../src/auth/google-handoff";
import {
  BOARD_SHEET,
  BoardBand,
  BoardBanner,
  BoardCard,
  BoardDivider,
  BoardGoogle,
  BoardHero,
  BoardInput,
  BoardLink,
  BoardPrimary,
  boardBand,
} from "../../src/components/auth-board";
import { rd, rf } from "../../src/theme/redesign";
import { CHIGGY, PAPER } from "../../src/components/paper-kit";
import { IntroPages, introPagesNeeded } from "../../src/components/intro-pages";
import { useSession } from "../../src/auth/session";
import { UnderAgeSheet } from "../../src/components/auth-under-age";
import { SuspendedSheet } from "../../src/components/auth-suspended";
import { suspensionFrom, type SuspensionNotice } from "../../src/lib/suspension";
import { AccountTypeStep, type AccountType } from "../../src/components/auth-account-type";
import { OrgDetailsStep } from "../../src/components/auth-org-details";
import {
  AuthScreen,
  BandBackButton,
  BandEyebrow,
  BandRow,
  Banner,
  Body,
  DateRow,
  Declaration,
  DevChip,
  GoogleAccountCard,
  Headline,
  PrimaryButton,
  TextButton,
  Wordmark,
  bandHeight,
  gap,
} from "../../src/components/auth-sheet";
import { isAdult, isoDate, type DateParts } from "../../src/lib/dob";
import { confirmDateOfBirth } from "../../src/auth/confirm-dob";

/**
 * Sign in, and the three screens that hang off it.
 *
 * ── ONE ROUTE, FOUR STATES, AND WHY THEY ARE NOT FOUR ROUTES ────────────────
 *
 *   choose    the entry screen — Google, or email
 *   email     email and password
 *   dob       the date of birth a Google account still owes
 *   rejected  under 18
 *
 * `dob` and `rejected` are the reason. Both are reached holding a token pair
 * that has deliberately NOT been installed, and a pair in component state does
 * not survive a route change: pushing a route would mean either putting an
 * access token in a URL parameter or hoisting it into a module singleton, and
 * both are worse than a switch statement. `choose` and `email` then join them
 * because splitting two of four across a route boundary buys nothing.
 *
 * ── THERE IS NO NAVIGATION CALL AFTER A SUCCESSFUL SIGN-IN ──────────────────
 *
 * signIn() writes the session, the module publishes the change, and the (auth)
 * guard one level up sees a session and redirects. Routing from here as well
 * would mean two things deciding where the user goes, and they would disagree
 * the first time a token turned out to be unusable. Every path out of this file
 * ends the same way, through the same guard — the Google exchange included.
 */

/**
 * ── A NEW GOOGLE ACCOUNT CHOOSES ITS TYPE TOO (30 Sep 2026) ─────────────────
 *
 * Email signup starts with "Trader or MSME?" (register.tsx). Google signup used
 * to skip straight to the date of birth, and nothing else in the app creates an
 * organisation, so an account made with Google could never become a shop. A
 * Google account that still owes a date of birth is a new one, so it now walks
 * the same steps: account type → date of birth → (MSME) business details, with
 * the pair HELD, not installed, until the last step — the same reason the
 * register flow holds it: installing it trips the (auth) guard mid-signup.
 *
 * "Decide later" and "Do this later" leave an ordinary account, exactly as in
 * email signup. A returning Google user owes nothing and sees none of this.
 */
type Mode = "choose" | "email" | "account-type" | "dob" | "org-details" | "rejected" | "suspended";

export default function LoginScreen() {
  const { adoptSession } = useSession();
  const [mode, setMode] = useState<Mode>("choose");
  /** The three intro pages, once, before sign in (style C, 2 Dec 2026). Null while the record is read. */
  const [intro, setIntro] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    void introPagesNeeded().then((needed) => {
      if (alive) setIntro(needed);
    });
    return () => {
      alive = false;
    };
  }, []);

  /** The Google pair being held while the signup steps are on screen. */
  const [pending, setPending] = useState<GoogleExchange | null>(null);
  /** The date that was refused, so the rejection screen can show its working. */
  const [refused, setRefused] = useState<DateParts | null>(null);
  /** Trader or MSME, for a NEW Google account. Null = "decide later". */
  const [accountType, setAccountType] = useState<AccountType | null>(null);
  /** What the server said when it refused a sign-in for a suspension. */
  const [suspension, setSuspension] = useState<SuspensionNotice | null>(null);

  // One handler for both ways in, so email and Google land on the same sheet.
  function showSuspended(notice: SuspensionNotice) {
    setSuspension(notice);
    setMode("suspended");
  }

  const google = useGoogleSignIn({
    onSuspended: showSuspended,
    onNeedsDateOfBirth: (exchange) => {
      setPending(exchange);
      setAccountType(null);
      setMode("account-type");
    },
  });

  function abandonGoogleSignup() {
    setPending(null);
    setRefused(null);
    setAccountType(null);
    setMode("choose");
  }

  if (mode === "choose" && intro !== false) {
    // Plain paper for the instant the record takes to read, so sign in never flashes first.
    if (intro === null) return <View style={{ flex: 1, backgroundColor: PAPER }} />;
    return <IntroPages onDone={() => setIntro(false)} />;
  }

  if (mode === "account-type" && pending) {
    return (
      <AccountTypeStep
        value={accountType}
        onChange={setAccountType}
        onContinue={() => setMode("dob")}
        onSkip={() => {
          setAccountType(null);
          setMode("dob");
        }}
        onBack={abandonGoogleSignup}
      />
    );
  }

  if (mode === "org-details" && pending) {
    const finish = () => void adoptSession(pending.session);
    return (
      <OrgDetailsStep
        // Held, not installed -- see the note above. Without it every call
        // this screen makes is unauthenticated.
        accessToken={pending.session.accessToken}
        ownerEmail={pending.session.user.email ?? undefined}
        onDone={finish}
        onSkip={finish}
      />
    );
  }

  if (mode === "rejected") {
    return (
      <UnderAgeSheet
        dob={refused}
        onCorrect={() => setMode(pending ? "dob" : "choose")}
        secondary={{
          label: pending ? "Use a different account" : "Back to sign in",
          onPress: abandonGoogleSignup,
        }}
        onBack={() => setMode(pending ? "dob" : "choose")}
      />
    );
  }

  if (mode === "dob" && pending) {
    return (
      <GoogleDateOfBirth
        pending={pending}
        // Seeded with whatever the rejection screen just refused, so "correct
        // my date of birth" comes back to a picker that still holds the wrong
        // year rather than to three empty columns.
        initialDob={refused}
        step={3}
        totalSteps={accountType === "organization" ? 4 : 3}
        onRejected={(dob) => {
          setRefused(dob);
          setMode("rejected");
        }}
        onAccepted={async () => {
          if (accountType === "organization") {
            setMode("org-details");
            return;
          }
          await adoptSession(pending.session);
        }}
        onAbandon={() => setMode("account-type")}
      />
    );
  }

  if (mode === "suspended" && suspension) {
    return <SuspendedSheet notice={suspension} onBack={() => setMode("choose")} />;
  }

  if (mode === "email") {
    return <EmailLogIn google={google} onSuspended={showSuspended} onBack={() => setMode("choose")} />;
  }

  return <ChooseHowToSignIn google={google} onEmail={() => setMode("email")} />;
}

/* ─────────────────────── 4a — the entry screen ──────────────────────── */

/**
 * The Login board (Phase 9, 30 Nov 2026): the wordmark over the sign-in video,
 * then Google (white), email (green), and "New here? / Create an account".
 *
 * The board puts "Create an account" on this screen, labelled as the new-user
 * path under its own divider, so "Continue with email" reads as log in and is
 * no longer mistaken for sign-up. Google still settles new-or-returning on the
 * server: the exchange makes an account when there is not one.
 */
function ChooseHowToSignIn({
  google,
  onEmail,
}: {
  google: ReturnType<typeof useGoogleSignIn>;
  onEmail: () => void;
}) {
  const { hydrationError } = useSession();
  const { height } = useWindowDimensions();

  // "Continue with Google" on Create account comes back here to run. See
  // src/auth/google-handoff.ts.
  const startGoogle = google.start;
  const googleReady = google.configured;
  useFocusEffect(
    useCallback(() => {
      if (takeGoogleRequest() && googleReady) startGoogle();
    }, [startGoogle, googleReady]),
  );

  // hydrationError is LAST on purpose. It explains why this screen is showing
  // at all — boot could not read the stored session — which matters right up
  // until the user tries something and not one moment after.
  //
  // unavailableReason sits between them: a greyed-out Google button cannot be
  // tapped, so without this nothing on the screen says WHY it is grey.
  const banner = google.error ?? google.unavailableReason ?? hydrationError;

  // The board's band is 470 on an 844 canvas. A shorter phone keeps the same
  // share, so the four controls below never need to scroll.
  const band = Math.min(boardBand.signIn, Math.round(height * 0.52));

  return (
    <AuthScreen
      look="board"
      scrim="board"
      band={band}
      padTop={BOARD_SHEET.padTop}
      bandContent={
        <>
          <BoardHero />
          <DevChip>{getApiBase() || "no API URL set"}</DevChip>
        </>
      }
    >
      <View style={{ gap: BOARD_SHEET.gap }}>
        <BoardGoogle onPress={google.start} busy={google.busy} disabled={!google.configured} />
        <BoardPrimary label="Continue with email" onPress={onEmail} disabled={google.busy} />
        <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", marginTop: 2 }}>
          <Text style={{ fontFamily: rf.regular, fontSize: 14, color: rd.ink }}>New here? </Text>
          <BoardLink label="Create an account" onPress={() => router.push("/(auth)/register")} disabled={google.busy} />
        </View>
        {banner ? <BoardBanner message={banner} /> : null}
        <Text style={{ fontFamily: rf.regular, fontSize: 11.5, lineHeight: 16, color: "#8a8f85", textAlign: "center", marginTop: 2 }}>
          By continuing you agree to Baylo&rsquo;s terms and trading policy. 18+ only.
        </Text>
      </View>
    </AuthScreen>
  );
}

/* ──────────────────────────── 4d — log in ───────────────────────────── */

function EmailLogIn({
  google,
  onSuspended,
  onBack,
}: {
  google: ReturnType<typeof useGoogleSignIn>;
  onSuspended: (notice: SuspensionNotice) => void;
  onBack: () => void;
}) {
  const { signIn, hydrationError } = useSession();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resetting, setResetting] = useState(false);

  const passwordRef = useRef<TextInput>(null);

  const canSubmit = email.trim().length > 0 && password.length > 0 && !busy && !google.busy;

  async function onSubmit() {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    google.reset();
    try {
      await signIn(email.trim(), password);
      // No redirect here — see the note at the top of the file.
    } catch (err) {
      // A suspension gets its own screen -- the reason, the dates and how to
      // appeal do not fit in a banner.
      const notice = suspensionFrom(err);
      if (notice) {
        onSuspended(notice);
        return;
      }
      // The server's message is shown verbatim for a reason: 401 is always the
      // deliberately vague "Invalid email or password" (telling the two apart
      // would make this endpoint an account-enumeration oracle), while 403
      // carries the real reason — suspended, or deleted — and that message is
      // the ONLY place a user is ever told which. Rewriting either one here
      // would throw away the only explanation they get.
      setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  /**
   * The reset link goes to the WEB page, and the notice says so.
   *
   * The endpoint always answers 200 whether or not the address has an account —
   * that is what stops it being an enumeration oracle — so the message here is
   * carefully phrased as "if that address has an account". Saying "sent" would
   * quietly leak the thing the 200 is protecting.
   */
  async function onForgotPassword() {
    const address = email.trim();
    if (!address) {
      setError("Type your email address first, then tap Forgot password.");
      return;
    }
    setResetting(true);
    setError(null);
    setNotice(null);
    try {
      await requestPasswordReset(address);
      setNotice(
        // Friendlier wording (18 Nov 2026), still never confirming whether the
        // address is registered.
        `Check your email. If ${address} has a Baylo account, we've sent a link to reset your password. It can take a minute, so check Spam too.`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not send the reset email.");
    } finally {
      setResetting(false);
    }
  }

  // One message, and the error outranks the notice: a failure is what the user
  // is waiting on an answer about, a success they can see.
  const banner = error ?? google.error ?? notice ?? hydrationError;

  return (
    <AuthScreen
      look="board"
      scrim="board"
      band={boardBand.logIn}
      padTop={BOARD_SHEET.padTop}
      bandContent={
        <>
          <BoardBand
            title="Welcome back"
            sub="Use the email and password you signed up with."
            onBack={onBack}
            mascot={CHIGGY.wave}
            layout="center"
          />
          <DevChip>{getApiBase() || "no API URL set"}</DevChip>
        </>
      }
    >
      <View style={{ gap: BOARD_SHEET.gap }}>
        <BoardCard>
          <BoardInput
            label="Email"
            value={email}
            onChangeText={(next) => {
              setEmail(next);
              if (error) setError(null);
            }}
            placeholder="you@example.com"
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            // Nothing typed into this screen should ever be corrected by the
            // keyboard — an autocorrected email is a login that fails for a
            // reason the user cannot see.
            autoCorrect={false}
            editable={!busy}
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
            submitBehavior="submit"
          />
          <BoardInput
            ref={passwordRef}
            label="Password"
            value={password}
            onChangeText={(next) => {
              setPassword(next);
              if (error) setError(null);
            }}
            placeholder="Your password"
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            editable={!busy}
            onSubmitEditing={onSubmit}
            returnKeyType="go"
            reveal={{ visible: showPassword, onToggle: () => setShowPassword((v) => !v) }}
          />
        </BoardCard>

        <BoardLink
          label={resetting ? "Sending…" : "Forgot password?"}
          onPress={onForgotPassword}
          disabled={resetting || busy}
          align="right"
        />

        {banner ? (
          <BoardBanner message={banner} tone={banner === notice && !error ? "success" : "error"} />
        ) : null}

        <BoardPrimary label="Log in" onPress={onSubmit} disabled={!canSubmit} busy={busy} />

        <BoardDivider label="or" />

        <BoardGoogle onPress={google.start} busy={google.busy} disabled={busy || !google.configured} />
      </View>
    </AuthScreen>
  );
}

/* ───────────────────── 4e — date of birth, after Google ─────────────── */

/**
 * The one fact a Google account cannot supply.
 *
 * The pair in `pending` is real and valid and is NOT installed — the guard in
 * (auth)/_layout would redirect the instant it were, and the user would land in
 * the app having never been asked. It is adopted at the end of a successful
 * submit and at no other point, so backing out of this screen leaves nothing
 * behind but an account with no date of birth, which is exactly the state the
 * server will ask about again next time.
 */
function GoogleDateOfBirth({
  pending,
  initialDob,
  step,
  totalSteps,
  onRejected,
  onAccepted,
  onAbandon,
}: {
  pending: GoogleExchange;
  initialDob: DateParts | null;
  /** Where this screen sits in the Google signup, for the band's counter. */
  step: number;
  totalSteps: number;
  onRejected: (dob: DateParts) => void;
  /**
   * The date was saved. The PARENT decides what comes next — the business
   * details for an MSME, or adopting the session — because this screen does
   * not know which kind of account is being made.
   */
  onAccepted: () => Promise<void> | void;
  /** Back one step (the account type). */
  onAbandon: () => void;
}) {
  const [dob, setDob] = useState<DateParts | null>(initialDob);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // `confirmed` is true only when the date-of-birth prompt below calls back
  // (`=== true`, because the button passes its press event as the argument).
  async function onSubmit(confirmed?: boolean) {
    if (busy) return;
    if (!dob) {
      setError("Pick your date of birth to continue.");
      return;
    }

    // Checked here so the refusal is instant and explicable, and checked again
    // by the server, which is the one that decides. A client-only gate is a
    // gate anybody can skip by calling the endpoint directly.
    if (!isAdult(dob)) {
      onRejected(dob);
      return;
    }

    // The date can't be changed once saved, so ask before it is.
    if (confirmed !== true) {
      confirmDateOfBirth(dob, () => void onSubmit(true));
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await submitDateOfBirth(pending.session.accessToken, isoDate(dob));
      // Only now. The parent adopts the session (or moves on to the business
      // details first); adopting before the date was accepted would leave an
      // account in exactly the state this screen exists to fix.
      await onAccepted();
    } catch (err) {
      if (err instanceof ApiError && err.code === "UNDER_18") {
        onRejected(dob);
        return;
      }
      setError(err instanceof ApiError ? err.message : "Could not save that. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthScreen
      scrim="googleDob"
      band={bandHeight.googleDob}
      bandContent={
        <>
          <BandRow leading={<BandBackButton onPress={onAbandon} label="Back to account type" />}>
            <Wordmark />
          </BandRow>
          <BandEyebrow>{`Step ${step} of ${totalSteps}`}</BandEyebrow>
          <GoogleAccountCard
            name={pending.session.user.name}
            email={pending.session.user.email}
            avatarUrl={pending.session.user.image}
          />
        </>
      }
    >
      <Headline variant="googleDob">Your date of birth</Headline>

      <View style={{ height: gap.headlineToBody }} />
      <Body>
        Baylo is 18+. We use this to check your age once — it is never shown on your profile.
      </Body>

      <View style={{ height: gap.bodyToControl.googleDob }} />
      <DateRow
        value={dob}
        onChange={(next) => {
          setDob(next);
          if (error) setError(null);
        }}
        disabled={busy}
      />

      <View style={{ height: gap.inputsToDeclarationGoogleDob }} />
      <Declaration>
        You must be 18 or older to trade on Baylo. We check this against the date you enter, and you can't change it later.
      </Declaration>

      {error ? (
        <View style={{ marginTop: gap.inputsToDeclaration }}>
          <Banner message={error} />
        </View>
      ) : null}

      <View style={{ height: gap.declarationToPrimaryGoogleDob }} />
      <PrimaryButton label="Continue" onPress={onSubmit} busy={busy} />

      <View style={{ height: gap.primaryToTextButton }} />
      <TextButton
        label="Use a different account"
        size="footer"
        onPress={onAbandon}
        disabled={busy}
        align="center"
      />
    </AuthScreen>
  );
}
