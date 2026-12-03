import { Text, View } from "react-native";

import { AuthScreen } from "./auth-sheet";
import { BOARD_SHEET, BoardBand, BoardLink, BoardPrimary } from "./auth-board";
import { PAPER_INK2 } from "./paper-kit";
import { MASCOT } from "../media/mascots";
import { rd, rf } from "../theme/redesign";
import { MIN_AGE, currentAge, formatLongDate, todayParts, type DateParts } from "../lib/dob";

/**
 * Under 18.
 *
 * ── ONE COMPONENT, TWO CALLERS, AND THAT IS DELIBERATE ──────────────────────
 *
 * Both the create-account form and the Google date-of-birth step can land here,
 * and they must land on the SAME screen. Two copies of a refusal drift: one
 * gets the panel and the other a toast, one says 18 and the other says "adult",
 * and the second one to be edited is the one nobody remembers exists. The two
 * callers differ only in where their secondary action goes.
 *
 * ── IT SHOWS ITS WORKING ────────────────────────────────────────────────────
 *
 * The panel is not decoration. A refusal with no arithmetic in it is one the
 * user cannot check, and the overwhelmingly likely cause of arriving here is a
 * mis-picked year rather than a person who is actually sixteen. Printing the
 * date that was read, the date it was compared against and the number that came
 * out turns "no" into "you told me 2009" — which is the difference between a
 * dead end and a correction.
 *
 * NOTHING HAS BEEN CREATED OR INSTALLED by the time this renders. The register
 * path checks before it posts; the Google path holds an uninstalled pair and
 * refuses before adopting it. Backing out leaves no half-made account behind.
 */
export function UnderAgeSheet({
  dob,
  onCorrect,
  secondary,
  onBack,
}: {
  /** The date that was refused. Null only if this is reached without one. */
  dob: DateParts | null;
  /** Straight back to the field they need to change. */
  onCorrect: () => void;
  /** The way out — a different account, or back to sign in. */
  secondary: { label: string; onPress: () => void };
  onBack: () => void;
}) {
  const today = todayParts();
  const rows = dob
    ? [
        { label: "Date of birth", value: formatLongDate(dob) },
        { label: "Today", value: formatLongDate(today) },
        { label: "Age", value: String(currentAge(dob)) },
      ]
    : [{ label: "Minimum age", value: String(MIN_AGE) }];

  return (
    <AuthScreen
      look="board"
      scrim="board"
      band={300}
      padTop={BOARD_SHEET.padTop}
      bandContent={
        <BoardBand
          title={`You need to be ${MIN_AGE}`}
          sub={`Baylo is an ${MIN_AGE}+ marketplace, so we cannot open an account on this date of birth. If you picked the wrong year, go back and change it.`}
          onBack={onBack}
          mascot={MASCOT.worry}
          badgeColor="#f3c9bf"
          layout="center"
        />
      }
    >
      <View style={{ backgroundColor: "#fff", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 4, borderWidth: 2, borderStyle: "dashed", borderColor: "#f3c9bf" }}>
        {rows.map((r, i) => (
          <View
            key={r.label}
            style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 9, borderTopWidth: i ? 1 : 0, borderStyle: "dashed", borderColor: "#ece3cf" }}
          >
            <Text style={{ fontFamily: rf.regular, fontSize: 13.5, color: PAPER_INK2 }}>{r.label}</Text>
            <Text style={{ fontFamily: r.label === "Age" ? rf.display : rf.bold, fontSize: r.label === "Age" ? 16 : 13.5, color: r.label === "Age" ? rd.red : rd.ink }}>{r.value}</Text>
          </View>
        ))}
      </View>

      <View style={{ flexGrow: 1, minHeight: 24 }} />
      <BoardPrimary label="Correct my date of birth" onPress={onCorrect} />
      <View style={{ marginTop: 12, marginBottom: 8 }}>
        <BoardLink label={secondary.label} onPress={secondary.onPress} />
      </View>
    </AuthScreen>
  );
}
