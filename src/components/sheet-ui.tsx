import { Animated, ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from "react-native";

import { ChevronLeftIcon } from "./icons";
import { Tappable } from "./Tappable";
import { color, icon } from "../theme/tokens";
import { rd, rf } from "../theme/redesign";
import { useDragToClose } from "../lib/drag-to-close";

/**
 * The bottom-sheet chrome and its rows, in one place.
 *
 * ── WHY THIS EXISTS ─────────────────────────────────────────────────────────
 *
 * A menu of actions in a sheet is now drawn on two screens — the feed's
 * overflow menu and the item detail screen's report picker — and both of them
 * render the SAME six report reasons. Two copies of a scrim, a grab handle, a
 * title row and a Cancel button is two places for a spacing tweak to land in
 * one of, and the failure is the kind nobody files a bug for: the sheet is 2 px
 * different depending on where you opened it from.
 *
 * FilterSheet, EditListingSheet and CommentsSheet are deliberately NOT
 * refactored onto this. Each of them has a body that is not a list of rows — a
 * wrapped chip grid, a form with a keyboard-avoiding view, a paginated list
 * with a composer pinned under it — and bending a shared shell around all three
 * would produce a component with six escape-hatch props, which is worse than
 * the duplication. This covers the shape that actually repeats: a title, a
 * column of tappable rows, and a way out.
 */

/**
 * Modal, scrim, handle, title, body, footer.
 *
 * `onBack` is what makes a sheet that swaps PANELS rather than stacking modals.
 * A second Modal over the first is a scrim over a scrim, and on Android the
 * inner one's hardware back dismisses both — so a sheet that needs a second
 * step renders it in place, with this chevron and a hardware-back that returns
 * a panel instead of closing. When it is absent the hardware back closes, which
 * is what a single-panel sheet should do.
 */
export function SheetShell({
  title,
  onBack,
  onClose,
  busy = false,
  closeLabel = "Cancel",
  colors,
  header,
  hideClose = false,
  children,
}: {
  /** Board 1e: what the sheet is about (a listing's photo and title), above the rows. */
  header?: React.ReactNode;
  /** No Cancel button: the scrim and back close it (board 1e draws none). */
  hideClose?: boolean;
  /** Omitted (or empty): no title row, for a sheet whose first content
   *  already says what it is about (the listing menu's item row). */
  title?: string;
  /** Present only while a sub-panel is showing. See the note above. */
  onBack?: () => void;
  onClose: () => void;
  /** Replaces the footer control with a spinner while a request is in flight. */
  busy?: boolean;
  closeLabel?: string;
  colors?: { surface: string; ink: string; inkSecondary: string; divider: string; controlLine: string };
  children: React.ReactNode;
}) {
  const drag = useDragToClose(onClose);
  return (
    <Modal
      visible
      transparent
      animationType="slide"
      onRequestClose={() => (onBack ? onBack() : onClose())}
      statusBarTranslucent
    >
      {/* A plain Pressable: it has no held state to draw, so Tappable would be
          ceremony. Tapping it is the same as Cancel. */}
      <Pressable style={s.scrim} onPress={onClose} accessibilityLabel="Close" />

      <Animated.View style={[s.sheet, colors ? { backgroundColor: colors.surface } : null, drag.style]}>
        <View style={s.grab} {...drag.panHandlers} accessibilityLabel="Drag down to close"><View style={s.handle} /></View>

        {title || onBack ? <View style={s.titleRow}>
          {onBack ? (
            <Tappable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel="Back"
              style={s.back}
              pressedStyle={s.rowPressed}
            >
              <ChevronLeftIcon size={icon.back.size} stroke={icon.back.stroke} color={colors?.ink ?? color.ink} />
            </Tappable>
          ) : null}

          {title ? (
            <Text style={[s.title, colors ? { color: colors.ink } : null]} numberOfLines={2}>
              {title}
            </Text>
          ) : null}
        </View> : <View style={{ height: 12 }} />}

        {header ? <View style={s.header}>{header}</View> : null}

        {children}

        {hideClose && !busy ? <View style={{ height: 8 }} /> : <View style={s.footer}>
          {busy ? (
            <ActivityIndicator color={color.green} />
          ) : (
            <Tappable
              onPress={onClose}
              accessibilityRole="button"
              style={s.cancel}
              pressedStyle={s.cancelPressed}
            >
              <Text style={[s.cancelText, { color: colors?.ink ?? rd.ink }]}>
                {closeLabel}
              </Text>
            </Tappable>
          )}
        </View>}
      </Animated.View>
    </Modal>
  );
}

/** A column of rows, inset to the sheet's gutter. */
export function SheetRows({ children }: { children: React.ReactNode }) {
  return <View style={s.rows}>{children}</View>;
}

/**
 * One row.
 *
 * The glyph well is a FIXED width whether or not there is a glyph in it, so a
 * panel of labelled actions and a panel of bare choices start on the same x —
 * the two swap in place, and a label that shifted left on the swap would read
 * as the sheet jumping.
 */
export function SheetRow({
  glyph = null,
  label,
  sub,
  destructive = false,
  disabled = false,
  colors,
  onPress,
}: {
  glyph?: React.ReactNode;
  label: string;
  /** Board 1e's second line: what the action does. */
  sub?: string;
  destructive?: boolean;
  disabled?: boolean;
  colors?: { ink: string; urgent: string };
  onPress: () => void;
}) {
  return (
    <Tappable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityHint={sub}
      style={[s.row, sub ? s.rowTall : null, disabled && s.rowDisabled]}
      pressedStyle={s.rowPressed}
    >
      {glyph ? <View style={s.glyphWell}>{glyph}</View> : <View style={s.glyph} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          style={[s.rowLabel, { color: destructive ? colors?.urgent ?? rd.red : colors?.ink ?? rd.ink }]}
          numberOfLines={1}
        >
          {label}
        </Text>
        {sub ? <Text style={s.rowSub} numberOfLines={2}>{sub}</Text> : null}
      </View>
    </Tappable>
  );
}

/** An explanatory line under a group of rows. */
export function SheetNote({ children }: { children: React.ReactNode }) {
  return <Text style={s.note}>{children}</Text>;
}

const s = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: rd.sheetScrim },
  sheet: {
    backgroundColor: rd.white,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingTop: 8,
    paddingBottom: 20,
  },
  grab: { alignSelf: "stretch", alignItems: "center", paddingVertical: 10, marginVertical: -10 },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: rd.chipLine },

  titleRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12, paddingHorizontal: 20 },
  back: { width: 44, height: 44, marginLeft: -12, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, fontFamily: rf.bold, fontSize: 18, color: rd.ink },

  header: { marginHorizontal: 16, marginTop: 6, paddingHorizontal: 4, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: rd.line },

  rows: { marginTop: 4, paddingHorizontal: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 52, paddingHorizontal: 4 },
  rowTall: { minHeight: 62, paddingVertical: 10 },
  rowPressed: { opacity: 0.6 },
  rowDisabled: { opacity: 0.45 },
  glyph: { width: 0 },
  glyphWell: { width: 40, height: 40, borderRadius: 20, backgroundColor: rd.lineSoft, alignItems: "center", justifyContent: "center" },
  rowLabel: { fontFamily: rf.semi, fontSize: 15.5 },
  rowSub: { fontFamily: rf.regular, fontSize: 13, color: rd.muted },

  note: { marginTop: 8, paddingHorizontal: 20, fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },

  footer: { marginTop: 8, paddingHorizontal: 16, paddingTop: 8, alignItems: "center", justifyContent: "center", minHeight: 56 },
  cancel: { alignSelf: "stretch", height: 48, borderRadius: 10, backgroundColor: rd.control, alignItems: "center", justifyContent: "center" },
  cancelText: { fontFamily: rf.bold, fontSize: 15 },
  cancelPressed: { opacity: 0.8 },
});
