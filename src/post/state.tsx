import { cleanIncluded } from "../lib/included";
import { createContext, useContext, useMemo, useReducer, type Dispatch } from "react";

import {
  CONDITIONS,
  type Category,
  type Condition,
  type IdentifyResult,
  type MatchedListing,
  type PhashStatus,
  type AiValuationResult,
  type ValuationPayload,
} from "../api/post";
import { rules } from "../theme/post-tokens";

/**
 * Everything the wizard knows, and the only place it changes.
 *
 * ── WHY A REDUCER AND NOT SEVEN SCREENS WITH SEVEN useStates ────────────────
 *
 * Because the steps are not independent. Detection on step 2 prefills the
 * condition on step 3; the condition on step 3 invalidates the valuation on
 * step 4; the valuation's band bounds the value the slider may reach; the value
 * and the hubs and the free text all have to survive being edited from the
 * review step and jumped back from. Held as local state that would be seven
 * components lifting props through a parent that owns them anyway — which is
 * this, with the transitions written down instead of implied.
 *
 * The second reason is the draft. It is saved on every step transition and
 * every field blur, and it is restored into a running wizard. Serialising one
 * object is a function; serialising seven components' worth of local state is a
 * convention nobody keeps.
 *
 * ── WHAT IS NOT IN HERE ─────────────────────────────────────────────────────
 *
 * Per-photo upload and duplicate-check PROGRESS. Those live on the photo rows
 * below because they belong to a photo, but the async machinery that drives
 * them is in `./photos.ts` — this file has no effects, no timers and no fetch.
 * It is a pure reducer, which is what makes the draft round-trip testable and
 * what keeps "what does Next do on step 4" answerable by reading one function.
 */

/* ──────────────────────────── the photo ─────────────────────────────── */

export type UploadState = "uploading" | "done" | "failed";

/** `idle` before the upload finishes — the check needs a Cloudinary URL. */
export type DupState = "idle" | "running" | PhashStatus;

export interface Photo {
  /** Local, stable across a re-order. Not the Cloudinary URL, which arrives late. */
  id: string;
  /** The file on the device. Survives a failed upload — that is the point. */
  localUri: string;
  /**
   * WHERE THE PHOTO CAME FROM, AND THE ONLY THING THE MARKER MEANS.
   *
   * "camera" earns the "Photographed in Baylo" mark. It is recorded at the
   * moment of capture and is never inferred later — a gallery photo that
   * happens to be a camera roll photo taken seconds ago is still `gallery`,
   * because the claim is about the path the bytes took, not about the item.
   */
  source: "camera" | "gallery";
  upload: UploadState;
  /** 0…1. Real, from the request's own upload progress — never simulated. */
  progress: number;
  /** Null until the upload lands. Both AI calls need it. */
  url: string | null;
  dup: DupState;
  /** The dHash, sent on to /api/items so the NEXT upload can match this one. */
  hash: string | null;
  /** Fetched only when the verdict is self or warned. */
  match: MatchedListing | null;
  /** 0..100 confidence it is another trader's photo, when the server said (29 Nov 2026). */
  confidencePct?: number | null;
  /** True when `self` means "looks like the same item as your active listing", not "the same photo". */
  sameItem?: boolean;
  /** Set when a photo was rejected for size or type before any request went out. */
  rejected: "too-large" | "unsupported" | null;
  /**
   * True when the duplicate check was refused with a 429. The photo stays
   * `running` — a rate limit is not a verdict — and this is what tells the
   * screens to offer "Check again" instead of a check that is not happening.
   * Optional so drafts and relists written before it read as false.
   */
  checkPaused?: boolean;
}

/**
 * Whether the duplicate check has come back at all.
 *
 * `idle` is before the upload lands, `running` is the request in flight.
 * Everything else is a verdict the server actually issued.
 */
export const dupSettled = (p: Photo): boolean =>
  p.dup !== "idle" && p.dup !== "running";

/**
 * Uploaded and not blocked — what the tiles, the draft sheet and detection are
 * about. Says nothing about whether the duplicate check has finished, because
 * none of those should sit and wait for it: the photo is on screen and the item
 * can be identified from it long before a verdict exists.
 */
export const isVisible = (p: Photo): boolean =>
  p.upload === "done" && p.url !== null && p.dup !== "failed";

/**
 * A photo that may become part of a listing. A blocked photo is held for its
 * panel and never posted.
 *
 * THE VERDICT MUST EXIST. This used to be `isVisible` — upload done and not
 * blocked — and the missing clause was a hole rather than a nicety. Step 0's
 * Next is gated on this predicate, so an unsettled photo enabled Next the
 * instant the upload landed; a quick tap through the wizard then posted before
 * the check returned, and `hash` is written by the SAME patch that writes the
 * verdict, so that listing was created with `imageHash: null`.
 *
 * A listing with no hash is not merely unchecked. It is invisible to every
 * future check as well, permanently — so each one that slips through makes the
 * next duplicate harder to catch. The check is worth the two seconds it costs;
 * a pool with holes in it is not worth having.
 */
export const isPostable = (p: Photo): boolean =>
  isVisible(p) && dupSettled(p);

/**
 * Step 0 is waiting on a verdict: nothing is postable yet, but something is
 * still being checked rather than merely failing.
 *
 * Drives the footer's own `detecting` register — a disabled Next that says why
 * it is disabled. A dead grey button with no sentence attached is the state
 * this replaces, and it read as a bug.
 */
export const isChecking = (p: Photo): boolean =>
  isVisible(p) && !dupSettled(p);

/** Still on its way: uploading, or uploaded and waiting on its verdict. */
export const isPending = (p: Photo): boolean =>
  !p.rejected && (p.upload === "uploading" || isChecking(p));

/**
 * Why a photo can never be posted as it stands, or null. Each one needs the
 * owner to act — retry or remove — so none of them may simply be left out.
 */
export type PhotoProblem = "rejected" | "failed" | "blocked";

export const photoProblem = (p: Photo): PhotoProblem | null =>
  p.rejected ? "rejected" : p.upload === "failed" ? "failed" : p.dup === "failed" ? "blocked" : null;

/**
 * EVERY PHOTO IS POSTABLE — the gate on the final Post.
 *
 * It used to post `photos.filter(isPostable)` with no gate, so a photo still
 * uploading, still being checked, failed or blocked was dropped without a word
 * and the listing went up one photo short. Now Post waits for the stragglers
 * and refuses until each problem photo is retried or removed. Step 0's Next
 * stays lenient on purpose: uploads carry on while the other steps are filled.
 */
export const photosReady = (photos: readonly Photo[]): boolean =>
  photos.length > 0 && photos.every(isPostable);

/* ────────────────────────── step 2, detection ───────────────────────── */

/**
 * `idle` before there is a photo to look at. `detecting` from the moment the
 * first upload lands. `failed` is reached two ways — an empty `name` from the
 * endpoint, or fifteen seconds of nothing — and looks identical either way,
 * because to the person filling in the form they ARE identical.
 */
/** The unit a perishable's quantity is counted in. Mirrors the server enum. */
export type QuantityUnit = "KG" | "PCS" | "LITERS";

/** How a unit reads on screen: "kg", "pcs", "L" — as in "3 pcs". The wire keeps the enum. */
export function unitLabel(unit: QuantityUnit): string {
  return unit === "KG" ? "kg" : unit === "PCS" ? "pcs" : "L";
}

/** The windows the wizard offers. The column is an Int and takes others. */
export type TradeWithinHours = 6 | 24;

export type DetectPhase = "idle" | "detecting" | "detected" | "corrected" | "failed";

export interface Detection {
  phase: DetectPhase;
  /** What the model said. Kept after a correction so "We thought: …" can be shown. */
  original: IdentifyResult | null;
  /** Ticks true at 8s: the framing line becomes "Still looking." */
  slow: boolean;
}

/* ─────────────────────────── the whole form ─────────────────────────── */

export interface PostState {
  /**
   * 0-indexed. FIVE steps since the redesign (30 Nov 2026): photos, details
   * (what it is and its condition), value (and what you want back), hubs,
   * review. `layout` marks a state written for the five; a draft without it
   * was saved by the seven-step build and has its step mapped on restore.
   */
  step: number;
  layout?: 5;
  /** The expired listing this draft relists (board 15c), if any. */
  relistOf?: string;
  /** The listing's own words. Optional; the title stands in when empty. */
  description: string;
  /**
   * The description the last photo detection wrote (10 Dec 2026), while the
   * box still holds exactly that. A new photo's answer replaces it; a typed
   * description is the person's and stays. Absent in older drafts.
   */
  descriptionFromPhoto?: string;
  /** "Comes with" (1 Dec 2026): what the owner will bring. Labels, at most 8. */
  included: string[];

  photos: Photo[];
  /** Which photo the hero and the step-2 reference tile show. */
  selectedPhoto: number;

  detection: Detection;

  category: Category | null;
  title: string;
  titleEdited: boolean;
  condition: Condition;
  /** True until the user touches step 3 — drives "We filled this in…". */
  conditionPrefilled: boolean;

  valuation: ValuationPayload | null;
  valuationPending: boolean;
  /** The user's number. Null means "use the suggestion untouched". */
  valueLeaves: number | null;
  /**
   * TRUE WHEN THE OWNER CHOSE "SET MY OWN VALUE". The typed field replaces the
   * slider and `valueLeaves` is no longer clamped to the band: lowering is
   * always allowed, raising up to ONE bracket above the suggestion's goes
   * live, and anything higher is saved as asked and parked for review. The
   * step says which of those the typed number is BEFORE the post, so nobody
   * finds out from a hidden listing. See `classifyValue()` in trade-rules.
   */
  ownValue: boolean;
  /** True once the one re-valuation is gone. Locks the slider flat. */
  revaluationSpent: boolean;
  /**
   * The AI-assisted suggestion for one exact (title, category, condition).
   *
   * Kept beside `valuation` rather than written over it: `valuation` is
   * Baylo's standard estimate, which is both the range the AI answer had to
   * fall inside and the fallback when there is no AI answer. Read the two
   * together through `activeValuation()`, never directly.
   *
   * `key` is what the AI was asked about (see `aiKeyOf`). The server's ticket
   * is only valid for those inputs, so a title, category or condition change
   * clears this (see `reduce`) rather than leaving a suggestion — and a
   * ticket — for a different item on screen.
   */
  aiValuation: AiValuationState | null;
  /** Why the last AI ticket was refused at post time; shown on the value step. */
  aiNotice: string | null;

  wanted: string;
  /**
   * The categories the poster will take back — step 5's chip group.
   *
   * IT NOW LEAVES THE DEVICE. This was collected here from the day the wizard
   * was built and then dropped at submit, so the answer went nowhere. It is
   * sent as `lookingForCategories` and is what the server's matcher reads to
   * decide who hears about the listing.
   */
  returnCategories: Category[];

  /**
   * Perishable: something with a shelf life, traded inside a window.
   *
   * ── THE FOUR FIELDS ARE ONE DECISION ────────────────────────────────────
   *
   * `isPerishable` false means the other three are not merely unset, they are
   * meaningless — the server refuses a window on a standard listing and a
   * quantity with no unit. They are held flat here because the reducer is
   * flat and the draft serialises one object, but every write goes through
   * `item-type/set`, which clears the other three when it turns this off.
   * That is what keeps an impossible combination unreachable from the UI
   * rather than merely refused by the API.
   *
   * ── WHAT PERISHABLE BUYS, SO THE STEP CAN SAY IT ────────────────────────
   *
   * Not a higher value. A perishable whose value lands more than one bracket
   * above the suggestion is CLAMPED to the cap and published, where a standard
   * listing would be parked for review. The trade is speed for ceiling, and
   * step 4 says so before the number is chosen rather than after.
   */
  isPerishable: boolean;
  /** Null is legitimate on a perishable — "a basket of calamansi" has no number. */
  quantity: string;
  quantityUnit: QuantityUnit;
  /** Perishable and its amount were preselected from the photo (not chosen). */
  perishablePrefilled?: boolean;
  /** 6 or 24. Only meaningful while `isPerishable`. */
  tradeWithinHours: TradeWithinHours;

  hubIds: string[];
  /** True when "Skip for now" was taken. A real route, not an empty selection. */
  hubsSkipped: boolean;

  posting: boolean;
  postError: string | null;

  /**
   * A live 429. Holds the SECONDS remaining and which action is blocked, so the
   * step disables that one control and leaves the rest of itself usable —
   * which is the spec's rule and the difference between a rate limit and an
   * outage.
   */
  rateLimit: { action: RateLimitedAction; until: number } | null;
}

export function initialState(): PostState {
  return {
    step: 0,
    layout: 5,
    description: "",
    included: [],
    photos: [],
    selectedPhoto: 0,
    detection: { phase: "idle", original: null, slow: false },
    category: null,
    title: "",
    titleEdited: false,
    // GOOD, not null. Step 3 is prefilled by design and its Next is always
    // enabled; a null here would make "always" a lie on the one path where
    // detection failed and the user skipped straight past.
    condition: "GOOD",
    conditionPrefilled: true,
    valuation: null,
    valuationPending: false,
    valueLeaves: null,
    ownValue: false,
    revaluationSpent: false,
    aiValuation: null,
    aiNotice: null,
    wanted: "",
    returnCategories: [],
    isPerishable: false,
    // Pieces and 24 are the defaults a perishable takes the moment the toggle is
    // flipped, so the step never renders with an empty unit or an unchosen
    // window. Inert while `isPerishable` is false; see the note above.
    quantity: "",
    quantityUnit: "PCS",
    tradeWithinHours: 24,
    hubIds: [],
    hubsSkipped: false,
    posting: false,
    postError: null,
    rateLimit: null,
  };
}

/* ──────────────────────────── the actions ───────────────────────────── */

/** Which request a 429 came from; each step disables only that control. */
export type RateLimitedAction = "upload" | "detect" | "duplicate" | "post";

export type PostAction =
  | { type: "goto"; step: number }
  | { type: "next" }
  | { type: "back" }
  | { type: "photo/add"; photo: Photo }
  | { type: "photo/patch"; id: string; patch: Partial<Photo> }
  | { type: "photo/remove"; id: string }
  | { type: "photo/select"; index: number }
  | { type: "detect/start" }
  | { type: "detect/slow" }
  | { type: "detect/done"; result: IdentifyResult }
  | { type: "detect/fail" }
  | { type: "detect/correct"; category: Category; title: string }
  | { type: "detect/reset" }
  /** "Add to title": detection's brand added to detection's name -- still not typed. */
  | { type: "detect/brand-title"; value: string }
  | { type: "detect/undo" }
  | { type: "field/title"; value: string }
  | { type: "field/description"; value: string }
  /** Tap a "Comes with" chip: on if off, off if on. Typed labels arrive the same way. */
  | { type: "field/included-toggle"; value: string }
  | { type: "field/category"; value: Category }
  /**
   * The Standard/Perishable toggle. ONE ACTION FOR BOTH DIRECTIONS, because
   * turning it off has to clear the other three fields — a reducer that let
   * the screen set `isPerishable` directly would let a stale quantity survive
   * a switch back to Standard and be sent with a listing that is not one.
   */
  | { type: "item-type/set"; perishable: boolean }
  | { type: "field/quantity"; value: string }
  | { type: "field/quantity-unit"; value: QuantityUnit }
  | { type: "field/trade-within"; value: TradeWithinHours }
  | { type: "field/condition"; value: Condition }
  | { type: "valuation/pending" }
  | { type: "valuation/done"; payload: ValuationPayload }
  | { type: "valuation/spent" }
  | { type: "valuation/failed" }
  | { type: "ai/pending"; key: string }
  | { type: "ai/done"; key: string; result: AiValuationResult }
  /** Thrown request (offline, 429, 503): the standard estimate stands, labelled. */
  | { type: "ai/failed"; key: string; message: string }
  /** The server refused the ticket at post time. Ask again on the value step. */
  | { type: "ai/reset"; notice: string }
  | { type: "value/set"; leaves: number }
  /** "Set my own value": the typed field takes over from the slider. */
  | { type: "value/own" }
  /** A keystroke in the typed field. Null when the field is empty. Never clamped. */
  | { type: "value/typed"; leaves: number | null }
  /** "Use the suggestion instead": back to the default, slider and all. */
  | { type: "value/suggestion" }
  | { type: "field/wanted"; value: string }
  | { type: "return/toggle"; category: Category }
  | { type: "hub/toggle"; id: string }
  | { type: "hub/skip" }
  | { type: "post/start" }
  | { type: "post/done" }
  | { type: "post/fail"; message: string }
  | { type: "rate-limit"; action: RateLimitedAction; seconds: number }
  | { type: "rate-limit/clear" }
  | { type: "restore"; state: PostState };

/** The description box's cap. The server takes more; a listing reads best short. */
export const DESCRIPTION_MAX = 1000;

export const LAST_STEP = 4;

/**
 * The categories a listing can be perishable in. The identify call guesses
 * `perishable` on its own and can disagree with its own category: a
 * colorblock backpack came back BAGS and perishable (30 Nov 2026). The
 * category is the stronger read, so a "perishable" on anything that is not
 * food, a plant, or not yet known is ignored. The toggle itself stays free:
 * the person can still set a bag as perishable by hand.
 */
const PERISHABLE_CATEGORIES: ReadonlySet<Category> = new Set<Category>(["FOOD", "PLANTS", "OTHER"]);

export function canBePerishable(category: Category | null | undefined): boolean {
  return category == null || PERISHABLE_CATEGORIES.has(category);
}

/** A perishable only the photo chose goes back to Standard when the category rules it out. */
function settlePrefilledPerishable(s: PostState): PostState {
  if (!s.perishablePrefilled || !s.isPerishable || canBePerishable(s.category)) return s;
  return { ...s, isPerishable: false, perishablePrefilled: false, quantity: "", quantityUnit: "PCS", tradeWithinHours: 24 };
}

/** The value step, which the post goes back to when its AI ticket is refused. */
export const VALUE_STEP = 2;

/** A seven-step draft's step, on the five steps. */
export function stepFromSevenStep(step: number): number {
  return [0, 1, 1, 2, 2, 3, 4][Math.max(0, Math.min(6, step))] ?? 0;
}

/**
 * Every transition, plus one rule applied after it: an AI suggestion whose
 * inputs no longer match the listing is dropped. Done here once rather than in
 * each action that can move the title, category or condition (typing,
 * detection, a restored draft), so none of them can forget it.
 */
export function reduce(s: PostState, a: PostAction): PostState {
  const next = step(s, a);
  const ai = next.aiValuation ?? null;
  if (ai && ai.key !== aiKeyOf(next)) {
    // An untouched value followed the AI number; let it follow the standard
    // one again. A value the owner typed is theirs and stays.
    return { ...next, aiValuation: null, valueLeaves: next.ownValue ? next.valueLeaves : null };
  }
  return next;
}

/**
 * Whether the title is the person's own: typed, not written by detection.
 * Drafts saved before the titleEdited flag existed have it undefined, and for
 * those any title is treated as typed, as before.
 */
/** The description box still holds exactly what the last photo detection wrote. */
export function photoWroteDescription(s: Pick<PostState, "description" | "descriptionFromPhoto">): boolean {
  return !!s.descriptionFromPhoto && s.description === s.descriptionFromPhoto;
}

function keepsTitle(s: PostState): boolean {
  if (s.titleEdited === undefined) return s.title.trim().length > 0;
  return s.titleEdited;
}

function step(s: PostState, a: PostAction): PostState {
  switch (a.type) {
    case "goto":
      return { ...s, step: Math.max(0, Math.min(LAST_STEP, a.step)) };
    case "next":
      return { ...s, step: Math.min(LAST_STEP, s.step + 1) };
    case "back":
      return { ...s, step: Math.max(0, s.step - 1) };

    /* ── photos ── */

    case "photo/add": {
      if (s.photos.length >= rules.maxPhotos) return s;
      const photos = [...s.photos, a.photo];
      // The new photo becomes the hero. Adding one and looking at a different
      // one is the interaction nobody wants: you took it to see it.
      return { ...s, photos, selectedPhoto: photos.length - 1 };
    }

    case "photo/patch": {
      const photos = s.photos.map((p) => (p.id === a.id ? { ...p, ...a.patch } : p));
      return { ...s, photos };
    }

    case "photo/remove": {
      const index = s.photos.findIndex((p) => p.id === a.id);
      if (index < 0) return s;
      const photos = s.photos.filter((p) => p.id !== a.id);
      // Clamp rather than reset: removing the third of four should leave the
      // hero on a neighbour, not jump back to the first.
      const selected = Math.max(0, Math.min(photos.length - 1, s.selectedPhoto));
      if (photos.length === 0 && s.detection.original) {
        // The last photo is gone, and with it what detection said about it.
        // A title only detection wrote goes too, so the next photo does not
        // inherit the old item's name.
        return {
          ...s,
          photos,
          selectedPhoto: 0,
          detection: { phase: "idle", original: null, slow: false },
          title: keepsTitle(s) ? s.title : "",
        };
      }
      return { ...s, photos, selectedPhoto: selected };
    }

    case "photo/select":
      return { ...s, selectedPhoto: Math.max(0, Math.min(s.photos.length - 1, a.index)) };

    /* ── detection ── */

    case "detect/brand-title":
      return { ...s, title: a.value.slice(0, rules.titleMax) };

    case "detect/reset":
      // The photo detection answered about is gone. Forget the answer and any
      // title only it wrote; a typed title stays.
      return {
        ...s,
        detection: { phase: "idle", original: null, slow: false },
        title: keepsTitle(s) ? s.title : "",
        ...(photoWroteDescription(s) ? { description: "", descriptionFromPhoto: undefined } : {}),
        conditionPrefilled: false,
      };

    case "detect/start":
      return { ...s, detection: { phase: "detecting", original: null, slow: false } };

    case "detect/slow":
      return s.detection.phase === "detecting"
        ? { ...s, detection: { ...s.detection, slow: true } }
        : s;

    case "detect/done": {
      // The model's condition is a PREFILL, not an answer. It goes into the
      // field and step 3 says so; the user overriding it clears the flag and
      // the note goes with it.
      const condition = CONDITIONS.some((c) => c.value === a.result.condition)
        ? a.result.condition
        : s.condition;
      return {
        ...s,
        detection: { phase: "detected", original: a.result, slow: false },
        category: a.result.category,
        // Sentence case: the endpoint's prompt asks for a concise name and gets
        // back anything from "Denim jacket" to "DENIM JACKET". The field is what
        // the user will edit, so it is normalised once here rather than at every
        // place that renders it.
        // Older persisted drafts may have a title but no titleEdited flag.
        // A title the last detection wrote (never typed over) follows the new
        // photo: pick a Jollibee meal, remove it, pick a bag, and the name is
        // the bag's. A typed title is the person's and stays.
        title: keepsTitle(s) ? s.title : sentenceCase(a.result.name),
        // The server's description of the photo (10 Dec 2026), into an empty
        // box or over the one the last photo wrote; never over typed words.
        ...(s.description.trim() === "" || photoWroteDescription(s)
          ? (() => {
              const d = (a.result.description ?? "").trim().slice(0, DESCRIPTION_MAX);
              return { description: d, descriptionFromPhoto: d || undefined };
            })()
          : {}),
        condition,
        conditionPrefilled: true,
        // Perishable is preselected from the photo, with the amount it could
        // count, unless the person already set the item type themselves.
        ...(a.result.perishable && canBePerishable(a.result.category) && !s.perishablePrefilled && !s.isPerishable && s.quantity === ""
          ? {
              isPerishable: true,
              perishablePrefilled: true,
              quantity: a.result.quantity != null ? String(a.result.quantity) : "",
              quantityUnit: a.result.unit ?? (a.result.quantity != null ? "PCS" : s.quantityUnit),
            }
          : {}),
      };
    }

    case "detect/fail":
      // The original is KEPT if there was one — a 15-second timeout after a
      // result would be a bug, but if it happens the result is the better fact.
      return { ...s, detection: { ...s.detection, phase: "failed", slow: false } };

    case "detect/correct":
      return settlePrefilledPerishable({
        ...s,
        detection: { ...s.detection, phase: "corrected" },
        category: a.category,
        title: a.title,
      });

    case "detect/undo": {
      const original = s.detection.original;
      if (!original) return s;
      return settlePrefilledPerishable({
        ...s,
        detection: { ...s.detection, phase: "detected" },
        category: original.category,
        title: sentenceCase(original.name),
      });
    }

    /* ── fields ── */

    case "field/title":
      // Clamped at the boundary rather than validated after. The server's cap is
      // 200 and the design's is 70; the tighter one is the one a user can see,
      // so it is the one enforced.
      return { ...s, title: a.value.slice(0, rules.titleMax), titleEdited: true };

    case "field/description":
      return { ...s, description: a.value.slice(0, DESCRIPTION_MAX) };
    case "field/included-toggle": {
      const now = s.included ?? [];
      const key = a.value.trim().toLowerCase();
      const has = now.some((l) => l.toLowerCase() === key);
      return { ...s, included: has ? now.filter((l) => l.toLowerCase() !== key) : cleanIncluded([...now, a.value]) };
    }

    case "field/category":
      // A category change invalidates the valuation — the suggestion is a
      // function of (category, condition) and a stale one would put the slider
      // on a band the server will not accept.
      // A perishable the photo chose follows the category back to Standard.
      return settlePrefilledPerishable({ ...s, category: a.value, valuation: null });

    case "field/condition":
      return {
        ...s,
        condition: a.value,
        conditionPrefilled: false,
        valuation: null,
      };

    case "item-type/set":
      // Turning it OFF clears the other three, which is the whole reason this
      // is one action rather than a plain field setter. A quantity left behind
      // by a switch back to Standard would be sent with a listing the server
      // then refuses -- and the refusal would name a field the user cannot see
      // any more, which is the worst kind of validation error.
      //
      // Turning it ON does NOT reset them, so flipping off and back on inside
      // one session keeps what was typed. The clear is about what LEAVES the
      // device, not about being tidy.
      // The person chose, so the photo's suggestion no longer stands.
      return a.perishable
        ? { ...s, isPerishable: true, perishablePrefilled: false }
        : { ...s, isPerishable: false, perishablePrefilled: false, quantity: "", quantityUnit: "PCS", tradeWithinHours: 24 };

    case "field/quantity":
      // Held as the raw STRING the user typed, not as a number. "1." and "0."
      // are states a decimal input passes through, and parsing on every
      // keystroke would delete the character being typed. It is parsed once,
      // at submit.
      return { ...s, quantity: a.value };

    case "field/quantity-unit":
      return { ...s, quantityUnit: a.value };

    case "field/trade-within":
      return { ...s, tradeWithinHours: a.value };

    /* ── valuation ── */

    case "valuation/pending":
      return { ...s, valuationPending: true };

    case "valuation/done": {
      // The user's number is carried across a re-valuation only if it still
      // falls inside the NEW band. Keeping it outside would leave the thumb
      // pinned past the end of its own track and the server would refuse the
      // post — the exact discovery-after-the-fact the band is drawn to prevent.
      // A typed value is the owner's own and survives a re-valuation as
      // typed: the suggestion under it moves, and the step re-classifies the
      // same number against the new suggestion.
      if (s.ownValue) return { ...s, valuation: a.payload, valuationPending: false };
      const inBand =
        s.valueLeaves !== null &&
        s.valueLeaves >= a.payload.allowed.min &&
        s.valueLeaves <= a.payload.allowed.max;
      return {
        ...s,
        valuation: a.payload,
        valuationPending: false,
        valueLeaves: inBand ? s.valueLeaves : a.payload.suggestedLeaves,
      };
    }

    case "valuation/spent":
      return { ...s, valuationPending: false, revaluationSpent: true };

    // NOT the same as `spent`. A network failure leaves the step on its
    // skeleton and re-armed; locking the slider and telling the user they had
    // used their one re-valuation would be a false statement about their
    // listing, made because a request timed out.
    case "valuation/failed":
      return { ...s, valuationPending: false };

    /* ── AI-assisted valuation ── */

    case "ai/pending":
      return { ...s, aiValuation: { key: a.key, status: "loading" }, aiNotice: null };

    case "ai/done": {
      // A late answer for inputs that have since changed is ignored.
      if (a.key !== aiKeyOf(s)) return s;
      if (a.result.status === "fallback") {
        return { ...s, aiValuation: { key: a.key, status: "fallback", message: a.result.message } };
      }
      const ai: AiValuationState = { key: a.key, status: "ai", result: a.result };
      // The slider is not shown while the AI is looking, so a slider value
      // here is valuation/done's copy of the STANDARD suggestion, not a choice
      // the owner made. It re-seats on the AI suggestion. A typed value is the
      // owner's own and stays.
      if (s.ownValue) return { ...s, aiValuation: ai };
      return { ...s, aiValuation: ai, valueLeaves: null };
    }

    case "ai/failed":
      if (a.key !== aiKeyOf(s)) return s;
      return { ...s, aiValuation: { key: a.key, status: "fallback", message: a.message } };

    case "ai/reset":
      return {
        ...s,
        aiValuation: null,
        aiNotice: a.notice,
        valueLeaves: s.ownValue ? s.valueLeaves : null,
      };

    case "value/set": {
      const v = activeValuation(s);
      if (!v || s.revaluationSpent) return s;
      // Clamped HERE as well as at the gesture, so no path — a restored draft,
      // a re-valuation, a keyboard entry added later — can seat the value
      // outside the band.
      const clamped = Math.max(v.allowed.min, Math.min(v.allowed.max, a.leaves));
      return { ...s, valueLeaves: clamped };
    }

    case "value/own": {
      if (!s.valuation || s.revaluationSpent) return s;
      // Starts from whatever is on screen, so the field opens with a number
      // rather than empty and the numeral above it does not jump.
      return { ...s, ownValue: true, valueLeaves: effectiveValue(s) };
    }

    case "value/typed": {
      if (!s.ownValue) return s;
      // Whole Leaves, at least 1, no ceiling — the ceiling is a REVIEW, not a
      // refusal, and the step says so live. `null` is an empty field.
      const n = a.leaves === null ? null : Math.max(1, Math.trunc(a.leaves));
      return { ...s, valueLeaves: n };
    }

    case "value/suggestion":
      return { ...s, ownValue: false, valueLeaves: null };

    /* ── in return ── */

    case "field/wanted":
      return { ...s, wanted: a.value.slice(0, rules.wantedMax) };

    case "return/toggle": {
      const has = s.returnCategories.includes(a.category);
      // The chips disable themselves at the cap; this is the same rule one
      // layer down, so no path can build a selection the server will refuse.
      if (!has && s.returnCategories.length >= rules.maxReturnCategories) return s;
      return {
        ...s,
        returnCategories: has
          ? s.returnCategories.filter((c) => c !== a.category)
          : [...s.returnCategories, a.category],
      };
    }

    /* ── hubs ── */

    case "hub/toggle": {
      const has = s.hubIds.includes(a.id);
      if (!has && s.hubIds.length >= rules.maxHubs) return s;
      return {
        ...s,
        hubIds: has ? s.hubIds.filter((h) => h !== a.id) : [...s.hubIds, a.id],
        // Choosing one after skipping un-skips. The two are the same question.
        hubsSkipped: false,
      };
    }

    case "hub/skip":
      return { ...s, hubIds: [], hubsSkipped: true, step: Math.min(LAST_STEP, s.step + 1) };

    /* ── posting ── */

    case "post/start":
      return { ...s, posting: true, postError: null };
    case "post/done":
      return { ...s, posting: false };
    case "post/fail":
      return { ...s, posting: false, postError: a.message };

    case "rate-limit":
      return {
        ...s,
        posting: false,
        rateLimit: { action: a.action, until: Date.now() + a.seconds * 1000 },
      };
    case "rate-limit/clear":
      return { ...s, rateLimit: null };

    case "restore":
      // A draft saved before AI valuation existed has neither field; absent
      // must read as "not asked yet", not as something else.
      // A draft saved with a bag wrongly set as perishable is put right too.
      return settlePrefilledPerishable({ ...a.state, aiValuation: a.state.aiValuation ?? null, aiNotice: a.state.aiNotice ?? null });

    default:
      return s;
  }
}

/**
 * "DENIM JACKET" and "denim jacket" both become "Denim jacket".
 *
 * Only the first character is touched. Lower-casing the rest would turn "iPhone
 * 12" into "Iphone 12" and "PS5" into "Ps5", and a brand the user has to
 * correct is worse than one that arrived shouting.
 */
function sentenceCase(s: string): string {
  const t = s.trim();
  if (!t) return t;
  const upperRun = t === t.toUpperCase() && /[A-Z]{4,}/.test(t);
  const body = upperRun ? t.toLowerCase() : t;
  return body.charAt(0).toUpperCase() + body.slice(1);
}

/* ─────────────────────────── derived reads ──────────────────────────── */

/**
 * Whether Next is enabled, per step.
 *
 * Three of the seven are ALWAYS enabled, and that is a decision rather than an
 * oversight: condition is prefilled, "in return" is wholly optional and hubs
 * have "Skip for now" as a real route. Post waits on every photo. Value is enabled on the suggestion and
 * gated only on an EMPTY typed field. The other two gates are the two where
 * continuing would produce a listing that cannot exist — no photo, or no
 * category and no title.
 */
export function canAdvance(s: PostState): boolean {
  switch (s.step) {
    case 0:
      // At least one photo has finished uploading, was not blocked, AND has a
      // duplicate verdict. Waiting on the verdict is the point: see the note on
      // `isPostable`. The footer says it is checking rather than going quiet.
      return s.photos.some(isPostable);
    case 1:
      return s.category !== null && s.title.trim().length >= rules.titleMin;
    case VALUE_STEP:
      // The suggestion always advances. A typed field only advances with a
      // number in it — an empty own-value field is not "use the suggestion",
      // it is nothing, and posting nothing would post the suggestion under a
      // heading that said the owner set it.
      if (s.ownValue) return s.valueLeaves !== null && s.valueLeaves >= 1;
      // Not while the AI is still looking: the number on screen would change
      // under the person after they had moved on. A typed value does not wait.
      return s.revaluationSpent || (s.aiValuation != null && s.aiValuation.status !== "loading");
    case LAST_STEP:
      // Post waits for every photo. See `photosReady`.
      return photosReady(s.photos);
    default:
      return true;
  }
}

/** The reason Next is off, for the field error under the offending input. */
export function titleError(s: PostState): string | null {
  if (s.step !== 1) return null;
  if (s.title.trim().length === 0) return null; // Untouched is not wrong yet.
  if (s.title.trim().length < rules.titleMin) {
    return "Add a few more words so people know what it is.";
  }
  return null;
}

/** The value that will actually be posted. The suggestion until it is moved. */
export function effectiveValue(s: PostState): number | null {
  return s.valueLeaves ?? activeValuation(s)?.suggestedLeaves ?? null;
}

/* ─────────────────────── AI-assisted valuation ─────────────────────── */

export type AiValuationState =
  | { key: string; status: "loading" }
  | { key: string; status: "ai"; result: Extract<AiValuationResult, { status: "ai" }> }
  | { key: string; status: "fallback"; message: string };

/**
 * What an AI valuation is FOR. Case and spacing are ignored, as the server's
 * ticket check ignores them, so retyping "iPhone 13" as "iphone 13" does not
 * throw away a good estimate.
 */
export function aiKeyOf(s: Pick<PostState, "title" | "category" | "condition">): string {
  return JSON.stringify([
    s.title.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase(),
    s.category,
    s.condition,
  ]);
}

/** The AI suggestion, if there is one for exactly the current inputs. */
export function currentAi(s: PostState) {
  const ai = s.aiValuation ?? null;
  return ai && ai.status === "ai" && ai.key === aiKeyOf(s) ? ai.result : null;
}

/**
 * The valuation the step shows and the slider is bounded by: the AI one when
 * there is a current one, Baylo's standard estimate otherwise. The standard
 * estimate's comparables and basis are kept for reference; the number, its
 * band and its source are the AI's.
 */
export function activeValuation(s: PostState): ValuationPayload | null {
  const v = s.valuation;
  if (!v) return null;
  const ai = currentAi(s);
  if (!ai) return v;
  return {
    ...v,
    suggestedLeaves: ai.valuation.suggestedLeaves,
    allowed: ai.valuation.allowed,
    valuationSource: "ai_market",
    basis: `${ai.level.name} for ${ai.level.categoryLabel.toLowerCase()} · from online prices`,
  };
}

/** The ticket to post with, or undefined: only ever for the current inputs. */
export function valuationTicket(s: PostState): string | undefined {
  return currentAi(s)?.ticket;
}

/**
 * The quantity field's raw string as a number, or null.
 *
 * NULL FOR AN EMPTY BOX, and that is a real answer rather than a missing one:
 * a perishable may have a unit and no number ("a basket of calamansi"), and
 * the server accepts both being null together. NaN, zero and negatives all
 * come back null too -- the field is numeric-only, so those are states a
 * half-typed value passes through rather than things anybody meant.
 */
export function parseQuantity(raw: string): number | null {
  const n = Number.parseFloat(raw.trim());
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** How many steps of seven are filled in — the draft row's meta line. */
export function draftProgress(s: PostState): number {
  return Math.min(LAST_STEP + 1, s.step + 1);
}

/**
 * ONE upload figure for the whole post, 0…1 — not the selected photo's.
 *
 * Every photo that is part of the post counts equally: a landed one is 1, one
 * in flight is its own request's fraction. Failed and rejected photos are left
 * out, because neither is uploading and either would hold the figure short of
 * the end forever. The equal weight is deliberate: a photo's byte total is only
 * known once its request reports, so a byte-weighted sum would jump whenever a
 * late photo's size arrived.
 *
 * It cannot reach 1 while anything is still uploading — an in-flight photo
 * reports at most 0.99 until the server answers (see uploadPhotoWithProgress).
 * Null when nothing is uploading, which is when there is nothing to show.
 */
export function uploadProgress(photos: readonly Photo[]): number | null {
  const counted = photos.filter((p) => p.upload === "uploading" || p.upload === "done");
  if (!counted.some((p) => p.upload === "uploading")) return null;
  const sum = counted.reduce((acc, p) => acc + (p.upload === "done" ? 1 : p.progress), 0);
  return sum / counted.length;
}

/* ─────────────────────────── the context ────────────────────────────── */

interface PostCtx {
  state: PostState;
  dispatch: Dispatch<PostAction>;
}

const Ctx = createContext<PostCtx | null>(null);

export function PostStateProvider({
  initial,
  children,
}: {
  /**
   * A restored draft, seeded as the reducer's INITIAL state rather than
   * dispatched into it after mount.
   *
   * Dispatching a "restore" one render later would paint an empty step 1 first
   * and replace it with the restored step — a visible flash of the wrong screen
   * every time somebody resumes. The route holds its own paint until the draft
   * has been read, so by the time this provider mounts the answer is known.
   */
  initial?: PostState;
  children: React.ReactNode;
}) {
  const [state, dispatch] = useReducer(
    reduce,
    initial ?? initialState(),
    (s) => s,
  );
  const value = useMemo(() => ({ state, dispatch }), [state]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePost(): PostCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("post: component used outside <PostStateProvider>");
  return ctx;
}
