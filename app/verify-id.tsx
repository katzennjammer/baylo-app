import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { ApiError } from "../src/api/client";
import { showDialog } from "../src/components/dialog";
import {
  fetchIdVerification,
  formatSubmittedAt,
  ID_NUMBER_UNREADABLE,
  nextTryText,
  submitIdVerification,
  type IdVerificationPayload,
  type IdVerificationState,
} from "../src/api/id-verification";
import { PROFILE_ME_KEY } from "../src/api/profile";
import { IdDuckState, IdPaperScreen } from "../src/components/id-paper";
import { RdCamera } from "../src/components/profile/glyphs";
import { DASH, FIELD, PAPER, PAPER_INK2, PaperCard, Ticket, dashedField } from "../src/components/paper-kit";
import { Tappable } from "../src/components/Tappable";
import { rd, rf } from "../src/theme/redesign";

/**
 * /verify-id — the prompt, the form, and the status, on one route.
 *
 * ── WHY ONE SCREEN AND NOT THREE ────────────────────────────────────────────
 *
 * "Explain why", "submit an ID" and "where is mine up to" look like three
 * screens and are one question asked at three moments — and which one a person
 * needs is not something the app that pushed them here knows. Somebody who
 * tapped Post might be unverified, might have something pending they forgot
 * about, or might have been rejected while they were away. Splitting them means
 * every caller has to fetch the state first to decide where to navigate, and
 * every one of those decisions can be stale by the time the screen mounts.
 *
 * So the route is one, it fetches the state itself, and it renders the branch
 * that is actually true. Callers just `router.push("/verify-id")`.
 *
 * ── OUTSIDE BOTH ROUTE GROUPS, LIKE /verify ─────────────────────────────────
 *
 * At the top level rather than in (app), so a full-screen presentation over
 * whatever pushed it is the default and the tab bar does not sit under it. It
 * still requires a session — every call it makes is authenticated — but it is
 * not part of the tab shell.
 *
 * ── THIS SCREEN DECIDES NOTHING ─────────────────────────────────────────────
 *
 * It reads the state and it submits. The cap, the uniqueness rule and the gate
 * itself are all server-side and all re-checked on every attempt; deleting this
 * file would change what a person can SEE and nothing about what they can DO.
 */

export default function VerifyIdScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  // Set when the automatic check approves the ID just now, for the wording.
  const [justApproved, setJustApproved] = useState(false);

  const state = useQuery({
    queryKey: ["id-verification"],
    queryFn: fetchIdVerification,
    // No staleTime override: a person landing here from a Post refusal wants
    // the CURRENT answer, and "your ID was approved an hour ago" shown as
    // "pending" is the one wrong answer this screen must not give.
    staleTime: 0,
  });

  if (state.isPending) {
    return (
      <View style={{ flex: 1, backgroundColor: PAPER, justifyContent: "center" }}>
        <ActivityIndicator color={rd.green} />
      </View>
    );
  }

  if (state.isError || !state.data) {
    return (
      <IdPaperScreen onClose={() => router.back()} center>
        <IdDuckState
          pose="worry"
          title="We could not load this"
          body={
            state.error instanceof ApiError && state.error.status === 0
              ? "No connection. Try again once you are back online."
              : "Something went wrong at our end. Try again in a moment."
          }
          stillOpen={false}
          cta={{ label: "Try again", onPress: () => state.refetch() }}
        />
      </IdPaperScreen>
    );
  }

  const data = state.data;
  const status = data.verified || data.status === "pending" || data.status === "exhausted";

  return (
    <IdPaperScreen onClose={() => router.back()} title={status ? undefined : "Verify your ID"} center={status}>
      {data.verified ? (
        <Approved payload={data} justApproved={justApproved} onDone={() => router.back()} />
      ) : data.status === "pending" ? (
        <Pending payload={data} onDone={() => router.back()} />
      ) : data.status === "exhausted" ? (
        <Exhausted payload={data} />
      ) : (
        <SubmitForm
          payload={data}
          onSubmitted={(result) => {
            qc.invalidateQueries({ queryKey: ["id-verification"] });
            // The offer screen reads the ID state off /profile/me, not off
            // this query, and caches it for a minute. Without this a person
            // who submits and goes straight to an offer sees "Verify your
            // ID" on the DPA row for up to sixty seconds after doing so.
            qc.invalidateQueries({ queryKey: PROFILE_ME_KEY });
            // Since 29 Nov 2026 the server checks the ID automatically and
            // usually answers at once. Say so here rather than leaving it to
            // the screen behind.
            // Approved: no popup (john, 3 Dec 2026). The refetch above
            // redraws this screen as "You are verified" with its Great ticket.
            if (result.verified) {
              setJustApproved(true);
              // Straight to "You are verified", without waiting for the refetch.
              qc.setQueryData<IdVerificationPayload>(["id-verification"], (old) => (old ? { ...old, ...result } : old));
            }
            // Refused: the form shows its own popup with the reason and a way
            // to fix it (see showRejection below), since only the form can
            // reopen the camera or clear the ID type.
            // Pending (the last attempt, or the check could not run): the
            // query refetch above redraws this screen as the "being
            // reviewed" duck, so the person sees where it went.
          }}
        />
      )}
    </IdPaperScreen>
  );
}

/* ────────────────────────────── branches ────────────────────────────── */

function Approved({ payload, justApproved, onDone }: { payload: IdVerificationPayload; justApproved: boolean; onDone: () => void }) {
  return (
    <IdDuckState
      pose="celebrate"
      stamp={{ label: "VERIFIED", tone: "green" }}
      title="You are verified"
      body={
        payload.grandfathered
          ? "This account was already active when ID checks launched, so you were let through without one. You can post items and propose deferred agreements."
          : justApproved
            ? "Baylo checked your ID automatically. You can post items and propose deferred agreements now."
            : "Your ID was approved. You can post items and propose deferred agreements."
      }
      stillOpen={false}
      cta={{ label: "Great", onPress: onDone }}
    />
  );
}

function Pending({ payload, onDone }: { payload: IdVerificationPayload; onDone: () => void }) {
  const sentAt = formatSubmittedAt(payload.latest?.submittedAt);
  return (
    <IdDuckState
      pose="idCard"
      stamp={{ label: "IN REVIEW", tone: "gold" }}
      title="Your ID is being reviewed"
      body={`Sent ${sentAt ?? "recently"}. Our automatic check could not settle this one, so a person is looking at it, usually within a day. As soon as it is approved you can post.`}
      cta={{ label: "Got it", onPress: onDone }}
    />
  );
}

function Exhausted({ payload }: { payload: IdVerificationPayload }) {
  return (
    <IdDuckState
      pose="worry"
      stamp={{ label: "NOT APPROVED", tone: "red" }}
      title="No attempts left"
      body={`${payload.latest?.rejectionFix ?? "Your last submission was not approved."} You have used all ${payload.maxAttempts} attempts for now. ${nextTryText(payload.nextAttemptAt)} A different type of ID, or a sharper photo in good light, usually works.`}
    />
  );
}

/* ─────────────────────────── the refusal popup ──────────────────────── */

/**
 * What the automatic check found, per reason (11 Dec 2026): a title that names
 * the cause, the server's own sentence on how to fix it, the tries left, and a
 * button that starts the fix. It used to be one "We couldn't approve this ID"
 * for every reason.
 */
const REJECTION_TITLE: Record<string, string> = {
  blurry_photo: "We couldn't read your ID",
  name_mismatch: "This ID doesn't match your account",
  expired_id: "This ID has expired",
  wrong_document_type: "We don't accept this kind of ID",
  not_government_id: "This isn't a government ID",
  number_mismatch: "The ID number doesn't match",
  underage: "Baylo is for 18 and over",
};

function showRejection(
  result: IdVerificationState,
  act: { retake: () => void; otherId: () => void; editName: () => void },
) {
  const reason = result.latest?.rejectionReason ?? "";
  const title = REJECTION_TITLE[reason] ?? "We couldn't approve this ID";
  const fix = result.latest?.rejectionFix ?? "Check the photo, then try again.";
  if (result.status === "exhausted") {
    showDialog(title, `${fix}\n\nThat was your last try for now. ${nextTryText(result.nextAttemptAt)}`, [{ text: "Got it" }], { pose: "worry" });
    return;
  }
  const left = result.attemptsRemaining;
  const tries = `${left} of ${result.maxAttempts} ${left === 1 ? "try" : "tries"} left this week.`;
  const fixButton =
    reason === "blurry_photo" || reason === "number_mismatch"
      ? { text: "Retake photo", onPress: act.retake }
      : reason === "name_mismatch"
        ? { text: "Check my name", onPress: act.editName }
        : reason === "expired_id" || reason === "wrong_document_type" || reason === "not_government_id"
          ? { text: "Use another ID", onPress: act.otherId }
          : null;
  showDialog(title, `${fix}\n\n${tries}`, fixButton ? [fixButton, { text: "Close" }] : [{ text: "Got it" }], { pose: "worry" });
}

/* ────────────────────────────── the form ────────────────────────────── */

function SubmitForm({
  payload,
  onSubmitted,
}: {
  payload: IdVerificationPayload;
  onSubmitted: (result: IdVerificationState) => void;
}) {
  const [idType, setIdType] = useState<string | null>(null);
  const [idNumber, setIdNumber] = useState("");
  // The number is read off the photo when the server can (10 Dec 2026), so the
  // box is hidden until the server says it could not read it. There is no
  // "type it instead" link up front (10 Dec 2026): offered before any photo,
  // it read as a way around the photo, which it never is (the photo is always
  // required and still checked for the name and birth date).
  const numberFromPhoto = payload.numberFromPhoto === true;
  // Derived, not stored: the box follows the LATEST server answer. Seeding a
  // state from it once kept the box open when the screen first rendered from a
  // cached answer of an older server and the fresh one said otherwise.
  const [couldNotRead, setCouldNotRead] = useState(false);
  const typeNumber = !numberFromPhoto || couldNotRead;
  const numberInput = useRef<TextInput>(null);
  const [image, setImage] = useState<{ uri: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const rejected = payload.status === "rejected";

  const submit = useMutation({
    mutationFn: () =>
      submitIdVerification({
        idType: idType!,
        idNumber: idNumber.trim(),
        imageUri: image!.uri,
      }),
    onSuccess: (result) => {
      setError(null);
      onSubmitted(result);
      if (result.status === "rejected" || result.status === "exhausted") {
        showRejection(result, {
          retake: () => void pick("camera"),
          otherId: () => {
            setIdType(null);
            setImage(null);
            setIdNumber("");
          },
          editName: () => router.push("/edit-profile"),
        });
      }
    },
    onError: (e) => {
      // The server's message is shown verbatim. It is the one that knows
      // whether this was a duplicate ID, a bad file or a spent budget, and
      // rewriting it here would mean maintaining a second copy of five
      // refusals that a client cannot compute.
      const message =
        e instanceof ApiError
          ? e.message
          : "We could not send that just now. Try again in a moment.";
      // Inline AND a popup: the inline line sits above the button and is easy
      // to miss after the keyboard closes; the popup cannot be missed.
      setError(message);
      // The number could not be read off the photo: open the box, and the
      // popup offers both ways on, a retake or typing it. No attempt was spent.
      if (e instanceof ApiError && e.meta?.rule === ID_NUMBER_UNREADABLE) {
        setCouldNotRead(true);
        showDialog(
          "We could not read the ID number",
          "No attempt was used. Retake the photo with the whole card in frame and the number sharp, or type the number as printed. Your photo is still checked either way.",
          [
            { text: "Retake", onPress: () => void pick("camera") },
            { text: "Type it", onPress: () => setTimeout(() => numberInput.current?.focus(), 50) },
          ],
          { pose: "worry" },
        );
        return;
      }
      showDialog("Your ID was not sent", message, [{ text: "Got it" }], { pose: "worry" });
    },
  });

  async function pick(from: "camera" | "library") {
    setError(null);
    const perm =
      from === "camera"
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError(
        from === "camera"
          ? "Baylo needs camera access to take a photo of your ID. Turn it on in Settings."
          : "Baylo needs photo access to attach an ID. Turn it on in Settings.",
      );
      return;
    }

    const result =
      from === "camera"
        ? await ImagePicker.launchCameraAsync({ quality: 0.85, exif: false })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ["images"],
            quality: 0.85,
            exif: false,
          });

    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];

    // No size check on the original: submitIdVerification() shrinks it to a
    // readable JPEG before sending, so a full-size photo is fine.
    setImage({ uri: asset.uri });
  }

  const typedLength = idNumber.trim().length;
  const numberTyped = typedLength >= payload.limits.minIdNumberLength;
  // Left empty is fine when the server reads it off the photo.
  const numberOk = numberTyped || (numberFromPhoto && typedLength === 0);
  const ready = !!idType && numberOk && !!image;

  const done1 = !!idType;
  const done2 = numberTyped;
  // The photo is step 2 when there is no number box.
  const photoStep = typeNumber ? 3 : 2;

  return (
    <>
      {rejected && payload.latest?.rejectionFix ? (
        <View style={v.warn}>
          <Text style={v.warnTitle}>Try again</Text>
          {/* The server's sentence, verbatim: it names the one thing to fix. */}
          <Text style={v.warnBody}>{payload.latest.rejectionFix}</Text>
        </View>
      ) : (
        <Text style={v.lead}>
          Needed to post items and propose deferred agreements. Browsing, messaging and accepting
          trades stay open either way.
        </Text>
      )}

      {/* ── 1. which ID ── a real sequence, so the steps are numbered. */}
      <PaperCard style={v.card}>
        <Step n={1} done={done1} title="Which ID?" hint="Student IDs are not accepted." />
        <View style={v.typeGrid}>
          {payload.idTypes.map((t) => {
            const on = idType === t.value;
            return (
              <Tappable
                key={t.value}
                onPress={() => setIdType(t.value)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                style={[v.type, on && v.typeOn]}
              >
                <View style={[v.radio, on && v.radioOn]}>{on ? <View style={v.radioDot} /> : null}</View>
                <Text style={[v.typeText, on && { color: rd.greenDeep }]} numberOfLines={1}>
                  {t.label}
                </Text>
              </Tappable>
            );
          })}
        </View>
      </PaperCard>

      {/* ── 2. number ── only when it is to be typed. */}
      {typeNumber ? (
      <PaperCard style={v.card}>
        <Step
          n={2}
          done={done2}
          title="ID number"
          hint={numberFromPhoto ? "We could not read it on your photo. Type it as printed, or retake the photo and leave this empty." : "As printed. Spaces and dashes don't matter."}
        />
        <TextInput
          ref={numberInput}
          value={idNumber}
          onChangeText={setIdNumber}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={payload.limits.maxIdNumberLength}
          placeholder={idType ? ID_NUMBER_EXAMPLE[idType] ?? "Letters and numbers, as printed" : "Pick the type of ID first"}
          placeholderTextColor="#9aa094"
          style={v.input}
        />
      </PaperCard>
      ) : null}

      {/* ── 3. photo ── the empty frame is ID-card shaped, so it says what
          goes in it before the hint is read. */}
      <PaperCard style={v.card}>
        <Step
          n={photoStep}
          done={!!image}
          title="Photo of the ID"
          hint={typeNumber ? "Flat, in good light, all four corners in frame." : "Flat, in good light, all four corners in frame and the ID number sharp. We read the number from it."}
        />
        {image ? (
          <View style={{ marginTop: 12 }}>
            <Image source={{ uri: image.uri }} style={v.photo} resizeMode="cover" />
            <Tappable onPress={() => pick("camera")} style={v.retake}>
              <Text style={v.link}>Retake photo</Text>
            </Tappable>
          </View>
        ) : (
          <View style={v.frame}>
            <View style={v.frameCard}>
              <View style={v.frameFace} />
              <View style={{ flex: 1, gap: 6 }}>
                <View style={[v.frameLine, { width: "80%" }]} />
                <View style={[v.frameLine, { width: "55%" }]} />
                <View style={[v.frameLine, { width: "65%" }]} />
              </View>
            </View>
            <View style={v.frameButtons}>
              <Ticket
                label="Take a photo"
                tone="green"
                height={48}
                cutFrom={FIELD}
                icon={<RdCamera size={18} color={rd.white} />}
                onPress={() => pick("camera")}
                style={{ flex: 1 }}
                textStyle={{ fontSize: 15 }}
              />
              <Ticket
                label="From gallery"
                tone="white"
                height={48}
                cutFrom={FIELD}
                onPress={() => pick("library")}
                style={{ flex: 1 }}
                textStyle={{ fontSize: 15 }}
              />
            </View>
          </View>
        )}
      </PaperCard>

      {error ? (
        <View style={[v.warn, { marginTop: 14 }]}>
          <Text style={[v.warnBody, { color: rd.red }]}>{error}</Text>
        </View>
      ) : null}

      <Ticket
        label={submit.isPending ? "Checking your ID…" : "Check my ID"}
        onPress={() => submit.mutate()}
        disabled={!ready}
        busy={submit.isPending}
        style={{ marginTop: 20 }}
      />

      {/* What happens to it, in two short facts rather than a paragraph. */}
      <View style={v.facts}>
        <Text style={v.fact}>Baylo checks it automatically, usually in a few seconds.</Text>
        <Text style={v.fact}>
          We keep only the result, not the photo. {payload.attemptsRemaining} of {payload.maxAttempts} attempts left.
        </Text>
      </View>
    </>
  );
}

function Step({ n, done, title, hint }: { n: number; done: boolean; title: string; hint: string }) {
  return (
    <View style={v.step}>
      <View style={[v.stepNum, done && v.stepNumDone]}>
        <Text style={[v.stepNumText, done && { color: rd.white }]}>{done ? "✓" : n}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={v.stepTitle}>{title}</Text>
        <Text style={v.hint}>{hint}</Text>
      </View>
    </View>
  );
}

const v = StyleSheet.create({
  lead: { fontFamily: rf.regular, fontSize: 15, lineHeight: 22, color: PAPER_INK2, marginTop: 4 },
  warn: { marginTop: 4, padding: 12, borderRadius: 12, backgroundColor: "#fdf1ee", borderWidth: 2, borderStyle: "dashed", borderColor: rd.redLine, gap: 2 },
  warnTitle: { fontFamily: rf.bold, fontSize: 13, color: rd.red },
  warnBody: { fontFamily: rf.regular, fontSize: 14, lineHeight: 20, color: rd.ink },
  card: { marginTop: 14 },
  step: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  stepNum: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderStyle: "dashed", borderColor: DASH, backgroundColor: FIELD, alignItems: "center", justifyContent: "center", marginTop: 1 },
  stepNumDone: { backgroundColor: rd.green, borderColor: rd.green, borderStyle: "solid" },
  stepNumText: { fontSize: 13, fontFamily: rf.display, color: PAPER_INK2 },
  stepTitle: { fontFamily: rf.display, fontSize: 17, color: rd.ink },
  hint: { fontFamily: rf.regular, fontSize: 13, lineHeight: 18, color: PAPER_INK2, marginTop: 2 },
  typeGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  type: { ...dashedField, width: "48.6%", flexDirection: "row", alignItems: "center", gap: 10, minHeight: 46, paddingHorizontal: 10 },
  typeOn: { borderStyle: "solid", borderColor: rd.green, backgroundColor: "#e3f3e5" },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: "#c9bfa8", alignItems: "center", justifyContent: "center" },
  radioOn: { borderColor: rd.green },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: rd.green },
  typeText: { flex: 1, fontFamily: rf.semi, fontSize: 13.5, color: rd.ink },
  input: { ...dashedField, marginTop: 12, height: 50, paddingHorizontal: 12, color: rd.ink, fontFamily: rf.semi, fontSize: 16, letterSpacing: 0.5 },
  frame: { ...dashedField, marginTop: 12, padding: 14, gap: 14 },
  frameCard: { alignSelf: "center", width: "70%", aspectRatio: 1.586, borderRadius: 10, backgroundColor: "#f1ebdd", flexDirection: "row", alignItems: "center", gap: 12, padding: 14, transform: [{ rotate: "-2deg" }] },
  frameFace: { width: "30%", aspectRatio: 0.8, borderRadius: 6, backgroundColor: DASH },
  frameLine: { height: 7, borderRadius: 4, backgroundColor: DASH },
  frameButtons: { flexDirection: "row", gap: 8 },
  photo: { width: "100%", aspectRatio: 1.586, borderRadius: 12, backgroundColor: "#f1ebdd" },
  retake: { alignSelf: "center", paddingVertical: 10 },
  link: { fontFamily: rf.bold, fontSize: 15, color: rd.green },
  facts: { marginTop: 12, gap: 4 },
  fact: { fontFamily: rf.regular, fontSize: 12.5, lineHeight: 18, color: PAPER_INK2, textAlign: "center" },
});

/**
 * An example number in each document's printed shape (3 Dec 2026): several
 * have letters, so the old "1234-5678-9012" read as numbers-only. Keyed by the
 * server's ID type values; a type this build doesn't know gets the plain hint.
 * Same table as the admin page's (baylo-api ID_TYPE_EXAMPLE).
 */
const ID_NUMBER_EXAMPLE: Record<string, string> = {
  national_id: "e.g. 1234-5678-9012-3456",
  drivers_licence: "e.g. N01-23-456789",
  passport: "e.g. P1234567A",
  umid: "e.g. 0111-2345678-9",
  philhealth: "e.g. 12-345678901-2",
  postal_id: "Letters and numbers, as printed",
  voters_id: "Letters and numbers, as printed",
};
