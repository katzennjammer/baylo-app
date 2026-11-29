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
    body: "Baylo is where you trade things you have for things you need. Want a 60-second look around?",
  },
  {
    id: "browse",
    targets: ["headerSearch"],
    shape: "circle",
    pose: "up",
    title: "Find what you need",
    body: "Search for an item, a trader, a shop or a Safe Hub, all in one box.",
  },
  {
    id: "tabs",
    targets: ["tabRow"],
    shape: "rect",
    pose: "up",
    title: "Everything is one tap away",
    body: "Home, People, Market, Trades, Alerts and Menu. A number on Trades means a trade is waiting for you.",
  },
  {
    id: "post",
    targets: ["composer"],
    shape: "rect",
    pose: "up",
    title: "Post something to trade",
    body: "Tap here to post something you don't need. Chiggy checks the photo and suggests a value.",
  },
  {
    id: "leaves",
    targets: ["leaves", "quests"],
    shape: "pill",
    pose: "up",
    title: "Earn points with daily quests",
    body: "This is your points balance. Tap the target beside it to see today's quests and earn more.",
  },
  {
    id: "done",
    targets: [],
    shape: "rect",
    pose: "cheer",
    title: "You're all set!",
    body: "Post something you no longer need, or see what others are offering.",
  },
];
