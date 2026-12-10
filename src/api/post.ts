import { useMutation, useQueryClient } from "@tanstack/react-query";

import { ApiError, apiV1, currentSession, legacyFailure, malformedResponse, readJson, request } from "./client";
import { getApiBase } from "./config";
import { prepareImage, type PreparedImage } from "../media/prepare-image";
import type { SafeZoneHub } from "./types";

/**
 * The endpoints the listing wizard talks to.
 *
 * They do not share a response shape, and this module does not pretend they do.
 * Legacy routes answer bare JSON; v1 routes use the `{ data, error, meta }`
 * envelope that `apiV1` unwraps. What IS unified here is the failure type —
 * everything below throws `ApiError`, so a screen branches on `.status` and
 * `.retryAfter` rather than on which generation of the API it happened to be
 * talking to.
 *
 *   POST /api/upload           multipart, images only, 10 MB, 30/hour
 *   POST /api/ai/identify      category + condition + tags from the photo, 20/hour
 *   POST /api/ai/phash         duplicate detection, FAILS CLOSED, 20/hour
 *   GET  /api/v1/valuation     Baylo's standard Leaves estimate and its range
 *   POST /api/ai/valuation     the AI-assisted Leaves suggestion, cited, 10/hour
 *   GET  /api/v1/hubs          the 22 seeded Safe-Zone Hubs
 *   POST /api/items            creates the listing
 *
 * ── ORDER IS NOT NEGOTIABLE ─────────────────────────────────────────────────
 *
 * `identify` and `phash` both take an `imageUrl` and hand it to a server-side
 * fetcher, which means the photo has to be ON CLOUDINARY before either can run.
 * The pipeline is therefore upload → (identify ‖ phash), never in parallel with
 * the upload, and `src/post/photos.ts` is where that sequencing lives.
 *
 * The upload route strips EXIF with sharp before the bytes ever reach
 * Cloudinary — it decodes and re-encodes without metadata, so the ORIGINAL
 * stored object is already free of the GPS coordinates a phone writes into
 * every photo taken at home. NOTHING in this app may upload to Cloudinary by
 * any other path. A direct signed upload would be faster and would ship a
 * seller's home address with it.
 */

/* ──────────────────────────── taxonomy ──────────────────────────────── */

/** The server's enum, in the order `/api/ai/identify` validates against. */
export const CATEGORIES = [
  "ELECTRONICS",
  "CLOTHING",
  "BAGS",
  "BEAUTY",
  "ACCESSORIES",
  "FURNITURE",
  "BOOKS",
  "GAMING",
  "SPORTS",
  "BIKES",
  "TOYS",
  "TOOLS",
  "MUSIC",
  "ART",
  "COLLECTIBLES",
  "PETS",
  "PLANTS",
  "FOOD",
  "OTHER",
] as const;

export type Category = (typeof CATEGORIES)[number];

/**
 * Labels, copied from `@/lib/v1/taxonomy` on the server.
 *
 * DUPLICATED ON PURPOSE, and it is the only duplication in this file. The two
 * endpoints this flow uses that return a category — identify and valuation —
 * disagree about whether they send a label: valuation sends `categoryLabel`,
 * identify sends the bare enum. The picker on step 2 has to render nineteen
 * options before either call has happened, so it cannot wait for a label it
 * will only be given for one of them. Where a server label IS present it wins;
 * this is the fallback and the picker's source.
 */
export const CATEGORY_LABELS: Record<Category, string> = {
  ELECTRONICS: "Electronics",
  CLOTHING: "Fashion",
  BAGS: "Bags",
  BEAUTY: "Beauty",
  ACCESSORIES: "Accessories",
  FURNITURE: "Home & Garden",
  BOOKS: "Books & Media",
  GAMING: "Gaming",
  SPORTS: "Sports",
  BIKES: "Bikes",
  TOYS: "Kids & Toys",
  TOOLS: "Tools & DIY",
  MUSIC: "Music",
  ART: "Art & Crafts",
  COLLECTIBLES: "Collectibles",
  PETS: "Pets",
  PLANTS: "Plants",
  FOOD: "Food",
  OTHER: "Miscellaneous",
};

/**
 * The five conditions, in the spec's order, with the spec's own descriptions.
 *
 * ALWAYS ALL FIVE, NEVER A PICKER — the spec is explicit, and the reason is
 * that the difference between Good and Fair is the difference between a trade
 * that completes and one that ends in an argument at the meetup. A picker hides
 * four of the five descriptions behind a tap.
 */
export const CONDITIONS = [
  { value: "NEW", label: "New", description: "Never used, tags may still be on" },
  { value: "LIKE_NEW", label: "Like new", description: "Used once or twice, no marks" },
  { value: "GOOD", label: "Good", description: "Used often, works as it should" },
  { value: "FAIR", label: "Fair", description: "Clear wear or small damage, still usable" },
  { value: "POOR", label: "Poor", description: "Needs repair, say what is wrong in your title" },
] as const;

export type Condition = (typeof CONDITIONS)[number]["value"];

export const conditionLabel = (c: Condition): string =>
  CONDITIONS.find((x) => x.value === c)?.label ?? c;

export const categoryLabel = (c: string): string =>
  CATEGORY_LABELS[c as Category] ?? c;

/* ──────────────────────────── 1. upload ─────────────────────────────── */

export interface UploadResult {
  url: string;
  width: number;
  height: number;
}

/**
 * One photo, to Cloudinary, through our own route.
 *
 * React Native's `FormData` takes `{ uri, name, type }` rather than a `Blob`,
 * and the native networking layer streams the file off disk from that uri. It
 * is the only form that works here: `fetch(uri).then(r => r.blob())` loads the
 * whole image into JS memory first, which on a 12 MP photo is a 40 MB string
 * on the bridge before a single byte has left the device.
 *
 * `Content-Type` IS DELIBERATELY NOT SET. The transport fills it in with the
 * multipart boundary it generated; setting it by hand overwrites that with a
 * boundary-less header and the server's `formData()` parse fails on every
 * upload. This is the single most common way this call breaks.
 *
 * This says `fetch`, but `request()` routes a body holding a `uri` part over
 * XHR instead — `globalThis.fetch` is Expo's on SDK 57 and its encoder cannot
 * serialise one. See sendMultipart() in ./client. Until that routing existed
 * this function was quietly broken, which nobody noticed because the only
 * caller is the 401 fallback below.
 *
 * The photo is shrunk to a JPEG first (see prepareImage()), so what is sent is
 * never the original file and always fits under Vercel's 4.5 MB request limit.
 */
export async function uploadPhoto(
  uri: string,
  signal?: AbortSignal,
): Promise<UploadResult> {
  return sendPhoto(await prepareImage(uri, "photo"), signal);
}

/** Throws the cancellation an abort during the resize would otherwise skip. */
function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new ApiError(0, "ABORTED", "Upload cancelled.");
}

async function sendPhoto(image: PreparedImage, signal?: AbortSignal): Promise<UploadResult> {
  throwIfAborted(signal);
  const form = new FormData();
  // The cast is React Native's file descriptor, which the DOM FormData types do
  // not describe. The runtime accepts it; TypeScript's lib.dom does not know it.
  form.append("file", { uri: image.uri, name: image.name, type: image.type } as unknown as Blob);

  const res = await request("/api/upload", { method: "POST", body: form, signal });
  if (!res.ok) return legacyFailure(res, "Upload failed");

  return readJson<UploadResult>(res, "/api/upload");
}

/**
 * The same upload, with a REAL percentage.
 *
 * ── WHY XMLHttpRequest, IN AN APP THAT USES fetch EVERYWHERE ELSE ───────────
 *
 * `fetch` has no upload progress event — not in React Native and not in the
 * browser. The spec's photo caption is `uploading · 62%` over a 3 px
 * determinate bar, and there are exactly two ways to put a number there: read
 * it from the request, or invent it. Inventing it is a progress bar that lies
 * about a 40-second upload on a bad connection, which is the one moment a
 * person is deciding whether the app is working. React Native's XHR implements
 * `upload.onprogress` against the same native networking stack `fetch` sits on,
 * so this is the same request with the event attached.
 *
 * ── WHAT IT GIVES UP, AND HOW THAT IS PAID FOR ──────────────────────────────
 *
 * The Bearer token here is read straight from the session mirror, so this path
 * does NOT have `request()`'s refresh-on-401. Rather than reimplement the
 * refresh — two copies of that logic is how a token family ends up killed by a
 * replay — a 401 falls through to `sendPhoto()`, which is the fetch path and
 * does refresh. The bar stops moving for that one retry. That is honest: the
 * upload genuinely restarted.
 *
 * `credentials: "omit"` has no XHR equivalent; `withCredentials = false` is the
 * same instruction, set explicitly because the whole client depends on no
 * cookie ever entering the jar. See the note at the top of `client.ts` for what
 * a stray cookie would do to `resolveSession()`.
 */
/** The most a request's sent bytes may claim. The server's reply is the last 1%. */
const SENT_CEILING = 0.99;

export async function uploadPhotoWithProgress(
  uri: string,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<UploadResult> {
  // Resized before the bar starts: the percentage is of the bytes actually sent.
  const image = await prepareImage(uri, "photo");
  throwIfAborted(signal);

  const base = getApiBase();
  const token = currentSession()?.accessToken ?? null;

  // No base or no token: there is nothing this path can do that the fetch path
  // cannot do better, including producing the CONFIG_ERROR with the gear in it.
  if (!base || !token) return sendPhoto(image, signal);

  return new Promise<UploadResult>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const form = new FormData();
    form.append("file", { uri: image.uri, name: image.name, type: image.type } as unknown as Blob);

    const abort = () => xhr.abort();
    signal?.addEventListener("abort", abort);
    const done = () => signal?.removeEventListener("abort", abort);

    xhr.open("POST", `${base}/api/upload`);
    xhr.withCredentials = false;
    xhr.setRequestHeader("Accept", "application/json");
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    // Content-Type is NOT set. React Native fills in the multipart boundary it
    // generated; overwriting it with a boundary-less header makes the server's
    // formData() parse fail on every single upload.

    // ── THE NATIVE COUNTER IS NOT BOUNDED BY THE TOTAL ──
    //
    // `loaded` can run past `total`: when the native stack sends the body a
    // second time on one request (a transparent resend on a fresh connection),
    // the byte counter keeps climbing while `total` stays the size of ONE copy.
    // Passing `loaded / total` through is how the caption read 200%. Bytes past
    // the total are the resend, so they count as progress through the current
    // copy; an Android-style retry that restarts the counter at 0 is covered by
    // never moving backwards.
    //
    // And the last byte leaving the phone is not the upload finishing — the
    // server still has to store the photo and answer. Sent bytes therefore stop
    // at SENT_CEILING; only the caller's `progress: 1` after a 2xx means done.
    let reported = 0;
    xhr.upload.onprogress = (e) => {
      if (!e.lengthComputable || e.total <= 0) return;
      const sent = e.loaded > e.total ? e.loaded % e.total : e.loaded;
      const fraction = Math.min(SENT_CEILING, sent / e.total);
      if (fraction <= reported) return;
      reported = fraction;
      onProgress(fraction);
    };

    xhr.onload = () => {
      done();
      if (xhr.status === 401) {
        // The token aged out mid-upload. Hand it to the path that can refresh.
        sendPhoto(image, signal).then(resolve, reject);
        return;
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        let body: { error?: string } = {};
        try {
          body = JSON.parse(xhr.responseText) as { error?: string };
        } catch {
          /* A non-JSON body from a proxy or a crash. The status is the fact. */
        }
        const header = xhr.getResponseHeader("Retry-After");
        const retryAfter = header ? Number(header) : null;
        reject(
          new ApiError(
            xhr.status,
            xhr.status === 429 ? "RATE_LIMITED" : "REQUEST_FAILED",
            body.error ?? "Upload failed",
            [],
            retryAfter !== null && Number.isFinite(retryAfter) ? retryAfter : null,
          ),
        );
        return;
      }
      try {
        resolve(JSON.parse(xhr.responseText) as UploadResult);
      } catch {
        reject(malformedResponse(xhr.status, "/api/upload"));
      }
    };

    xhr.onerror = () => {
      done();
      reject(new ApiError(0, "NETWORK_ERROR", "Could not reach the server."));
    };
    xhr.onabort = () => {
      done();
      reject(new ApiError(0, "ABORTED", "Upload cancelled."));
    };

    xhr.send(form);
  });
}

/* ─────────────────────────── 2. identify ────────────────────────────── */

export interface IdentifyResult {
  /** "" when the model could not make out the photo. THE FAILURE SIGNAL. */
  name: string;
  category: Category;
  condition: Condition;
  tags: string[];
  brand?: string | null;
  brandEvidence?: string | null;
  /** The photo looks perishable (food, drinks, produce, flowers). A suggestion. */
  perishable?: boolean;
  /** For a perishable: how many / how much the photo shows, when it can tell. */
  quantity?: number | null;
  unit?: "PCS" | "KG" | "LITERS" | null;
  /** 0..100 for the condition guess. Absent on older servers. */
  conditionConfidence?: number | null;
  /**
   * False when the photo model was not confident about the condition
   * (3 Dec 2026): `condition` is then the neutral GOOD and the step asks the
   * person to check it. Absent on older servers.
   */
  conditionSure?: boolean;
  /** 0..100 for `category` (Baylo's own model, 29 Nov 2026). Absent on older servers. */
  categoryConfidence?: number;
  /** The model's three best categories with their confidence, best first. */
  categoryTop3?: { category: Category; confidence: number }[];
  /**
   * A short description of what the photo shows (10 Dec 2026), written by
   * Claude on the server. Null or absent when it was not written; the box
   * then stays as it was.
   */
  description?: string | null;
  /** Who wrote `name` and `description`: "claude" or "baylo-model". Absent on older servers. */
  textBy?: "claude" | "baylo-model";
  /** Who chose `category`: "baylo-model", or "claude" only when the server's fallback is on. */
  categoryBy?: "claude" | "baylo-model";
}

/**
 * What the photo is.
 *
 * ── TWO WAYS TO FAIL, ONE MEANING ───────────────────────────────────────────
 *
 * A vision call that THROWS server-side (outage, no API credit) is a 503 since
 * 27 Sep 2026, and throws here. It used to be a 200 carrying
 * `{ name: "", category: "OTHER", ... }`, which kept the wizard moving but
 * hid a whole evening of identification silently failing on an unfunded key.
 *
 * A model that answers but cannot read the photo is still a 200 with an EMPTY
 * `name`. `detectionFailed()` below is where that reading lives.
 *
 * Callers treat both the same way -- see useDetection(), where a throw and an
 * empty name both land on "Tell us what it is". A listing flow must never
 * dead-end on an AI outage; it asks the user to type instead.
 *
 * A 429 is still a real 429 and still throws, with Retry-After attached.
 */
export async function identifyPhoto(
  imageUrl: string,
  /** The listing's other uploaded photos, two at most; only the condition guess reads them (3 Dec 2026). */
  moreImageUrls: string[] = [],
  signal?: AbortSignal,
): Promise<IdentifyResult> {
  const res = await request("/api/ai/identify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    // An older server ignores the extra field.
    body: JSON.stringify(moreImageUrls.length > 0 ? { imageUrl, moreImageUrls: moreImageUrls.slice(0, 2) } : { imageUrl }),
    signal,
  });
  if (!res.ok) return legacyFailure(res, "Could not identify this photo");

  return readJson<IdentifyResult>(res, "/api/ai/identify");
}

/** The one reading of "identify did not work". Empty name, nothing else. */
export const detectionFailed = (r: IdentifyResult | null): boolean =>
  !r || r.name.trim().length === 0;

/* ───────────────────────────── 3. phash ─────────────────────────────── */

export type PhashStatus = "passed" | "warned" | "failed" | "self";

export interface PhashResult {
  /** The 64-bit dHash. Sent back to /api/items so the next upload can match it. */
  hash: string | null;
  status: PhashStatus;
  /** Present on self / warned / failed. The listing this photo matched. */
  matchedItemId?: string;
  distance?: number;
  /**
   * How sure the server is (0..100) that this is ANOTHER trader's photo, from
   * Baylo's own image model (29 Nov 2026). On warned/failed. Older servers
   * send none.
   */
  confidencePct?: number;
  /** On `self`: the photo looks like the same item as one of your active listings (another angle). */
  sameItem?: { itemId: string; title: string; similarityPct: number };
}

/**
 * The duplicate check. **FAILS CLOSED.**
 *
 * Any error, timeout, or non-response resolves to `failed` — not to `passed`.
 * That is a product decision the server has already made (a Claude error in
 * Stage 2 sets `aiConfirmed = true`), and this client must not undo it by
 * treating a thrown fetch as "nothing to report". `checkDuplicate` below
 * therefore never throws for a network reason: it returns `failed`.
 *
 * The one exception is a 429, which is re-thrown. A rate limit is not a verdict
 * about the photo — turning it into `failed` would tell a user their own
 * camera roll was a duplicate because they had been quick with the last four
 * photos. The caller shows the countdown and offers a re-check.
 *
 * ── WHAT THE COPY HAS TO CARRY, AND WHY ─────────────────────────────────────
 *
 * Because it fails closed, a real share of blocks are honest photos. The
 * spec's `failed` copy is written for that: it describes what the CHECK did
 * rather than what the user did, names the innocent explanation beside the
 * guilty one, and admits the check can be wrong before the user has to argue.
 * None of that is decoration — it is the price of the fail-closed default.
 */
export async function checkDuplicate(
  imageUrl: string,
  signal?: AbortSignal,
): Promise<PhashResult> {
  let res: Response;
  try {
    res = await request("/api/ai/phash", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageUrl }),
      signal,
    });
  } catch (cause) {
    // An abort is the wizard tearing the photo down, not a verdict. Re-thrown so
    // the caller can drop the result instead of rendering a block on a photo
    // that no longer exists.
    if (signal?.aborted) throw cause;
    return { hash: null, status: "failed" };
  }

  if (res.status === 429) return legacyFailure(res, "Too many checks. Try again shortly.");
  if (!res.ok) return { hash: null, status: "failed" };

  try {
    const body = (await res.json()) as Partial<PhashResult>;
    const status = body.status;
    if (status !== "passed" && status !== "warned" && status !== "failed" && status !== "self") {
      return { hash: null, status: "failed" };
    }
    return {
      hash: typeof body.hash === "string" ? body.hash : null,
      status,
      matchedItemId: typeof body.matchedItemId === "string" ? body.matchedItemId : undefined,
      distance: typeof body.distance === "number" ? body.distance : undefined,
      confidencePct: typeof body.confidencePct === "number" ? body.confidencePct : undefined,
      sameItem:
        body.sameItem && typeof body.sameItem.itemId === "string" && typeof body.sameItem.title === "string"
          ? body.sameItem
          : undefined,
    };
  } catch {
    return { hash: null, status: "failed" };
  }
}

/**
 * WHETHER THE SERVER CAN ISSUE A DUPLICATE REFERENCE CODE, AND TAKE AN APPEAL.
 *
 * The spec's `failed` panel ends with a `REFERENCE` label and a `DUP-4193-KQ`
 * code, and a text button — "This photo is mine — get it checked" — that files
 * the block for human review. NEITHER IS RETURNED by /api/ai/phash. Its response
 * is `{ hash, status, matchedItemId, distance }` and there is no appeal route
 * anywhere in the API.
 *
 * Both are built and both are behind this flag, OFF, because the alternatives
 * are worse than an absent row:
 *
 *   — Generating the code on the device would print an identifier support
 *     cannot look up. The code's entire job is to let a person find the
 *     decision without the user having to describe it; a client-side one is a
 *     decoration that reads like a promise.
 *   — Wiring the appeal to any existing endpoint would mean showing "Sent. A
 *     person will look at this photo within one working day" when nothing was
 *     sent.
 *
 * Turning this on needs two things from the server, and nothing from this app
 * beyond flipping the flag: a stable `reference` string on the phash response
 * for any non-`passed` verdict, and a route that accepts one.
 */
export const PHASH_APPEAL_SUPPORTED = false;

/* ──────────────────────────── 4. valuation ──────────────────────────── */

export interface ValuationPayload {
  suggestedLeaves: number;
  min: number;
  max: number;
  /** The bounds the final value must fall inside. THE SLIDER'S STOPS. */
  allowed: { min: number; max: number };
  /**
   * "ai_market" never comes from /api/v1/valuation; it is set on the copy the
   * wizard builds from an AI result (see `activeValuation` in post/state).
   */
  valuationSource: "comparables" | "category_band" | "ai_market";
  /** How many settled trades fed the comparables path. 0 on the band path. */
  sampleSize: number;
  category: string;
  categoryLabel: string;
  condition: string;
  conditionLabel: string;
  comparables: { label: string; sublabel: string; leaves: string }[];
  basis: string;
}

/**
 * POST /api/ai/valuation.
 *
 * Claude finds online listings and their peso asking prices for the title,
 * category and condition (never the photo). The SERVER takes the median price,
 * finds its price level for the category (Low / Typical / High / Premium), and
 * gives that level's fixed point in the range /api/v1/valuation gives. Same
 * price, same Leaves. The bracket and review rules run on the server as before.
 *
 *   "ai"        use `valuation.suggestedLeaves` and `allowed`, show the
 *               explanation and sources, and send `ticket` with createItem so
 *               the listing is created with exactly this number.
 *   "fallback"  no AI number. The wizard keeps the standard estimate and must
 *               label it as such, never as an AI result.
 *
 * A thrown ApiError (503 AI_UNAVAILABLE, 429, offline) is treated exactly like
 * "fallback" by the caller.
 */
export type AiValuationResult =
  | {
      status: "ai";
      valuation: {
        suggestedLeaves: number;
        min: number;
        max: number;
        allowed: { min: number; max: number };
        valuationSource: "ai_market";
      };
      /** The online asking prices. `typicalPhp` (the median) picks the level. */
      market: { typicalPhp: number; lowPhp: number; highPhp: number; listingCount: number };
      level: {
        index: 0 | 1 | 2 | 3;
        name: "Low" | "Typical" | "High" | "Premium";
        categoryLabel: string;
        /** [Low→Typical, Typical→High, High→Premium], pesos. */
        cutoffsPhp: [number, number, number];
        /** All four levels and their Leaves for this category and condition. */
        levels: { name: string; leaves: number }[];
      };
      note: string;
      sources: { title: string; url: string; pricePhp: number }[];
      checkedAt: string;
      ticket: string;
      expiresAt: string;
    }
  | {
      status: "fallback";
      reason: "INSUFFICIENT_SOURCES" | "INVALID_AI_RESPONSE" | "AI_UNAVAILABLE";
      message: string;
    };

export async function fetchAiValuation(input: {
  title: string;
  category: Category;
  condition: Condition;
}): Promise<AiValuationResult> {
  const path = "/api/ai/valuation";
  // Up to a minute: the price check opens shop pages, which takes longer
  // than the app's usual 30 seconds. The server gives up at 50.
  const res = await request(
    path,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    { timeoutMs: 60_000 },
  );
  if (!res.ok) await legacyFailure(res, "AI valuation is unavailable right now");
  return readJson<AiValuationResult>(res, path);
}

/**
 * A 409 from createItem whose ticket did not verify: expired, or the title,
 * category or condition changed after the estimate. Nothing was created; the
 * wizard re-values and the person posts again.
 */
export const isValuationTicketInvalid = (e: unknown): boolean =>
  e instanceof ApiError && e.status === 409 && e.code === "VALUATION_TICKET_INVALID";

/**
 * The suggested value, and the band around it the server will accept.
 *
 * `allowed` is not advice. The create handler recomputes the same suggestion
 * from the same (category, condition) and rejects anything outside ±25% of it,
 * so the slider's ends and the server's guard are the same arithmetic run
 * twice. THE SLIDER MUST NOT LET A USER SELECT A VALUE OUTSIDE `allowed` —
 * that is the whole reason the band is drawn as the track rather than as a
 * limit the user discovers by being refused.
 *
 * ── PASSING `itemId` SPENDS THE LISTING'S ONE RE-VALUATION ───────────────────
 *
 * Before the model runs, and irreversibly. It is omitted for a new listing —
 * there is nothing to spend it against — and passed only when step 4 is
 * reached from an existing listing and the user has asked for a fresh number.
 * A 409 CONFLICT means it was already spent; `meta.maxRevaluations` and the
 * message carry the detail the "You have used your one re-valuation" panel
 * renders.
 */
export async function fetchValuation(
  category: Category,
  condition: Condition,
  itemId?: string,
): Promise<ValuationPayload> {
  const q = new URLSearchParams({ category, condition });
  if (itemId) q.set("itemId", itemId);
  const { data } = await apiV1<ValuationPayload>(`/api/v1/valuation?${q.toString()}`);
  return data;
}

/** A 409 from `fetchValuation` means the one re-valuation is already spent. */
export const isRevaluationSpent = (e: unknown): boolean =>
  e instanceof ApiError && e.status === 409;

/* ────────────────────────────── 5. hubs ─────────────────────────────── */

export interface HubsPayload {
  hubs: SafeZoneHub[];
  cities: string[];
}

/**
 * Every ACTIVE hub. Not paginated — it is a curated table of 22 rows.
 *
 * This is the same endpoint and the same query key the marketplace map uses, so
 * a session that has opened the map has this cached and the hub step paints
 * with no request. Deliberately NOT wrapped in its own `useQuery` here: the
 * step calls `useHubs()` from `./hubs`, and a second hook over the same URL
 * with a different key would be a second fetch for the same 22 rows.
 */

/* ────────────────────────── 6. create the item ──────────────────────── */

export interface CreateItemInput {
  title: string;
  description: string;
  category: Category;
  condition: Condition;
  valueLeaves: number;
  /**
   * The ticket from fetchAiValuation, when the value step showed an AI
   * suggestion for exactly this title, category and condition. Omitted, the
   * server judges the value against its standard estimate.
   */
  valuationTicket?: string;
  images: string[];
  /** "What are you hoping to get?" — free text, optional. */
  wantedItems: string | null;
  /**
   * The lead photo's dHash. Still sent, because the server keeps a lead-hash
   * column the web wizard reads back in its edit mode.
   */
  imageHash: string | null;
  /**
   * ONE HASH PER PHOTO, POSITIONALLY ALIGNED WITH `images`.
   *
   * This is what the duplicate check actually scans. Sending only the lead hash
   * put one image per listing into the pool, so re-posting a listing's second
   * or third photo matched nothing — a bypass that cost nothing to find.
   *
   * NULLS ARE KEPT, NOT FILTERED. /api/ai/phash answers `{ hash: null,
   * status: "passed" }` when it could not fetch or decode an image. Dropping
   * that entry would shift every later hash one place left and bind it to the
   * wrong photo, and the server writes these by index.
   */
  imageHashes: (string | null)[];
  /** Max 5. `resolveHubIds` rejects a sixth and the item is not created. */
  hubIds: string[];
  /**
   * The categories the poster will take in return — step 5's chip group.
   *
   * THIS EXISTED IN THE WIZARD AND WAS NEVER SENT. `returnCategories` has been
   * collected on step 5 since the flow was built and then dropped on the floor
   * at submit, so the answer people gave went nowhere. It is now the matcher's
   * input server-side: it is what decides who gets told about a new listing.
   *
   * Capped at 6 by the server. Not perishable-only -- a standard listing is
   * just as likely to name what it wants back.
   */
  lookingForCategories: Category[];
  /** "Comes with": what the owner will bring ("Charger", "Box"). */
  included?: string[];
  /**
   * The perishable block, or omitted entirely for a standard listing.
   *
   * ALL OR NOTHING: the server refuses a quantity with no unit, a unit with no
   * quantity, a window on a non-perishable, and a perishable with no window.
   * Sending them as one optional object rather than four loose fields is what
   * makes those states unrepresentable here rather than merely refused there.
   */
  isPerishable?: boolean;
  quantity?: number | null;
  quantityUnit?: "KG" | "PCS" | "LITERS" | null;
  tradeWithinHours?: 6 | 24 | null;
}

/** What POST /api/items answers with. Only the id is read by this flow. */
export interface CreatedItem {
  id: string;
  title: string;
  valueLeaves: number | null;
  /** AVAILABLE, or PENDING_REVIEW when the owner's value went past the cap. */
  status?: string;
  /**
   * What happened to the value. `pending` is true exactly when the listing is
   * parked for review; `notice` is the server's own sentence for the dialog.
   * Absent on an older server, which never parks anything.
   */
  valueReview?: {
    decision: "suggested" | "lowered" | "raisedWithinCap" | "needsReview";
    pending: boolean;
    notice: string | null;
    /**
     * TRUE when this was a perishable whose value was lowered to the
     * unreviewed cap instead of being parked for review.
     *
     * A SEPARATE FLAG FROM `pending`, and never both: a clamped listing IS
     * live, which is the opposite of parked. The dialog styles it as
     * information rather than as a wait, and `clampNotice` is the server's own
     * sentence for it. Absent on an older server, which clamps nothing.
     */
    clamped?: boolean;
    clampNotice?: string | null;
    requestedLeaves?: number | null;
  };
  /** Set when the listing was posted for an organisation. Null for yourself. */
  postedAs?: { organizationId: string; name: string } | null;
}

/**
 * Creates the listing.
 *
 * `valueLeaves` is judged server-side against a suggestion this client is not
 * trusted to have reported honestly. Nothing is refused for being too high
 * any more: up to one bracket above the suggestion's goes live, and anything
 * above that is saved as asked and PARKED in `PENDING_REVIEW` — the response's
 * `valueReview` says which, and the posted dialog repeats it.
 *
 * `description` is sent as typed, and may be blank: the server writes a
 * standard listing's description from what it knows when it is blank or
 * short (see src/post/auto-description.ts for the preview of it).
 */
export async function createItem(input: CreateItemInput): Promise<CreatedItem> {
  // 60 s, not the 30 s default (10 Dec 2026): on a slow connection the post
  // went through while the app had already given up and said "try again",
  // and the retry made a second listing. The server now also answers a repeat
  // of the same post (same first photo, 15 minutes) with the listing it made.
  const res = await request(
    "/api/items",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    { timeoutMs: 60_000 },
  );
  if (!res.ok) return legacyFailure(res, "We could not post this just now.");
  return readJson<CreatedItem>(res, "/api/items");
}

/**
 * `createItem` as a mutation, so that the cache learns about the new listing
 * in the one place a listing is created.
 *
 * INVALIDATED, NOT INSERTED. The wizard knows the title and the photos, but
 * `valueLeaves` is re-derived on the server and the bracket every grid tile
 * is drawn from depends on it — so a hand-built cache entry would be a guess
 * that the next refetch corrects, visibly. Marking the three queries stale
 * makes the mounted marketplace and feed refetch at once (they sit under the
 * wizard, still mounted), which is why the item is already in the grid by the
 * time the wizard has slid away.
 *
 * `profile/me` is in the list because a post can move the viewer's reach:
 * greying on the marketplace is computed from that payload, and a listing
 * that changes it must not leave the grid drawn against the old one.
 */
export function useCreateItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createItem,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["browse"] });
      void qc.invalidateQueries({ queryKey: ["home"] });
      // The whole ["profile"] prefix, not just ["profile", "me"]: a listing
      // posted AS AN ORGANISATION lands on the shop's shelf, which the Profile
      // tab reads as ["profile", <orgUserId>] for a shop-only account.
      void qc.invalidateQueries({ queryKey: ["profile"] });
    },
  });
}

/* ─────────────────── the matched listing, for self / warned ─────────── */

export interface MatchedListing {
  id: string;
  title: string;
  image: string | null;
  /** AVAILABLE | TRADED | REMOVED — what the meta line is built from. */
  status: string;
  updatedAt: string;
  ownerLocation: string | null;
}

/**
 * The listing a duplicate check matched, for the `self` and `warned` panels.
 *
 * phash returns a `matchedItemId` and nothing else about it, and both panels
 * show the listing — the spec's whole argument for `self` is "it is from your
 * own listing BELOW", which needs a thumbnail and a title. One extra request,
 * made only when the verdict is not `passed`.
 *
 * A NULL RETURN IS NORMAL AND IS NOT AN ERROR. /api/v1/items/[id] answers 404
 * for a listing that has been removed, hidden by a moderator, or belongs to
 * someone in a block relationship with the viewer — and `warned` matches
 * another trader's listing, which is exactly where a block is possible. The
 * panels render without the card in that case; they must not render an error,
 * because the verdict about the photo is unchanged either way.
 */
export async function fetchMatchedListing(id: string): Promise<MatchedListing | null> {
  try {
    const { data } = await apiV1<{
      item: {
        id: string;
        title: string;
        images: string[];
        status: string;
        updatedAt: string;
        owner: { location: string | null };
      };
    }>(`/api/v1/items/${encodeURIComponent(id)}`);

    return {
      id: data.item.id,
      title: data.item.title,
      image: data.item.images[0] ?? null,
      status: data.item.status,
      updatedAt: data.item.updatedAt,
      ownerLocation: data.item.owner?.location ?? null,
    };
  } catch {
    return null;
  }
}
