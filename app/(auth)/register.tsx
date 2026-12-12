import { useRef, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { Image } from "expo-image";
import { router } from "expo-router";

import {
  ApiError,
  authenticate,
  registerAccount,
  resendVerification,
} from "../../src/api/client";
import { getApiBase } from "../../src/api/config";
import { useSession } from "../../src/auth/session";
import type { StoredSession } from "../../src/auth/storage";
import { UnderAgeSheet } from "../../src/components/auth-under-age";
import {
  AuthScreen,
  CompactHeader,
  DateOfBirthField,
  DevChip,
  gap,
  keyboardRule,
  useKeyboardState,
} from "../../src/components/auth-sheet";
import { MIN_AGE, formatLongDate, isAdult, isoDate, type DateParts } from "../../src/lib/dob";
import { confirmDateOfBirth } from "../../src/auth/confirm-dob";
import { requestGoogleFromRegister } from "../../src/auth/google-handoff";
import {
  BOARD_SHEET,
  BoardBand,
  BoardBanner,
  BoardCard,
  BoardGoogle,
  BoardInput,
  BoardLink,
  BoardNote,
  BoardPickRow,
  BoardPrimary,
  BoardSecondary,
  boardBand,
} from "../../src/components/auth-board";
import { MASCOT } from "../../src/media/mascots";
import { CHIGGY, PURPLE, PaperNote, Stamp } from "../../src/components/paper-kit";
import { AccountTypeStep } from "../../src/components/auth-account-type";
import Svg, { Path, Rect } from "react-native-svg";
import { rd, rf } from "../../src/theme/redesign";
import { openMailApp } from "../../src/lib/open-mail";
import type { AccountType } from "../../src/components/auth-account-type";
import { OrgDetailsStep } from "../../src/components/auth-org-details";
import { PasswordStrengthMeter } from "../../src/components/PasswordStrengthMeter";
import { rememberSignedUpAsOrganization } from "../../src/auth/signup-kind";

/**
 * Create an account, and the two screens that hang off it.
 *
 * ── THE SHAPE OF THIS SCREEN IS DECIDED BY TWO SERVER FACTS ─────────────────
 *
 * First, /api/auth/register returns no tokens. Registration and authentication
 * are separate on this backend, so this screen registers and then immediately
 * calls authenticate() with the credentials it already has in state — one extra
 * round trip, and no password is stored anywhere it was not already.
 *
 * Second, /api/auth/resend-verification is AUTHENTICATED. It has to be: taking
 * an email address in the body would make it an open relay for mailing
 * arbitrary addresses and an account-existence oracle at the same time. So the
 * resend button needs a session — which is why this screen holds one without
 * installing it. Installing it would trip the guard in (auth)/_layout, which
 * redirects the instant a session exists, and the user would be thrown into the
 * app mid-sentence without ever reading what the email is for. The pending pair
 * lives in state; `Continue` is what adopts it.
 *
 * Login is not gated on verification, so nothing here is a wall. Verifying
 * unlocks the welcome grant; not verifying costs only that.
 *
 * ── THE FORM'S STATE LIVES IN THE PARENT, AND THAT IS LOAD-BEARING ──────────
 *
 * An under-18 date of birth swaps the form out for the rejection screen, and
 * the rejection screen's primary action is "correct my date of birth" — which
 * has to come back to a form that still has the other four fields in it.
 * Holding the fields one level up is what makes that a state change rather than
 * a re-typing exercise. It is also why the rejection is checked BEFORE
 * anything is posted: nothing has been created, so there is nothing to undo.
 */

/**
 * What verifying credits, in Leaves — the figure the user will watch land.
 *
 * A SERVER FACT, NOT A DESIGN VALUE. It mirrors VERIFY_CREDIT_LEAVES in the
 * backend's task-constants.ts: the 20-Leaf signup grant PLUS the 10-Leaf
 * VERIFY_ACCOUNT task, which `markVerified()` pays in the same call. The grant
 * alone is 20, and quoting 20 here while the balance moves by 30 is a small lie
 * in the wrong direction, so this deliberately quotes the total. A screen that
 * promises a different number than the API pays is a bug no amount of visual
 * polish covers; it lives here as a named constant so the next person to change
 * either half has one obvious place to look, and it should become an
 * API-supplied value the first time the two are allowed to disagree.
 */
const VERIFY_CREDIT_LEAVES = 30;

interface PendingSignup {
  email: string;
  /** A real, valid session — deliberately NOT installed. See the note above. */
  session: StoredSession | null;
  /** False when the server could not send the mail. Offer a resend at once. */
  emailSent: boolean;
}

interface FormState {
  name: string;
  email: string;
  password: string;
  confirm: string;
  dob: DateParts | null;
}

const EMPTY_FORM: FormState = { name: "", email: "", password: "", confirm: "", dob: null };

/**
 * The order of signup, and the one thing it must not break.
 *
 * ── ACCOUNT TYPE → FORM → (BUSINESS DETAILS) → CHECK YOUR EMAIL ─────────────
 *
 * The account type is asked FIRST, before any personal details, because it
 * changes the form: an organisation's form asks for the owner's name and date
 * of birth rather than a generic "Full name". Until 24 Sep 2026 it was asked
 * after the account had been created, which left the MSME owner filling in a
 * form that did not say whose details it wanted.
 *
 * The choice is plain state here until the form is submitted — nothing is
 * posted for it — so Back from the form lands on it with the answer intact,
 * and "Decide later" is simply the individual form with no choice recorded.
 *
 * ── AND NOT AS A BRANCH INSIDE RegisterForm ─────────────────────────────────
 *
 * The long note further down on "ONE TREE, NOT TWO" is the reason. The form's
 * five fields are reconciled BY POSITION, and any conditional that changes the
 * children array unmounts all five TextInputs, drops focus, closes the IME and
 * flips the layout back — forever. These are separate screens at the top of the
 * component, each returning its own tree, which is the same shape the
 * under-18 refusal and "check your email" already use and the only shape that
 * does not reintroduce that loop. The MSME relabelling inside the form changes
 * only strings, never the shape, so it is safe.
 *
 * ── EVERY EXIT AFTER THE FORM IS A VALID ACCOUNT ────────────────────────────
 *
 * The business-details step still comes after registerAccount() has
 * succeeded. Finishing it, or tapping "Do this later", lands on the same
 * "check your email" screen with the same working account; the only difference
 * an organisation makes is that an Organization row exists. Nobody can be
 * stranded with a half-made account, because the account is made before that
 * screen renders.
 */
type SignupStage =
  | { kind: "form" }
  | { kind: "org-details" }
  | { kind: "check-email" };

export default function RegisterScreen() {
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [pending, setPending] = useState<PendingSignup | null>(null);
  const [refused, setRefused] = useState<DateParts | null>(null);
  const [stage, setStage] = useState<SignupStage>({ kind: "form" });
  /**
   * Personal or Shop (MSME), from the switch at the top of the form (Phase 9,
   * 30 Nov 2026). It replaced the separate "Trader or MSME?" screen. The five
   * fields are the same for both, so switching keeps what was typed; only the
   * labels change.
   */
  const [accountType, setAccountType] = useState<AccountType>("individual");
  /** Past "What kind of account?" (style C, 2 Dec 2026: the screen is back, the switch is gone). */
  const [typed, setTyped] = useState(false);

  if (refused) {
    return (
      <UnderAgeSheet
        dob={refused}
        onCorrect={() => setRefused(null)}
        secondary={{ label: "Back to sign in", onPress: () => router.back() }}
        onBack={() => setRefused(null)}
      />
    );
  }

  if (!pending && !typed) {
    return (
      <AccountTypeStep
        value={accountType}
        onChange={setAccountType}
        onContinue={() => setTyped(true)}
        onSkip={() => {
          setAccountType("individual");
          setTyped(true);
        }}
        onBack={() => router.back()}
      />
    );
  }

  if (!pending) {
    return (
      <RegisterForm
        form={form}
        setForm={setForm}
        accountType={accountType}
        onBack={() => setTyped(false)}
        onGoogle={() => {
          requestGoogleFromRegister();
          router.back();
        }}
        onRegistered={(next) => {
          // Remembered before the business step, so "Do this later" still
          // leaves Post knowing this is an MSME. See src/auth/signup-kind.ts.
          if (accountType === "organization") void rememberSignedUpAsOrganization(next.email);
          setPending(next);
          setStage(
            accountType === "organization" ? { kind: "org-details" } : { kind: "check-email" },
          );
        }}
        onRejected={setRefused}
      />
    );
  }

  if (stage.kind === "org-details") {
    return (
      <OrgDetailsStep
        // The session is held here and NOT installed -- see the note on the
        // pending pair. Without passing it, every call this screen makes is
        // unauthenticated.
        accessToken={pending.session?.accessToken ?? null}
        ownerEmail={pending.email}
        onDone={() => setStage({ kind: "check-email" })}
        // Abandoning the details leaves an ordinary account and no
        // Organization row. Nothing to undo, because nothing was created.
        onSkip={() => setStage({ kind: "check-email" })}
      />
    );
  }

  return <CheckYourEmail state={pending} shop={accountType === "organization"} />;
}

// ── The form ─────────────────────────────────────────────────────────────────

interface FieldErrors {
  name?: string;
  email?: string;
  password?: string;
  confirm?: string;
  dateOfBirth?: string;
}

/**
 * Client-side validation, matching the server's schema rather than guessing at
 * it.
 *
 * The server is the authority — `registerSchema` in `../baylo/src/lib/
 * validation.ts` — and these rules are a copy of it, kept deliberately narrow:
 * a non-empty name up to 100 characters, something with an @ in it, eight
 * characters of password, and a real past date of birth. Validating MORE than
 * the server does is the trap. A client that insists on a symbol and a digit
 * rejects passwords the backend would have accepted, and the user has no way to
 * discover that the rule is imaginary.
 *
 * The confirm field has no server counterpart at all — the server never sees it
 * — which is exactly why it must be checked here.
 *
 * THE AGE RULE IS NOT IN HERE. It is checked at submission and answered with a
 * whole screen rather than a red line under a field, because "you are sixteen"
 * is not the same kind of problem as "that is not an email address" and putting
 * them in the same list would say that it is.
 */
function validate(input: FormState, copy: FormCopy): FieldErrors {
  const errors: FieldErrors = {};

  if (!input.name.trim()) errors.name = copy.nameMissing;
  else if (input.name.trim().length > 100) errors.name = "That name is too long (100 max).";

  // Loose on purpose. The server's zod `.email()` is the real check, and a
  // stricter regex here would reject valid addresses nobody can then explain.
  if (!input.email.trim()) errors.email = "Enter your email.";
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim()))
    errors.email = "That does not look like an email address.";

  if (input.password.length < 8) errors.password = "At least 8 characters.";

  if (!input.confirm) errors.confirm = "Type your password again.";
  else if (input.confirm !== input.password) errors.confirm = "These don't match yet.";

  if (!input.dob) errors.dateOfBirth = copy.dobMissing;

  return errors;
}

/**
 * The form's words, for a person and for an MSME owner.
 *
 * The account being created is the OWNER's own login either way — the
 * organisation is a separate row made on the next step — so the fields do not
 * change, only whose they say they are. Email, password and confirm are not in
 * here: they are the login either way, and "Owner's email" read as a separate
 * business contact address, just as "the owner's password" would suggest the
 * business has one of its own.
 */
interface FormCopy {
  headline: string;
  subhead: string;
  name: string;
  nameMissing: string;
  dob: string;
  dobMissing: string;
}

const INDIVIDUAL_COPY: FormCopy = {
  headline: "Create your account",
  subhead: `Get ${VERIFY_CREDIT_LEAVES} points when you verify your email.`,
  name: "Full name",
  nameMissing: "Enter your name.",
  dob: "Date of birth",
  dobMissing: "Pick your date of birth.",
};

const OWNER_COPY: FormCopy = {
  headline: "Register your shop",
  subhead: "For MSMEs with a DTI or business permit.",
  name: "Owner's full name",
  nameMissing: "Enter the owner's name.",
  dob: "Owner's date of birth",
  dobMissing: "Pick the owner's date of birth.",
};

function RegisterForm({
  form,
  setForm,
  accountType,
  onBack,
  onGoogle,
  onRegistered,
  onRejected,
}: {
  form: FormState;
  setForm: (next: FormState) => void;
  /** "organization": same five fields, labelled as the business owner's. */
  accountType: AccountType;
  /** Back to "What kind of account?". */
  onBack: () => void;
  /** "Continue with Google" -- runs on the sign-in screen. */
  onGoogle: () => void;
  onRegistered: (p: PendingSignup) => void;
  onRejected: (dob: DateParts) => void;
}) {
  const asOwner = accountType === "organization";
  const copy = asOwner ? OWNER_COPY : INDIVIDUAL_COPY;

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Which of the five the caret is in, for the compact header's counter. */
  const [focusedField, setFocusedField] = useState(1);

  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);

  // Read one level ABOVE <AuthScreen>, because the layout it selects is passed
  // to that component as props. See `useKeyboardState`.
  const { keyboardUp, tallIme } = useKeyboardState();

  /** Clears one field's error as it is edited. Nothing is angrier than a form
   *  that keeps shouting about something already fixed. */
  function edit<K extends keyof FormState>(key: K, errorKey: keyof FieldErrors) {
    return (value: FormState[K]) => {
      setForm({ ...form, [key]: value });
      setFieldErrors((prev) => (prev[errorKey] ? { ...prev, [errorKey]: undefined } : prev));
      if (banner) setBanner(null);
    };
  }

  // `confirmed` is true only when the date-of-birth prompt below calls back.
  // It is compared with `=== true` because the button hands this function its
  // press event as the first argument.
  async function onSubmit(confirmed?: boolean) {
    if (busy) return;

    const errors = validate(form, copy);
    if (Object.values(errors).some(Boolean)) {
      setFieldErrors(errors);
      setBanner(null);
      return;
    }

    // The gate, before anything is posted. The server enforces the same rule —
    // a client-only check is one anybody can skip by calling the endpoint
    // directly — but doing it here first means the refusal is instant and no
    // half-made account is left behind by it.
    if (form.dob && !isAdult(form.dob)) {
      onRejected(form.dob);
      return;
    }

    // The date can't be changed once saved, so ask before the account exists.
    if (confirmed !== true) {
      confirmDateOfBirth(form.dob!, () => void onSubmit(true));
      return;
    }

    setBusy(true);
    setFieldErrors({});
    setBanner(null);

    const trimmedEmail = form.email.trim();

    try {
      const created = await registerAccount({
        name: form.name.trim(),
        email: trimmedEmail,
        password: form.password,
        dateOfBirth: isoDate(form.dob!),
      });

      // Sign in straight away, and DO NOT install the session — the resend
      // button on the next step needs a Bearer token, and the (auth) guard
      // would redirect the moment one existed. A failure here is not a failed
      // registration: the account is created either way, so the next step is
      // shown regardless, just without a resend option.
      let session: StoredSession | null = null;
      try {
        session = await authenticate(trimmedEmail, form.password);
      } catch {
        session = null;
      }

      onRegistered({
        email: created.email,
        session,
        emailSent: created.verificationEmailSent,
      });
    } catch (err) {
      if (err instanceof ApiError) {
        // The server reached the same conclusion the client did, which in
        // practice means a clock disagreement or a client older than the rule.
        // Its answer wins, and it gets the same screen.
        if (err.code === "UNDER_18" && form.dob) {
          onRejected(form.dob);
          return;
        }

        // A 400 from parseBody() names the field it rejected. Put it there.
        const fromServer: FieldErrors = {
          name: err.issueFor("name"),
          email: err.issueFor("email"),
          password: err.issueFor("password"),
          dateOfBirth: err.issueFor("dateOfBirth"),
        };

        if (Object.values(fromServer).some(Boolean)) {
          setFieldErrors(fromServer);
        } else if (err.status === 409) {
          // "Email already in use" is about one field, and the server does not
          // send it as an issue. Route it to the field anyway — with a way out,
          // since the likeliest reader is somebody who already has an account.
          setFieldErrors({ email: "That email already has an account." });
          setBanner("Already registered? Go back and log in instead.");
        } else {
          setBanner(
            err.status === 429 ? `${err.message}${retrySuffix(err.retryAfter)}` : err.message,
          );
        }
      } else {
        setBanner("Something went wrong. Please try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  const passwordReveal = {
    visible: showPassword,
    onToggle: () => setShowPassword((visible) => !visible),
  };
  const confirmPasswordReveal = {
    visible: showConfirmPassword,
    onToggle: () => setShowConfirmPassword((visible) => !visible),
  };

  const fields = (
    <BoardCard>
      <BoardInput
        label={copy.name}
        value={form.name}
        onChangeText={edit("name", "name")}
        onFocus={() => setFocusedField(1)}
        error={fieldErrors.name}
        placeholder={asOwner ? "The owner's name" : "Your name"}
        autoCapitalize="words"
        autoComplete="name"
        autoCorrect={false}
        editable={!busy}
        returnKeyType="next"
        onSubmitEditing={() => emailRef.current?.focus()}
        submitBehavior="submit"
      />
      <BoardInput
        ref={emailRef}
        label={asOwner ? "Owner's email" : "Email"}
        value={form.email}
        onChangeText={edit("email", "email")}
        onFocus={() => setFocusedField(2)}
        error={fieldErrors.email}
        placeholder="you@example.com"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        autoCorrect={false}
        editable={!busy}
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        submitBehavior="submit"
      />
      <BoardInput
        ref={passwordRef}
        label="Password"
        value={form.password}
        onChangeText={edit("password", "password")}
        onFocus={() => setFocusedField(3)}
        error={fieldErrors.password}
        hint="At least 8 characters"
        secureTextEntry={!showPassword}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        editable={!busy}
        returnKeyType="next"
        onSubmitEditing={() => confirmRef.current?.focus()}
        submitBehavior="submit"
        reveal={passwordReveal}
        // Under the field it rates, so it is there WHILE typing. It used to sit
        // below the card, in the keyboard-down slot only, which meant it was
        // hidden for the whole time anyone was typing a password (3 Dec 2026).
        // Advice only; the field's own error (under 8) takes its place.
        below={
          fieldErrors.password ? null : (
            <PasswordStrengthMeter password={form.password} look="board" style={{ marginTop: 6 }} />
          )
        }
      />
      <BoardInput
        ref={confirmRef}
        label="Confirm password"
        value={form.confirm}
        onChangeText={edit("confirm", "confirm")}
        onFocus={() => setFocusedField(4)}
        error={fieldErrors.confirm}
        secureTextEntry={!showConfirmPassword}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        editable={!busy}
        returnKeyType="done"
        onSubmitEditing={() => confirmRef.current?.blur()}
        // The check replaces "Show" once the two agree -- a state the eye can
        // read without tapping anything.
        matched={form.confirm.length > 0 && form.confirm === form.password}
        reveal={confirmPasswordReveal}
      />
      <DateOfBirthField
        label={copy.dob}
        value={form.dob}
        onChange={(next) => {
          edit("dob", "dateOfBirth")(next);
          setFocusedField(5);
        }}
        error={fieldErrors.dateOfBirth}
        disabled={busy}
        trigger={(open) => (
          <BoardPickRow
            label={copy.dob}
            value={form.dob ? formatLongDate(form.dob) : null}
            placeholder="Pick a date"
            hint={`You must be ${MIN_AGE} or older. You can't change this later.`}
            error={fieldErrors.dateOfBirth}
            disabled={busy}
            onPress={open}
          />
        )}
      />
    </BoardCard>
  );

  const primary = (
    <BoardPrimary
      label={asOwner ? "Continue" : "Create account"}
      onPress={onSubmit}
      busy={busy}
      disabled={busy}
    />
  );

  /*
   * ── ONE TREE, NOT TWO. THIS IS THE BUG THAT WOULD OTHERWISE BITE ──────────
   *
   * Switching between two returned trees on `keyboardUp` would unmount and
   * remount all five TextInputs, which drops focus, which closes the IME, which
   * flips `keyboardUp` back -- forever. So the slots are fixed and only their
   * CONTENTS change: each `keyboardUp` conditional below is a single child
   * expression, and the card holding the five fields keeps the same index in
   * both states. The Personal / Shop switch lives inside slot 0 for the same
   * reason, and flipping it changes only strings.
   */
  return (
    <AuthScreen
      look="board"
      scrim="board"
      band={boardBand.register}
      padTop={keyboardUp ? keyboardRule.sheetPadTopCompact : BOARD_SHEET.padTop}
      // Past a 380px IME the button cannot stay in the flow: it pins to the
      // sheet's bottom edge and the fields become the scrolling region.
      pinned={tallIme ? primary : undefined}
      // Passed in both states rather than dropped when the keyboard is up;
      // unmounting it would take the video with it and restart the loop.
      bandContent={
        <>
          <BoardBand
            title={copy.headline}
            sub={copy.subhead}
            onBack={onBack}
            backLabel="Back to account type"
            step={asOwner ? "Step 1 of 2" : undefined}
            mascot={asOwner ? CHIGGY.point : CHIGGY.cheer}
            layout="row"
          />
          <DevChip>{getApiBase() || "no API URL set"}</DevChip>
        </>
      }
    >
      {/* slot 0 — the header block */}
      {keyboardUp ? (
        <CompactHeader
          title={copy.headline}
          counter={`${focusedField} of 5`}
          onBack={onBack}
          backLabel="Back to account type"
        />
      ) : (
        // The Personal / Shop switch lived here; the type is picked on the
        // screen before now. An empty slot keeps the indexes (see the note).
        <View />
      )}

      {/* slot 1 — the gap above the fields */}
      <View style={{ height: keyboardUp ? gap.bodyToControl.compact : BOARD_SHEET.gap }} />

      {/* slot 2 — the five fields. IDENTICAL in both states; see the note. */}
      {fields}

      {/* slot 3 — the screen-level message */}
      {banner ? (
        <View style={{ marginTop: BOARD_SHEET.gap }}>
          <BoardBanner message={banner} />
        </View>
      ) : null}

      {/* slot 4 — everything below the stack */}
      {keyboardUp ? (
        <View>
          {tallIme ? null : (
            <View style={{ marginTop: BOARD_SHEET.gap }}>{primary}</View>
          )}
        </View>
      ) : (
        <View style={{ gap: BOARD_SHEET.gap, marginTop: BOARD_SHEET.gap }}>
          {asOwner ? (
            <BoardNote>You stay the owner and log in as yourself. Shop details come next.</BoardNote>
          ) : null}
          {primary}
          {asOwner ? null : <BoardGoogle onPress={onGoogle} disabled={busy} />}
          <BoardNote size={11.5}>
            By creating an account you agree to Baylo&rsquo;s terms and trading policy. We use your
            date of birth to check you are {MIN_AGE}+ and never show it on your profile.
          </BoardNote>
        </View>
      )}
    </AuthScreen>
  );
}


// ── The "check your email" step ──────────────────────────────────────────────

/**
 * What happens after the account exists.
 *
 * NOT A SCREEN THE SPEC DRAWS. The spec covers the five states of getting in;
 * this is the sixth, it already existed, and deleting it would delete the
 * resend path with it. It is rebuilt out of the same components as everything
 * else here rather than left on the previous direction's dark shell, so the two
 * do not sit next to each other in the same flow.
 *
 * It says three things, in this order, because that is the order they matter:
 * where the email went, what opening it is worth, and that the app is usable
 * without it. The last one is not filler — a screen that only says "check your
 * email" reads as a wall, and this one is not: verification gates the Leaves,
 * not access. But it is the THIRD thing, and it is phrased as the lesser
 * option, because the email is the point of this screen.
 *
 * WHICH ACTION GETS THE BUTTON. Until 12 Sep 2026 "Continue to Baylo" was the
 * primary, and a filled green button that opens the app reads as "you're
 * done" — people tapped it and never came back for the email. So the primary
 * now points AT the email: it opens the mail app. Continue is the outline
 * button beneath it, still one tap, still not a wall, just visibly the second
 * choice. Resend stays on the footer as the recovery path for a mail that did
 * not arrive.
 *
 * Opening the mail app is best-effort. iOS has a `message:` scheme that lands
 * on the inbox; Android has no app-agnostic inbox intent without a native
 * module, so `mailto:` opens the default mail client on a blank compose — one
 * back-press from the inbox, which is close enough. If neither resolves, say so
 * in the banner rather than failing silently.
 */
function CheckYourEmail({ state, shop }: { state: PendingSignup; shop: boolean }) {
  const { adoptSession } = useSession();

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(
    state.emailSent
      ? null
      : "We could not send the verification email just now. Try Resend in a moment — your account is already created.",
  );
  const [busy, setBusy] = useState(false);
  const [continuing, setContinuing] = useState(false);

  async function onResend() {
    if (busy || !state.session) return;
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const result = await resendVerification(state.session.accessToken);
      if (result.alreadyVerified) {
        setNotice("This account is already verified. Nothing else to do — continue.");
      } else {
        setNotice(`Sent again to ${state.email}. Check spam if it is not there in a minute.`);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        // The limit is three per hour, per USER. It is not a bug and not
        // something to retry through, so say what it is.
        setError(
          `${err.message} Verification emails are limited to 3 an hour.${retrySuffix(err.retryAfter)}`,
        );
      } else {
        setError(err instanceof ApiError ? err.message : "Could not send that email.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function onOpenMail() {
    setError(null);
    if (!(await openMailApp())) {
      setError("Could not open a mail app. Open your inbox and tap the link in the email from Baylo.");
    }
  }

  async function onContinue() {
    if (continuing) return;

    // With a session in hand, adopting it routes into the app through the
    // (auth) guard — no navigation call here, same contract as sign-in.
    if (state.session) {
      setContinuing(true);
      try {
        await adoptSession(state.session);
      } catch {
        setContinuing(false);
        setError("Could not open your session. Log in with your new password.");
      }
      return;
    }

    // No session, because the sign-in after registration failed. The account
    // exists, so the honest next step is the login screen with the credentials
    // they just chose.
    router.replace("/(auth)/login");
  }

  // One message, and the error outranks the notice: a failed resend is what the
  // user is waiting on an answer about, a successful one they can see.
  const message = error ?? notice;

  return (
    <AuthScreen
      look="board"
      scrim="board"
      band={boardBand.verify}
      padTop={BOARD_SHEET.padTop}
      bandContent={
        <BoardBand
          title="Check your email"
          sub={`We sent a link to ${state.email}.`}
          mascot={MASCOT.search}
          layout="center"
          badgeExtra={<Envelope />}
        />
      }
    >
      <View style={{ gap: BOARD_SHEET.gap }}>
        <View style={{ flexDirection: "row", gap: 10, alignItems: "center", backgroundColor: "#e1eee2", borderRadius: 12, padding: 12 }}>
          <Image source={MASCOT.leaf} style={{ width: 44, height: 44 }} contentFit="contain" />
          <Text style={{ flex: 1, fontFamily: rf.regular, fontSize: 13.5, lineHeight: 19, color: "#2a3a2c" }}>
            Open the link to verify your account and get your{" "}
            <Text style={{ fontFamily: rf.bold, color: rd.ink }}>{VERIFY_CREDIT_LEAVES} welcome points</Text>.
          </Text>
        </View>

        <PaperNote>
          <Text style={{ fontFamily: rf.regular, fontSize: 13, lineHeight: 19, color: rd.ink, textAlign: "center" }}>
            You can start trading while you wait. The points land as soon as you verify.
          </Text>
        </PaperNote>

        {shop ? (
          <View style={{ flexDirection: "row", gap: 10, alignItems: "center", backgroundColor: "#fff", borderRadius: 12, padding: 12, borderWidth: 2, borderStyle: "dashed", borderColor: "#e0c9f5" }}>
            <Stamp label="NEXT STEP" color={PURPLE} />
            <Text style={{ flex: 1, fontFamily: rf.regular, fontSize: 12.5, lineHeight: 17, color: rd.ink }}>
              To post as your shop, verify your ID, then register the shop from Settings with your DTI or SEC certificate.
            </Text>
          </View>
        ) : null}

        {message ? <BoardBanner message={message} tone={error ? "error" : "success"} /> : null}

        <BoardPrimary label="Open my email" onPress={onOpenMail} disabled={continuing} />
        <BoardSecondary
          label={state.session ? "Continue to Baylo" : "Go to log in"}
          onPress={onContinue}
          busy={continuing}
        />
        <BoardLink
          label={busy ? "Sending…" : "Send the link again"}
          onPress={onResend}
          disabled={!state.session || busy || continuing}
          size={13.5}
        />
      </View>
    </AuthScreen>
  );
}

/** The envelope tucked under Chiggy's badge on "Check your email". */
function Envelope() {
  return (
    <View style={{ position: "absolute", right: -20, bottom: -2, width: 62, height: 46, transform: [{ rotate: "10deg" }] }}>
      <Svg width={62} height={46} viewBox="0 0 60 44">
        <Rect x={2} y={2} width={56} height={40} rx={5} fill="#fff" stroke={rd.ink} strokeWidth={2.5} />
        <Path d="M4 5l26 20L56 5" fill="none" stroke={rd.ink} strokeWidth={2.5} />
      </Svg>
    </View>
  );
}

/** " Try again in 12 minutes." — or nothing, when the server did not say. */
function retrySuffix(retryAfter: number | null): string {
  if (!retryAfter || retryAfter <= 0) return "";
  const minutes = Math.ceil(retryAfter / 60);
  return minutes <= 1 ? " Try again in a minute." : ` Try again in ${minutes} minutes.`;
}
