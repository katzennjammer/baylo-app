import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { ApiError, apiV1, currentSession, request } from "./client";
import { getApiBase } from "./config";
import { getActingOrgId, setActingOrgId } from "./org-context";
import { prepareImage } from "../media/prepare-image";

/**
 * Organisations / MSMEs: creating one, listing the ones you may act as, and
 * switching context.
 *
 * ── THE DOCUMENT GOES UP AS MULTIPART, NOT THROUGH /api/upload ──────────────
 *
 * Every listing photo in this app is uploaded to /api/upload first and arrives
 * at its endpoint as a URL. A business document must NOT take that path, and
 * the server's own note says why: /api/upload writes public assets, so a DTI
 * registration carrying somebody's home address would be world-readable at a
 * guessable URL for the whole time it sat in the review queue — and would stay
 * there if the applicant abandoned the form. It goes straight to the
 * organisations endpoint in the request body and is destroyed on decision.
 *
 * Which means this module uses the multipart path in ./client rather than the
 * ordinary JSON one. Same reason /api/v1/id-verification does.
 */

export const ORGANIZATIONS_KEY = ["organizations"] as const;

/** Always "OWNER" since schema v2 (staff were removed). */
export type OrgMemberRole = "OWNER";
export type OrgVerificationStatus = "PENDING" | "VERIFIED" | "REJECTED";

export interface ActingOrg {
  id: string;
  /**
   * The org's backing account -- the id its storefront profile is read by.
   * Optional: a server from before the storefront does not send it, and the
   * Profile tab then keeps showing the person's own profile.
   */
  orgUserId?: string;
  name: string;
  logoUrl: string | null;
  role: OrgMemberRole;
  verified: boolean;
  verificationStatus?: OrgVerificationStatus;
  /**
   * Non-null when this org may not post: the server's own sentence, shown
   * verbatim before the post wizard opens. Only a VERIFIED org posts as
   * itself. Absent from a server older than 24 Sep 2026.
   */
  postingRefusal?: { code: OrgPostingRefusalCode; message: string } | null;
  /**
   * The SHOP's Leaf balance, not the person's. Sent only in this list -- the
   * caller's own ACTIVE memberships -- so it is never public. Absent from a
   * server older than 25 Sep 2026, and then nothing draws it.
   */
  leaves?: number;
  /** The DTI number as typed. Owner-only; since 1 Dec 2026. */
  dtiRegistrationNumber?: string | null;
  businessCategory?: string;
}

/** The 403 codes POST /api/items uses to refuse posting as an unverified org. */
export const ORG_VERIFICATION_PENDING = "ORG_VERIFICATION_PENDING";
export const ORG_VERIFICATION_REJECTED = "ORG_VERIFICATION_REJECTED";
export type OrgPostingRefusalCode = typeof ORG_VERIFICATION_PENDING | typeof ORG_VERIFICATION_REJECTED;

export function isOrgPostingRefusal(e: unknown): e is ApiError {
  return (
    e instanceof ApiError &&
    e.status === 403 &&
    (e.code === ORG_VERIFICATION_PENDING || e.code === ORG_VERIFICATION_REJECTED)
  );
}

/**
 * POST /api/items refusing the OWNER of an approved shop who posted as
 * themselves without a verified ID (16 Oct 2026): post as the shop. The server
 * never switches the author on its own; the post screen asks.
 */
export const ORG_CONTEXT_REQUIRED = "ORG_CONTEXT_REQUIRED";

export function isOrgContextRequired(e: unknown): e is ApiError {
  return e instanceof ApiError && e.status === 403 && e.code === ORG_CONTEXT_REQUIRED;
}

export interface BusinessCategoryOption {
  value: string;
  label: string;
}

export interface OrganizationsPayload {
  organizations: ActingOrg[];
  businessCategories: BusinessCategoryOption[];
  /**
   * Whether this person's own ID is verified (11 Dec 2026). A shop is
   * checked against its owner's verified ID, so the form asks for that first.
   * Absent from an older server.
   */
  ownerIdVerified?: boolean;
  /** The certificate is checked automatically when sent. False: an admin reviews it. */
  autoCheck?: boolean;
  limits: { maxNameLength: number; maxImageBytes: number; maxDtiLength?: number };
}

/**
 * The organisations this person may act as, plus the vocabulary the creation
 * form needs.
 *
 * THE CATEGORY LIST COMES FROM THE SERVER and is not compiled in, unlike
 * CATEGORY_LABELS in ./post. That duplication is justified there because the
 * post wizard has to paint nineteen chips before any request has happened; this
 * form has already made a request by the time it renders, so there is nothing
 * to gain from a second copy that can go stale against the enum.
 */
export function useOrganizations(enabled = true, accessToken?: string | null) {
  return useQuery({
    // The token is part of the key. During signup this hook runs with the
    // held-but-uninstalled token and from inside the app it runs with none, and
    // those are two different requests -- sharing a cache entry would serve one
    // context's answer to the other.
    queryKey: accessToken ? [...ORGANIZATIONS_KEY, "signup"] : ORGANIZATIONS_KEY,
    queryFn: () =>
      apiV1<OrganizationsPayload>("/api/v1/organizations", {
        // Only during signup, where `memory` is empty and the interceptor has
        // nothing to attach. See CreateOrganizationInput.accessToken.
        ...(accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : {}),
      }),
    enabled,
    // Memberships change when somebody else acts — an owner removing you, an
    // invitation arriving. Short, because the context switcher reading a stale
    // list is how you end up offering an org the next request will refuse.
    staleTime: 30_000,
  });
}

export interface CreateOrganizationInput {
  name: string;
  businessCategory: string;
  /**
   * The DTI registration number, as typed. REQUIRED by the server, which only
   * checks its shape -- a reviewer compares it against the document photo.
   */
  dtiRegistrationNumber: string;
  /** The local URI of the photographed DTI/SEC registration or permit. */
  documentUri: string;
  /**
   * The access token to present, when there is no INSTALLED session to read.
   *
   * ── THE SIGNUP FLOW IS THE REASON THIS EXISTS ───────────────────────────
   *
   * During registration the app holds a real, valid session and deliberately
   * does NOT install it: the (auth) guard redirects the instant a session
   * exists, which would throw somebody into the app mid-signup. The register
   * screen's own note explains it, and `resendVerification()` already takes a
   * token for exactly the same reason.
   *
   * So this endpoint has to be callable with a token that `currentSession()`
   * cannot see. Omitted from inside the app, where a session IS installed and
   * the ordinary Bearer attachment applies.
   */
  accessToken?: string;
}

export interface CreatedOrganization {
  organizationId: string;
  name: string;
  verificationStatus: OrgVerificationStatus;
  verified: boolean;
  /** The server's own sentence about the shop's state. Shown verbatim. */
  notice: string;
  /** Welcome points paid to the shop when it was verified on the spot. */
  welcomeLeaves?: number;
}

/**
 * Register an organisation. The caller becomes its first OWNER.
 *
 * The response is deliberately read for its `notice` rather than having the
 * client compose one. "You can post as it once we have checked your business
 * document" is a statement about
 * server behaviour, and a client that writes its own version of it is a client
 * that will still be saying it after the behaviour changes.
 */
export async function createOrganization(
  input: CreateOrganizationInput,
): Promise<CreatedOrganization> {
  // Either an installed session, or the one the signup flow is holding.
  if (!input.accessToken && !currentSession()) {
    throw new ApiError(401, "UNAUTHENTICATED", "Sign in to continue");
  }

  // Resized to a JPEG with the `document` preset, so the registration's text
  // stays readable and the request still fits under Vercel's 4.5 MB limit.
  const image = await prepareImage(input.documentUri, "document");
  const form = new FormData();
  form.append("name", input.name);
  form.append("businessCategory", input.businessCategory);
  form.append("dtiRegistrationNumber", input.dtiRegistrationNumber);
  form.append("file", {
    uri: image.uri,
    name: "business-document.jpg",
    type: image.type,
  } as unknown as Blob);

  // This header is what authenticates the SIGNUP call, and it works because
  // during signup there is nothing to conflict with it. toHeaderRecord()
  // spreads the caller's headers first and then attaches `memory`'s token, so
  // an installed session would overwrite this one -- but during signup
  // `memory` is deliberately empty, so this is the only Authorization header
  // there is. From inside the app `accessToken` is omitted and the ordinary
  // attachment applies. The two paths never overlap.
  const res = await request("/api/v1/organizations", {
    method: "POST",
    body: form,
    ...(input.accessToken
      ? { headers: { Authorization: `Bearer ${input.accessToken}` } }
      : {}),
  });
  const payload = (await res.json()) as {
    data: CreatedOrganization | null;
    error: { code: string; message: string } | null;
  };
  if (!res.ok || !payload.data) {
    throw new ApiError(
      res.status,
      payload.error?.code ?? "INTERNAL_ERROR",
      payload.error?.message ?? "We could not register that.",
    );
  }
  return payload.data;
}

export function useCreateOrganization() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createOrganization,
    onSuccess: async (created) => {
      // Act as the new organisation straight away. The founder just told us
      // this is who they are here to be, and making them find a switcher to
      // say it a second time is the kind of step that gets a feature
      // abandoned between screens.
      await setActingOrgId(created.organizationId);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ORGANIZATIONS_KEY }),
        qc.invalidateQueries({ queryKey: ["profile"] }),
      ]);
    },
  });
}

// Organisation staff (members, invitations, roles) were removed in schema v2:
// the owner is the only person who acts as a shop. GET .../members still answers
// with the owner alone, and nothing here calls the retired write routes.

export interface UpdateOrganizationInput {
  /** An /api/upload URL, or null to clear. Omitted = unchanged. */
  logoUrl?: string | null;
  bannerUrl?: string | null;
  description?: string | null;
  /** Only while the shop is not yet verified; the server 409s after. */
  name?: string;
  businessCategory?: string;
  dtiRegistrationNumber?: string;
}

/**
 * The storefront's own settings. OWNER only; the server 404s anyone else.
 *
 * Images are uploaded through `uploadPhoto()` FIRST and arrive here as URLs --
 * the public path, like an avatar, because a logo and a banner exist to be
 * seen. The opposite of the business document above, which must never take it.
 */
export function useUpdateOrganization(organizationId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateOrganizationInput) =>
      apiV1(`/api/v1/organizations/${organizationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ORGANIZATIONS_KEY }),
        qc.invalidateQueries({ queryKey: ["profile"] }),
        // Cards carry the logo in owner.org.logoUrl.
        qc.invalidateQueries({ queryKey: ["home"] }),
        qc.invalidateQueries({ queryKey: ["browse"] }),
      ]);
    },
  });
}

/**
 * Switch which identity this client posts and trades as.
 *
 * Nothing is validated here and nothing can be: the membership lives on the
 * server and is re-read on every request. This sets the header the next
 * request will carry, and a revoked membership comes back as a 403 from
 * whatever that request was. See ./org-context.
 */
export async function switchToOrganization(organizationId: string | null): Promise<void> {
  await setActingOrgId(organizationId);
}

/** The absolute URL for an org logo, mirroring how avatars are resolved. */
export function orgLogoUrl(logoUrl: string | null): string | null {
  if (!logoUrl) return null;
  if (/^https?:\/\//i.test(logoUrl)) return logoUrl;
  return `${getApiBase().replace(/\/+$/, "")}${logoUrl}`;
}

/**
 * The shop this device is ACTING AS, or undefined in personal mode (16 Nov
 * 2026). For the screens that must show the shop's own things in shop mode:
 * Trades' "My listings", the stories row's own circle, sharing a story.
 * getActingOrgId() is read per render; every switch invalidates the queries,
 * which re-renders the callers.
 */
export function useActingShop(): ActingOrg | undefined {
  const { data } = useOrganizations();
  const id = getActingOrgId();
  return id ? data?.data.organizations.find((o) => o.id === id) : undefined;
}
