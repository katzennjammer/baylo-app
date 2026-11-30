/**
 * The first-time tour: what it says, in order, and what each step points at.
 *
 * Pure data, no React Native imports, so the copy and the order can be checked
 * off the device (scripts/verify-tutorial.ts).
 *
 * A step with no `targets` is a centred card over a full scrim — the welcome
 * and the sign-off. A step with targets cuts a hole around them; more than one
 * target is spotlit as a single hole around all of them.
 */

/** A piece of real UI a step can point at. Registered where it is drawn. */
export type TourTargetId =
  | "search"
  /** The Categories heading row, "See all" included. */
  | "categories"
  /** The first category tile — with the heading, it bounds the first row. */
  | "categoryTile"
  | "post"
  | "trades"
  | "leaves"
  | "quests"
  /** The Search button in the top bar (top chrome, 29 Nov 2026). */
  | "headerSearch"
  /** The row of six icon tabs under the top bar. */
  | "tabRow"
  /** Home's "What are you trading today?" composer. */
  | "composer";

/**
 * `up` and `down` are the two pointing poses: one finger straight up, for a
 * target above the mascot, and one wing angled down and to its left (the
 * viewer's right), for a target below it. See `mascotLeft` for the aiming.
 */
export type MascotPose = "wave" | "up" | "down" | "cheer";

export interface TourStep {
  id: string;
  targets: TourTargetId[];
  /**
   * The hole's outline: `circle` for the Post button, `pill` where the target
   * is itself fully rounded (the search bar, the header's pill and button),
   * `rect` — a rounded box — for the rest.
   */
  shape: "rect" | "pill" | "circle";
  pose: MascotPose;
  title: string;
  body: string;
}

/**
 * THE TOUR FOR THE TOP-CHROME LAYOUT (29 Nov 2026): no bottom bar and no
 * category circles on Home any more, so it points at the top bar's Search,
 * the six-tab row, the composer and the points pill.
 */
export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: "welcome",
    targets: [],
    shape: "rect",
    pose: "wave",
    title: "Hi, I'm Chiggy!",
    body: "Baylo is where you trade things you have for things you need. Want a one-minute look around?",
  },
  {
    id: "browse",
    targets: ["headerSearch"],
    shape: "circle",
    pose: "up",
    title: "Find anything",
    body: "Search for an item, a shop, a Safe Hub, or type @ to find a trader.",
  },
  {
    id: "tabs",
    targets: ["tabRow"],
    shape: "rect",
    pose: "up",
    title: "Everything is one tap away",
    body: "Six tabs at the top, like Facebook. The red numbers mean something is waiting for you.",
  },
  {
    id: "post",
    targets: ["composer"],
    shape: "rect",
    pose: "up",
    title: "Post something to trade",
    body: "Tap here and add a photo. I'll guess the category and Baylo suggests a fair value for you.",
  },
  {
    id: "leaves",
    targets: ["leaves", "quests"],
    shape: "pill",
    pose: "up",
    title: "Earn points every day",
    body: "This is your points balance. Tap the target for today's quests, up to 15 points a day.",
  },
  {
    id: "done",
    targets: [],
    shape: "rect",
    pose: "cheer",
    title: "You're all set!",
    body: "Pick a first step. You can replay this tour from Menu anytime.",
  },
];
