import { Ionicons } from "@expo/vector-icons";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from "react-native";
import { Circle, Path, Rect } from "react-native-svg";

import { CATEGORIES, CATEGORY_LABELS, type Category } from "../../api/post";
import { rd, rf } from "../../theme/redesign";
import { G } from "../market/glyphs";
import { Tappable } from "../Tappable";

/**
 * The redesigned post flow's own parts (boards 14 to 18): the header with the
 * five labelled steps, the footer with its one green button, and the chips,
 * segments and fields every step uses.
 */

export const STEP_LABELS = ["Photos", "Details", "Value", "Hubs", "Review"] as const;

export const PostClose = ({ size = 22 }: { size?: number }) => (
  <G size={size} w={2.4} color={rd.ink}><Path d="M6 6l12 12M18 6L6 18" /></G>
);
export const PostBack = ({ size = 22, color = rd.ink }: { size?: number; color?: string }) => (
  <G size={size} w={2.4} color={color}><Path d="M15 5l-7 7 7 7" /></G>
);
export const PostPlus = ({ size = 26 }: { size?: number }) => (
  <G size={size} w={2.2} color={rd.green}><Path d="M12 5v14M5 12h14" /></G>
);
export const PostCamera = ({ size = 20 }: { size?: number }) => (
  <G size={size} w={2} color={rd.ink}><Path d="M4 8h3l2-3h6l2 3h3v11H4z" /><Circle cx={12} cy={13} r={3.5} /></G>
);
export const PostGallery = ({ size = 20 }: { size?: number }) => (
  <G size={size} w={2} color={rd.ink}><Rect x={3} y={4} width={18} height={16} rx={3} /><Circle cx={9} cy={10} r={2} /><Path d="M21 16l-5-5-8 9" /></G>
);
export const PostSearch = ({ size = 18 }: { size?: number }) => (
  <G size={size} w={2.2} color={rd.muted}><Circle cx={11} cy={11} r={7} /><Path d="M20 20l-3.5-3.5" /></G>
);
export const PostX = ({ size = 16, color = rd.muted, w = 2.6 }: { size?: number; color?: string; w?: number }) => (
  <G size={size} w={w} color={color}><Path d="M6 6l12 12M18 6L6 18" /></G>
);
export const PostMapGlyph = ({ size = 20 }: { size?: number }) => (
  <G size={size} w={2.2} color={rd.ink}><Path d="M9 4l-5 2v14l5-2 6 2 5-2V4l-5 2z" /><Path d="M9 4v14M15 6v14" /></G>
);
export const PostTick = ({ size = 14, color = rd.white }: { size?: number; color?: string }) => (
  <G size={size} w={3.2} color={color}><Path d="M5 12.5l4.5 4.5L19 7.5" /></G>
);

/** Which of the five labels a step is on. */
export function RdStepBar({ step }: { step: number }) {
  return (
    <View style={s.bar} accessibilityRole="progressbar" accessibilityLabel={`${STEP_LABELS[step] ?? ""}, step ${step + 1} of 5`}>
      {STEP_LABELS.map((label, i) => {
        const on = i <= step;
        return (
          <View key={label} style={s.barCell}>
            <View style={[s.barLine, { backgroundColor: on ? rd.green : "#dfe4da" }]} />
            <Text style={[s.barText, { color: on ? rd.green : rd.muted }]} numberOfLines={1}>{label}</Text>
          </View>
        );
      })}
    </View>
  );
}

export function RdPostHeader({ title, leading, onLeading, step, action }: {
  title: string;
  leading: "close" | "back";
  onLeading: () => void;
  step: number;
  action?: { label: string; onPress: () => void; disabled?: boolean };
}) {
  return (
    <View>
      <View style={s.head}>
        <Tappable onPress={onLeading} accessibilityRole="button" accessibilityLabel={leading === "close" ? "Close" : "Back"} style={s.headBtn}>
          {leading === "close" ? <PostClose /> : <PostBack />}
        </Tappable>
        <Text style={s.headTitle} numberOfLines={1}>{title}</Text>
        {action ? (
          <Tappable onPress={action.disabled ? undefined : action.onPress} disabled={action.disabled} accessibilityRole="button" style={s.headAction}>
            <Text style={[s.headActionText, action.disabled && { color: rd.muted }]}>{action.label}</Text>
          </Tappable>
        ) : null}
      </View>
      <RdStepBar step={step} />
    </View>
  );
}

export function RdPostFooter({ children, safeBottom }: { children: React.ReactNode; safeBottom: number }) {
  return <View style={[s.foot, { paddingBottom: Math.max(18, safeBottom + 8) }]}>{children}</View>;
}

export function RdPrimary({ label, onPress, disabled, icon, style }: { label: string; onPress: () => void; disabled?: boolean; icon?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <Tappable onPress={disabled ? undefined : onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} style={[s.primary, disabled && s.primaryOff, style]}>
      {icon}
      <Text style={[s.primaryText, disabled && { color: rd.muted }]}>{label}</Text>
    </Tappable>
  );
}

export function RdLabel({ children, note }: { children: string; note?: string }) {
  return (
    <Text style={s.label}>
      {children}
      {note ? <Text style={s.labelNote}>{` ${note}`}</Text> : null}
    </Text>
  );
}

/** A pill: black when on, outlined when off. */
export function RdChip({ label, on, onPress, small, disabled, icon }: { label: string; on: boolean; onPress: () => void; small?: boolean; disabled?: boolean; icon?: React.ComponentProps<typeof Ionicons>["name"] }) {
  return (
    <Tappable onPress={disabled ? undefined : onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected: on, disabled: !!disabled }}
      style={[s.chip, small && s.chipSmall, on ? s.chipOn : s.chipOff, disabled && { opacity: 0.45 }, icon && s.chipIconRow]}>
      {icon ? <Ionicons name={icon} size={16} color={on ? rd.white : rd.green} /> : null}
      <Text style={[s.chipText, small && { fontSize: 13.5 }, on && { color: rd.white }]}>{label}</Text>
    </Tappable>
  );
}

/** Equal boxes in a row, one chosen (condition, unit, window). */
export function RdBoxes<T extends string | number>({ options, value, onChange, tall }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; tall?: boolean }) {
  return (
    <View style={s.boxes}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Tappable key={String(o.value)} onPress={() => onChange(o.value)} accessibilityRole="radio" accessibilityState={{ selected: on }}
            style={[s.box, tall && { paddingVertical: 11 }, on ? s.chipOn : s.chipOff]}>
            <Text style={[s.boxText, tall && { fontSize: 14 }, on && { color: rd.white }]} numberOfLines={1}>{o.label}</Text>
          </Tappable>
        );
      })}
    </View>
  );
}

/** The grey two-way switch: Standard item / Perishable. */
export function RdSegment<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={s.seg} accessibilityRole="radiogroup">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Tappable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="radio" accessibilityState={{ selected: on }} style={[s.segBtn, on && s.segOn]}>
            <Text style={[s.segText, on && { fontFamily: rf.bold, color: rd.ink }]}>{o.label}</Text>
          </Tappable>
        );
      })}
    </View>
  );
}

export function RdInput({ inputRef, multiline, style, ...rest }: TextInputProps & { inputRef?: React.Ref<TextInput> }) {
  return (
    <TextInput
      ref={inputRef}
      placeholderTextColor="#8a8f85"
      multiline={multiline}
      textAlignVertical={multiline ? "top" : "center"}
      style={[s.input, multiline && { minHeight: 84 }, style]}
      {...rest}
    />
  );
}

export function RdLink({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Tappable onPress={disabled ? undefined : onPress} disabled={disabled} accessibilityRole="button" hitSlop={8} style={{ alignSelf: "flex-start", paddingVertical: 2 }}>
      <Text style={[s.link, disabled && { color: rd.muted }]}>{label}</Text>
    </Tappable>
  );
}

/** Every category, as a sheet. Closes on a pick. */
export function RdCategorySheet({ open, selected, onSelect, onClose }: { open: boolean; selected: Category | null; onSelect: (c: Category) => void; onClose: () => void }) {
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={s.scrim}>
        <Pressable onPress={() => {}} style={s.sheet}>
          <View style={s.grab} />
          <Text style={s.sheetTitle}>Choose a category</Text>
          <ScrollView style={{ marginTop: 6 }}>
            {CATEGORIES.map((c) => {
              const on = c === selected;
              return (
                <Tappable key={c} onPress={() => onSelect(c)} accessibilityRole="radio" accessibilityState={{ selected: on }} style={s.sheetRow}>
                  <Text style={[s.sheetRowText, on && { fontFamily: rf.bold, color: rd.green }]}>{CATEGORY_LABELS[c]}</Text>
                  {on ? <PostTick size={18} color={rd.green} /> : null}
                </Tappable>
              );
            })}
            <View style={{ height: 12 }} />
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export const rdPost = StyleSheet.create({
  body: { paddingHorizontal: 16, paddingTop: 14, gap: 16, paddingBottom: 24 },
  block: { gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  note: { fontFamily: rf.regular, fontSize: 14, lineHeight: 19.6, color: rd.ink2, flex: 1 },
  small: { fontFamily: rf.regular, fontSize: 12.5, lineHeight: 17.5, color: rd.muted },
  tiny: { fontFamily: rf.regular, fontSize: 12, lineHeight: 16.8, color: "#8a8f85" },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  ref: { width: 76, height: 76, borderRadius: 12, backgroundColor: "#efe7dc" },
});

const s = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 8, paddingLeft: 4, paddingRight: 12, borderBottomWidth: 1, borderBottomColor: rd.line },
  headBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  headTitle: { flex: 1, fontFamily: rf.bold, fontSize: 18, color: rd.ink },
  headAction: { minHeight: 44, justifyContent: "center", paddingLeft: 8 },
  headActionText: { fontFamily: rf.semi, fontSize: 14, color: rd.green },
  bar: { flexDirection: "row", gap: 6, paddingTop: 10, paddingHorizontal: 16 },
  barCell: { flex: 1, minWidth: 0, gap: 4 },
  barLine: { height: 4, borderRadius: 2 },
  barText: { fontFamily: rf.semi, fontSize: 12 },
  foot: { paddingTop: 12, paddingHorizontal: 16, borderTopWidth: 1, borderTopColor: rd.line, gap: 6, backgroundColor: rd.white },
  primary: { flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", backgroundColor: rd.green, borderRadius: 12, paddingVertical: 14 },
  primaryOff: { backgroundColor: rd.control },
  primaryText: { fontFamily: rf.bold, fontSize: 16, color: rd.white },
  label: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  labelNote: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  chip: { borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14, borderWidth: 1 },
  chipSmall: { paddingVertical: 7, paddingHorizontal: 12 },
  chipIconRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: 11 },
  chipOn: { backgroundColor: rd.ink, borderColor: rd.ink },
  chipOff: { backgroundColor: rd.white, borderColor: rd.chipLine },
  chipText: { fontFamily: rf.semi, fontSize: 14, color: rd.ink },
  boxes: { flexDirection: "row", gap: 6, flex: 1 },
  box: { flex: 1, minWidth: 0, borderRadius: 10, borderWidth: 1, paddingVertical: 9, alignItems: "center", justifyContent: "center" },
  boxText: { fontFamily: rf.semi, fontSize: 13, color: rd.ink },
  seg: { flexDirection: "row", backgroundColor: rd.lineSoft, borderRadius: 12, padding: 4 },
  segBtn: { flex: 1, borderRadius: 9, paddingVertical: 9, alignItems: "center" },
  segOn: { backgroundColor: rd.white, shadowColor: rd.ink, shadowOpacity: 0.12, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  segText: { fontFamily: rf.semi, fontSize: 14, color: rd.ink2 },
  input: { borderWidth: 1, borderColor: rd.chipLine, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, fontFamily: rf.regular, fontSize: 15, color: rd.ink },
  link: { fontFamily: rf.semi, fontSize: 14, color: rd.green },
  scrim: { flex: 1, backgroundColor: rd.sheetScrim, justifyContent: "flex-end" },
  sheet: { backgroundColor: rd.white, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingTop: 8, paddingBottom: 18, maxHeight: "78%" },
  grab: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: rd.chipLine, marginBottom: 10 },
  sheetTitle: { fontFamily: rf.bold, fontSize: 18, color: rd.ink, paddingHorizontal: 16 },
  sheetRow: { minHeight: 50, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: rd.lineSoft },
  sheetRowText: { fontFamily: rf.regular, fontSize: 15, color: rd.ink },
});
