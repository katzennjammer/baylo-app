import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Image, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError } from "../api/client";
import {
  useCreateOrganization,
  useOrganizations,
  type BusinessCategoryOption,
  type CreatedOrganization,
} from "../api/organizations";
import { Tappable } from "./Tappable";
import { MASCOT } from "../media/mascots";
import { ChevronLeftIcon, StoreIcon } from "./icons";
import { AuthFieldsProvider, AuthScreen } from "./auth-sheet";
import {
  BOARD_SHEET,
  BoardBand,
  BoardBanner,
  BoardCard,
  BoardInput,
  BoardLink,
  BoardNote,
  BoardPickRow,
  BoardPrimary,
  boardBand,
} from "./auth-board";
import { rd, rf } from "../theme/redesign";
import { authText, authType, sheetColor } from "../theme/auth-sheet-tokens";

/**
 * Registering the organisation: name, business category, DTI registration
 * number, and the document.
 *
 * ── THE ACCOUNT ALREADY EXISTS BY THE TIME ANYONE SEES THIS ─────────────────
 *
 * This screen is reached after `registerAccount()` has succeeded, which is what
 * makes every failure here recoverable rather than destructive: a person who
 * abandons it, or whose upload fails, still has the account they just made. The
 * copy says so, because a form that looks like the last step of signup is one
 * people feel they cannot leave.
 *
 * It is also why "Do this later" is a real, prominent option rather than a
 * grudging link. The business document is a photograph of a piece of paper that
 * may well be in a drawer at the shop, and demanding it at midnight during
 * signup is how an organisation becomes an individual account instead.
 *
 * ── THE DOCUMENT GOES STRAIGHT UP, NOT THROUGH /api/upload ──────────────────
 *
 * `useCreateOrganization()` posts multipart to /api/v1/organizations and the
 * file never touches the public upload route — see the header of
 * src/api/organizations.ts. Nothing here holds the image anywhere but in this
 * component's state and in the request.
 *
 * ── PENDING IS NOT A WAITING ROOM ───────────────────────────────────────────
 *
 * The success copy comes from the server's own `notice` and says the
 * organisation is live and can trade now. That matters more than it reads: an
 * applicant who thinks they are blocked until a review lands will not post, and
 * the review can take a day. What PENDING withholds is the badge.
 */

const MAX_NAME = 120;
const MAX_DTI = 64;

/**
 * The same loose SHAPE check the server makes, so the common typo is caught
 * before a round trip. Not a validity check: nothing asks DTI whether the
 * number exists. A reviewer compares it with the photographed certificate.
 */
const DTI_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 ./-]*$/;

/** Shop types the server still accepts but the form no longer offers. */
const HIDDEN_SHOP_TYPES: readonly string[] = ["SERVICES"];

export function OrgDetailsStep({
  accessToken,
  onDone,
  onSkip,
  inApp = false,
  ownerEmail,
}: {
  /** Shown read-only in the card, as the board does. Signup passes it. */
  ownerEmail?: string;
  /**
   * The token the signup flow is holding but has NOT installed.
   *
   * Without it every call from this screen is unauthenticated: the register
   * flow keeps its session in state rather than adopting it, because the
   * (auth) guard redirects the moment one exists and would throw the person
   * into the app mid-signup. Same reason `resendVerification()` takes one.
   *
   * Null is tolerated rather than refused, so this component is still usable
   * from inside the app later, where a session IS installed.
   */
  accessToken: string | null;
  /**
   * Called once the organisation exists, with what the server said about it
   * (verified on the spot, or waiting for a review). Continues to "check your
   * email".
   */
  onDone: (created?: CreatedOrganization) => void;
  /** "Do this later" — continues as an ordinary account. Nothing is created. */
  onSkip: () => void;
  /**
   * True when opened from Settings by somebody already signed in (3 Oct 2026),
   * rather than as a step of signup. Same form and same request; what changes
   * is the frame: a back button instead of the server gear, copy that does not
   * talk about an account that was "just created", and Cancel instead of "Do
   * this later" -- there is no later step to continue to, only the screen they
   * came from. `onSkip` is what both the back button and Cancel call.
   */
  inApp?: boolean;
}) {
  // The token goes to the list fetch as well as to the create. During signup
  // the interceptor has nothing to attach, so without it this 401s and the
  // category picker is permanently empty.
  const { data } = useOrganizations(true, accessToken);
  const create = useCreateOrganization();
  const router = useRouter();
  // 11 Dec 2026: a shop is checked against its owner's verified ID, so the
  // owner verifies first. During signup that is never done yet.
  const needsOwnerId = data?.data.autoCheck !== false && data?.data.ownerIdVerified === false;

  const insets = useSafeAreaInsets();
  const [name, setName] = useState("");
  const [dti, setDti] = useState("");
  const [category, setCategory] = useState<BusinessCategoryOption | null>(null);
  const [documentUri, setDocumentUri] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ name?: string; dti?: string; category?: string; document?: string }>({});

  // apiV1() unwraps to { data, meta }, so the payload is one level in.
  // "Services" is no longer OFFERED for a new shop (16 Oct 2026, alongside the
  // removal of the SERVICES listing category). It stays a valid value on the
  // server, so a shop that already has it keeps it; it is only not offered.
  const categories = (data?.data.businessCategories ?? []).filter(
    (c) => !HIDDEN_SHOP_TYPES.includes(c.value),
  );
  const busy = create.isPending;

  async function pickDocument() {
    setBanner(null);
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      // No crop step. A registration is a whole page and a cropper invites
      // somebody to trim it to the bit they think matters, which is how a
      // document arrives without the registration number on it.
      allowsEditing: false,
      quality: 0.8,
    });
    if (result.canceled || !result.assets[0]) return;
    setDocumentUri(result.assets[0].uri);
    setErrors((e) => ({ ...e, document: undefined }));
  }

  async function submit() {
    if (busy) return;

    const trimmed = name.trim();
    const next: typeof errors = {};
    if (trimmed.length < 2) next.name = "Enter your business name.";
    else if (trimmed.length > MAX_NAME) next.name = `That name is too long (${MAX_NAME} max).`;
    const dtiValue = dti.trim().replace(/\s+/g, " ");
    if (dtiValue.length < 3) next.dti = "Enter the registration number on your DTI or SEC certificate.";
    else if (dtiValue.length > MAX_DTI || !DTI_PATTERN.test(dtiValue)) {
      next.dti = "Use only letters, digits, spaces, \"-\", \"/\" or \".\".";
    }
    if (!category) next.category = "Pick the closest one.";
    if (!documentUri) next.document = "Attach a photo of your DTI or SEC certificate.";

    if (Object.values(next).some(Boolean)) {
      setErrors(next);
      return;
    }

    setErrors({});
    setBanner(null);

    try {
      const created = await create.mutateAsync({
        name: trimmed,
        businessCategory: category!.value,
        dtiRegistrationNumber: dtiValue,
        documentUri: documentUri!,
        ...(accessToken ? { accessToken } : {}),
      });
      onDone(created);
    } catch (err) {
      // Nothing was lost: the account exists, and the form still holds
      // everything that was typed. The banner says the first half, because the
      // second is visible.
      setBanner(
        err instanceof ApiError
          ? err.message
          : "We could not register that just now. Your account is fine — try again in a moment.",
      );
    }
  }

  const form = needsOwnerId ? (
    <View style={{ gap: BOARD_SHEET.gap }}>
      <BoardCard>
        <View style={{ paddingHorizontal: 14, paddingVertical: 14, gap: 6 }}>
          <Text style={{ fontFamily: rf.bold, fontSize: 16, color: rd.ink }}>First, verify your own ID</Text>
          <Text style={{ fontFamily: rf.regular, fontSize: 14, lineHeight: 20, color: rd.ink }}>
            Your shop is checked against its owner&rsquo;s verified ID: the owner named on your DTI
            certificate must be you. Verify your ID, then register the shop
            {inApp ? " here" : " from Settings"}. Both are checked automatically.
          </Text>
        </View>
      </BoardCard>
      {inApp ? (
        <>
          <BoardPrimary label="Verify my ID" onPress={() => router.push("/verify-id")} />
          <BoardLink label="Cancel" onPress={onSkip} />
        </>
      ) : (
        <BoardPrimary label="Continue" onPress={onSkip} />
      )}
    </View>
  ) : (
    <View style={{ gap: BOARD_SHEET.gap }}>
      <BoardCard>
        <BoardInput
          label="Shop name"
          value={name}
          onChangeText={(v) => {
            setName(v);
            setErrors((e) => (e.name ? { ...e, name: undefined } : e));
          }}
          error={errors.name}
          placeholder="Bahay Living Home Store"
          maxLength={MAX_NAME}
          autoCapitalize="words"
          editable={!busy}
        />
        <BoardPickRow
          label="Kind of business"
          value={category?.label ?? null}
          placeholder="Pick the closest one"
          error={errors.category}
          disabled={busy || categories.length === 0}
          onPress={() => setPickerOpen(true)}
        />
        <BoardInput
          label="DTI or SEC registration number"
          value={dti}
          onChangeText={(v) => {
            setDti(v);
            setErrors((e) => (e.dti ? { ...e, dti: undefined } : e));
          }}
          error={errors.dti}
          hint="Checked before your shop goes live"
          placeholder="As printed on the certificate"
          maxLength={MAX_DTI}
          autoCapitalize="characters"
          autoCorrect={false}
          editable={!busy}
        />
        <BoardPickRow
          label="Photo of your DTI or SEC certificate"
          value={documentUri ? "Photo added. Tap to change" : null}
          placeholder="Add a photo"
          hint="DTI or SEC certificate only. Read once, never stored."
          error={errors.document}
          disabled={busy}
          onPress={() => void pickDocument()}
          trailing={
            documentUri ? (
              <Image source={{ uri: documentUri }} style={{ width: 44, height: 44, borderRadius: 10 }} resizeMode="cover" />
            ) : (
              <View style={{ width: 44, height: 44, borderRadius: 10, backgroundColor: rd.lineSoft, alignItems: "center", justifyContent: "center" }}>
                <StoreIcon size={20} stroke={1.6} color={rd.muted} />
              </View>
            )
          }
        />
        {ownerEmail ? (
          <View style={{ paddingHorizontal: 14, paddingVertical: 9 }}>
            <Text style={{ fontFamily: rf.regular, fontSize: 12, color: rd.muted }}>Owner&rsquo;s email</Text>
            <Text style={{ fontFamily: rf.regular, fontSize: 15, color: rd.ink, marginTop: 2 }} numberOfLines={1}>
              {ownerEmail}
            </Text>
          </View>
        ) : null}
      </BoardCard>

      <BoardNote>
        You stay the owner and log in as yourself. Your certificate is checked automatically in about a
        minute and is not kept: the business name and number must match it, and on a DTI certificate the
        owner must be you. Barangay and mayor&rsquo;s permits cannot be checked.
      </BoardNote>

      {banner ? <BoardBanner message={banner} /> : null}

      <BoardPrimary label="Register shop" onPress={() => void submit()} busy={busy} disabled={busy} />
      <BoardLink label={inApp ? "Cancel" : "Do this later"} onPress={onSkip} disabled={busy} />

      <CategorySheet
        open={pickerOpen}
        options={categories}
        selected={category}
        onSelect={(option) => {
          setCategory(option);
          setErrors((e) => (e.category ? { ...e, category: undefined } : e));
          setPickerOpen(false);
        }}
        onClose={() => setPickerOpen(false)}
      />
    </View>
  );

  // Inside the app (from Settings or the post screen), a plain app screen:
  // back arrow and a title, like every other screen you reached it from. The
  // signup photo band made it look as if you had been sent back to sign-up.
  if (inApp) {
    return (
      <View style={{ flex: 1, backgroundColor: sheetColor.surface, paddingTop: insets.top }}>
        <View style={{ height: 52, flexDirection: "row", alignItems: "center", paddingHorizontal: 8, gap: 4 }}>
          <Tappable onPress={onSkip} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
            <ChevronLeftIcon size={24} color={sheetColor.ink} />
          </Tappable>
          <Text style={{ fontFamily: "BricolageGrotesque-SemiBold", fontSize: 19, color: sheetColor.ink }}>Register your shop</Text>
        </View>
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingTop: 8, paddingBottom: insets.bottom + 24 }}
          keyboardShouldPersistTaps="handled"
        >
          <AuthFieldsProvider>{form}</AuthFieldsProvider>
        </ScrollView>
      </View>
    );
  }

  return (
    <AuthScreen
      look="board"
      scrim="board"
      band={boardBand.register}
      padTop={BOARD_SHEET.padTop}
      bandContent={
        <BoardBand
          title="Register your shop"
          sub="Your account is made. Now the shop."
          step="Step 2 of 2"
          mascot={MASCOT.celebrate}
          layout="row"
        />
      }
    >
      {form}
    </AuthScreen>
  );
}

/** The business-category list, served by the API rather than compiled in. */
function CategorySheet({
  open,
  options,
  selected,
  onSelect,
  onClose,
}: {
  open: boolean;
  options: BusinessCategoryOption[];
  selected: BusinessCategoryOption | null;
  onSelect: (option: BusinessCategoryOption) => void;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        backgroundColor: "rgba(0,0,0,.45)",
        justifyContent: "flex-end",
      }}
    >
      <Tappable
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Close"
        style={{ flex: 1 }}
      >
        <View />
      </Tappable>
      <View
        style={{
          backgroundColor: sheetColor.surface,
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          paddingVertical: 12,
          maxHeight: "70%",
        }}
      >
        {options.map((option) => (
          <Tappable
            key={option.value}
            onPress={() => onSelect(option)}
            accessibilityRole="button"
            accessibilityState={{ selected: selected?.value === option.value }}
            style={{ paddingVertical: 14, paddingHorizontal: 22 }}
            pressedStyle={{ opacity: 0.7 }}
          >
            <Text
              style={[
                authText(authType.inputValue),
                {
                  color:
                    selected?.value === option.value ? sheetColor.frame : sheetColor.ink,
                },
              ]}
            >
              {option.label}
            </Text>
          </Tappable>
        ))}
      </View>
    </View>
  );
}
