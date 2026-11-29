import { font } from "./tokens";

/**
 * THE SOCIAL REDESIGN'S OWN VALUES (phase 2, 29 Nov 2026).
 *
 * Copied from the approved boards ("Baylo social redesign") so the screens
 * built from them match exactly: the board's green, its near-black, its
 * greys and its hairlines. The older `color` roles in tokens.js stay as they
 * are for screens the redesign has not reached yet.
 */
export const rd = {
  green: "#0f6a24",
  greenDeep: "#0a4a18",
  ink: "#12140f",
  ink2: "#3a3d36",
  muted: "#5a5f55",
  line: "#e1e5dc",
  lineSoft: "#eef0eb",
  chipLine: "#c9d1c3",
  field: "#eef0eb",
  control: "#e9eee6",
  canvas: "#fafbf8",
  white: "#ffffff",
  yellow: "#f6d35a",
  gold: "#e2b93b",
  red: "#c8361d",
  redLine: "#f0c9bf",
  redTrack: "#f1ece9",
  track: "#e6e9e2",
  ended: "#f3f4f1",
  check: "#1d6fd6",
  scrimBadge: "rgba(18,20,15,0.75)",
  scrimCounter: "rgba(18,20,15,0.72)",
  photoButton: "rgba(255,255,255,0.92)",
  sheetScrim: "rgba(18,20,15,0.5)",
} as const;

/** The board's two faces, mapped to the bundled static fonts. */
export const rf = {
  display: font.displayBold,
  regular: font.sans,
  medium: font.sansMedium,
  semi: font.sansSemi,
  bold: font.sansBold,
} as const;
