import { forwardRef, useRef, useState, type ReactNode } from "react";
import {
  Pressable,
  Text,
  TextInput,
  View,
  type ImageSourcePropType,
  type TextInputProps,
} from "react-native";
import Svg, { Path } from "react-native-svg";

import { Tappable } from "./Tappable";
import { ApiUrlGear } from "./ApiUrlGear";
import { rd, rf } from "../theme/redesign";
import { CHIGGY, DASH, Highlight, MINT, MINT_INK, PAPER_INK2, PaperBack, PaperCard, StickerBadge, Ticket, dashedField } from "./paper-kit";

/**
 * Phase 9 (30 Nov 2026): the sign-in boards (Login, LoginEmail, Register,
 * RegisterShop, VerifyEmail).
 *
 * The band is still <AuthScreen>'s, so the sign-in video keeps playing behind
 * it. These are the pieces that sit on top: a title in the band's bottom-left,
 * a round back button, and the sheet's controls (green / grey / Google buttons,
 * one card of fields, a Personal / Shop switch).
 */

/** Style C: the sheet starts where the band ends; 16px sides. */
export const BOARD_SHEET = { overlap: 0, radius: 0, padX: 16, padTop: 14, gap: 12 } as const;

/**
 * Band heights on the paper (style C, 2 Dec 2026): the room the sticker badge,
 * the title and the line under it take above the fields.
 */
export const boardBand = {
  signIn: 400,
  logIn: 300,
  register: 168,
  verify: 290,
} as const;

/* ─────────────────────────────── the band ─────────────────────────────── */

/**
 * Title and one line under it, under Chiggy's sticker badge. A back link and a
 * step pill ride along the top when given. The server gear stays (dev builds
 * only) so the API address can still be set from Expo Go.
 *
 * `layout="row"` puts a small badge beside the title (the long forms);
 * `"center"` stacks a bigger one above it.
 */
export function BoardBand({
  title,
  sub,
  onBack,
  backLabel,
  step,
  mascot,
  layout,
  badgeColor,
  badgeExtra,
}: {
  title: string;
  sub?: string;
  onBack?: () => void;
  backLabel?: string;
  step?: string;
  mascot?: ImageSourcePropType;
  layout?: "row" | "center";
  badgeColor?: string;
  badgeExtra?: ReactNode;
}) {
  const row = (layout ?? (step ? "row" : "center")) === "row";
  return (
    <View style={{ flex: 1, paddingHorizontal: 18 }}>
      <View style={{ height: 40, flexDirection: "row", alignItems: "center" }}>
        {onBack ? <PaperBack onPress={onBack} label={backLabel} /> : null}
        <View style={{ flex: 1 }} />
        <ApiUrlGear variant="band" />
      </View>
      {row ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 8 }}>
          <StickerBadge source={mascot ?? CHIGGY.cheer} size={92} color={badgeColor} extra={badgeExtra} />
          <View style={{ flex: 1 }}>
            {step ? <StepPill label={step} /> : null}
            <Text style={{ fontFamily: rf.display, fontSize: 23, lineHeight: 27, color: rd.ink }}>{title}</Text>
            {sub ? <Text style={{ fontFamily: rf.regular, fontSize: 14, lineHeight: 20, color: PAPER_INK2, marginTop: 4 }}>{sub}</Text> : null}
          </View>
        </View>
      ) : (
        <View style={{ alignItems: "center" }}>
          <StickerBadge source={mascot ?? CHIGGY.wave} size={140} color={badgeColor} extra={badgeExtra} style={{ marginTop: 4 }} />
          {step ? <View style={{ marginTop: 10 }}><StepPill label={step} /></View> : null}
          <Text style={{ fontFamily: rf.display, fontSize: 26, lineHeight: 31, color: rd.ink, textAlign: "center", marginTop: 10 }}>{title}</Text>
          {sub ? (
            <Text style={{ fontFamily: rf.regular, fontSize: 14, lineHeight: 20, color: PAPER_INK2, textAlign: "center", marginTop: 6, paddingHorizontal: 12 }}>{sub}</Text>
          ) : null}
        </View>
      )}
    </View>
  );
}

function StepPill({ label }: { label: string }) {
  return (
    <View style={{ alignSelf: "flex-start", backgroundColor: MINT, borderRadius: 4, paddingHorizontal: 7, paddingVertical: 1, marginBottom: 4 }}>
      <Text style={{ fontFamily: rf.bold, fontSize: 11, letterSpacing: 0.6, color: MINT_INK }}>{label.toUpperCase()}</Text>
    </View>
  );
}

/** The sign-in board's band: Chiggy waving on the badge, the Baylo sticker, the welcome. */
export function BoardHero() {
  return (
    <View style={{ flex: 1, alignItems: "center", paddingHorizontal: 18 }}>
      <View style={{ height: 40, flexDirection: "row", alignSelf: "stretch", alignItems: "center", justifyContent: "flex-end" }}>
        <ApiUrlGear variant="band" />
      </View>
      <View style={{ width: 230, height: 250 }}>
        <StickerBadge source={CHIGGY.wave} size={230} />
        <View
          style={{
            position: "absolute",
            left: 41,
            bottom: 0,
            backgroundColor: rd.yellow,
            paddingHorizontal: 16,
            paddingVertical: 2,
            borderRadius: 6,
            transform: [{ rotate: "-4deg" }],
            shadowColor: "#000",
            shadowOpacity: 0.15,
            shadowRadius: 0,
            shadowOffset: { width: 0, height: 4 },
            elevation: 3,
          }}
        >
          <Text style={{ fontFamily: rf.display, fontSize: 34, color: rd.ink }}>
            Baylo<Text style={{ color: "#1f8a3a" }}>.</Text>
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", marginTop: 14, alignItems: "flex-end" }}>
        <Text style={{ fontFamily: rf.display, fontSize: 28, color: rd.ink }}>Welcome to </Text>
        <Highlight style={{ fontFamily: rf.display, fontSize: 28, color: rd.ink }}>Baylo</Highlight>
      </View>
      <Text style={{ fontFamily: rf.regular, fontSize: 14, lineHeight: 20, color: PAPER_INK2, marginTop: 6 }}>Sign in to start trading.</Text>
    </View>
  );
}

/* ─────────────────────────────── buttons ──────────────────────────────── */

type ButtonProps = {
  label: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
};

/** The yellow ticket. The one thing each screen wants you to do. */
export function BoardPrimary({ label, onPress, busy, disabled }: ButtonProps) {
  return <Ticket label={label} onPress={onPress} busy={busy} disabled={disabled} />;
}

/** The white ticket. The second way forward. */
export function BoardSecondary({ label, onPress, busy, disabled }: ButtonProps) {
  return <Ticket label={label} onPress={onPress} busy={busy} disabled={disabled} tone="white" height={50} />;
}

/** Google's four-colour G, as their brand terms ask for on this button. */
export function GoogleG({ size = 18 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path fill="#4285F4" d="M22 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.6a4.8 4.8 0 0 1-2.1 3.1v2.6h3.4c2-1.8 3.1-4.5 3.1-7.5z" />
      <Path fill="#34A853" d="M12 22c2.8 0 5.2-.9 6.9-2.5l-3.4-2.6c-.9.6-2.1 1-3.5 1-2.7 0-5-1.8-5.8-4.3H2.7v2.7A10 10 0 0 0 12 22z" />
      <Path fill="#FBBC05" d="M6.2 13.6a6 6 0 0 1 0-3.8V7.1H2.7a10 10 0 0 0 0 9z" />
      <Path fill="#EA4335" d="M12 6c1.5 0 2.9.5 4 1.5l3-3A10 10 0 0 0 2.7 7.1l3.5 2.7C7 7.8 9.3 6 12 6z" />
    </Svg>
  );
}

/** The white ticket with Google's G. */
export function BoardGoogle({ onPress, busy, disabled, label = "Continue with Google" }: Omit<ButtonProps, "label"> & { label?: string }) {
  return (
    <Ticket
      label={label}
      onPress={onPress}
      busy={busy}
      disabled={disabled}
      tone="white"
      height={52}
      icon={
        <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: "#fff", borderWidth: 1.5, borderColor: DASH, alignItems: "center", justifyContent: "center" }}>
          <GoogleG size={14} />
        </View>
      }
    />
  );
}

/** Green text, for "Forgot password?" and "Send the link again". */
export function BoardLink({
  label,
  onPress,
  disabled,
  align = "center",
  size = 14,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  align?: "center" | "right";
  size?: number;
}) {
  return (
    <Tappable
      onPress={disabled ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={10}
      style={{ alignSelf: align === "right" ? "flex-end" : "center", paddingVertical: 4, opacity: disabled ? 0.5 : 1 }}
    >
      <Text style={{ fontFamily: rf.semi, fontSize: size, color: rd.green }}>{label}</Text>
    </Tappable>
  );
}

/** A thin rule with a word in the middle: "or", "New here?". */
export function BoardDivider({ label }: { label: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <View style={{ flex: 1, borderTopWidth: 1.5, borderStyle: "dashed", borderColor: "#d9cfb8" }} />
      <Text style={{ fontFamily: rf.regular, fontSize: 12, color: "#8c8a7e" }}>{label}</Text>
      <View style={{ flex: 1, borderTopWidth: 1.5, borderStyle: "dashed", borderColor: "#d9cfb8" }} />
    </View>
  );
}

export function BoardNote({ children, size = 12.5 }: { children: ReactNode; size?: number }) {
  return <Text style={{ fontFamily: rf.regular, fontSize: size, lineHeight: size * 1.4, color: rd.muted }}>{children}</Text>;
}

/** A message under the fields: red for a problem, green for good news. */
export function BoardBanner({ message, tone = "error" }: { message: string; tone?: "error" | "success" }) {
  const ok = tone === "success";
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{
        borderRadius: 12,
        paddingHorizontal: 12,
        paddingVertical: 10,
        backgroundColor: ok ? "#e7f3e9" : "#fbece8",
        borderWidth: 1,
        borderColor: ok ? "#bcdcc3" : rd.redLine,
      }}
    >
      <Text style={{ fontFamily: rf.medium, fontSize: 13.5, lineHeight: 19, color: ok ? rd.greenDeep : rd.red }}>{message}</Text>
    </View>
  );
}

/* ─────────────────────────────── the switch ───────────────────────────── */

export function BoardSegment<T extends string>({
  value,
  options,
  onChange,
  disabled,
}: {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (next: T) => void;
  disabled?: boolean;
}) {
  return (
    <View style={{ flexDirection: "row", backgroundColor: "#fff", borderRadius: 12, padding: 4 }} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Tappable
            key={o.value}
            onPress={disabled || on ? undefined : () => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.label}
            style={{
              flex: 1,
              paddingVertical: 9,
              borderRadius: 9,
              alignItems: "center",
              backgroundColor: on ? rd.yellow : "transparent",
            }}
          >
            <Text style={{ fontFamily: on ? rf.bold : rf.semi, fontSize: 14, color: on ? rd.ink : rd.ink2 }}>{o.label}</Text>
          </Tappable>
        );
      })}
    </View>
  );
}

/* ─────────────────────────── one card of fields ───────────────────────── */

/** The white card the fields sit in; each field is its own dashed box. */
export function BoardCard({ children }: { children: ReactNode }) {
  const rows = (Array.isArray(children) ? children : [children]).filter(Boolean);
  return (
    <PaperCard>
      {rows.map((row, i) => (
        <View key={i}>{row}</View>
      ))}
    </PaperCard>
  );
}

function Under({ hint, error }: { hint?: string; error?: string | null }) {
  if (error) {
    return <Text style={{ fontFamily: rf.medium, fontSize: 12, lineHeight: 16, color: rd.red, marginTop: 3 }}>{error}</Text>;
  }
  if (hint) {
    return <Text style={{ fontFamily: rf.regular, fontSize: 11.5, lineHeight: 15, color: rd.muted, marginTop: 2 }}>{hint}</Text>;
  }
  return null;
}

/**
 * One typed row: a small label, the input under it, and a hint or an error.
 * The whole row focuses the input, so the target is the row, not the text.
 */
export const BoardInput = forwardRef<
  TextInput,
  TextInputProps & {
    label: string;
    hint?: string;
    error?: string | null;
    /** "Show" / "Hide", for a password. */
    reveal?: { visible: boolean; onToggle: () => void };
    /** Replaces "Show" with a check once two passwords agree. */
    matched?: boolean;
    /** Shown under the hint, inside the row (the password strength meter). */
    below?: ReactNode;
  }
>(function BoardInput({ label, hint, error, reveal, matched, below, onFocus, onBlur, style, ...input }, ref) {
  const inner = useRef<TextInput | null>(null);
  const [focused, setFocused] = useState(false);
  const labelColor = error ? rd.red : focused ? rd.green : rd.muted;

  return (
    <Pressable
      onPress={() => inner.current?.focus()}
      style={{ paddingVertical: 6 }}
    >
      <Text style={{ fontFamily: rf.bold, fontSize: 12, color: labelColor, marginBottom: 4 }}>{label}</Text>
      <View
        style={[
          dashedField,
          { minHeight: 42, paddingHorizontal: 12, flexDirection: "row", alignItems: "center" },
          focused && { borderColor: "#c9a42a", backgroundColor: "#fff" },
          !!error && { borderColor: rd.redLine, backgroundColor: "#fdf6f4" },
        ]}
      >
        <TextInput
          ref={(node) => {
            inner.current = node;
            if (typeof ref === "function") ref(node);
            else if (ref) ref.current = node;
          }}
          placeholderTextColor="#9aa094"
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[{ flex: 1, fontFamily: rf.regular, fontSize: 15, color: rd.ink, paddingVertical: 8 }, style]}
          {...input}
        />
      {matched ? (
        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" accessibilityLabel="Passwords match">
          <Path d="M5 12.5l4.5 4.5L19 7.5" stroke={rd.green} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      ) : reveal ? (
        <Tappable onPress={reveal.onToggle} hitSlop={10} accessibilityRole="button" accessibilityLabel={reveal.visible ? "Hide password" : "Show password"}>
          <Text style={{ fontFamily: rf.semi, fontSize: 13, color: rd.green }}>{reveal.visible ? "Hide" : "Show"}</Text>
        </Tappable>
      ) : null}
      </View>
      <Under hint={hint} error={error} />
      {below}
    </Pressable>
  );
});

/** A row you tap to pick something: date of birth, kind of business. */
export function BoardPickRow({
  label,
  value,
  placeholder,
  hint,
  error,
  onPress,
  disabled,
  trailing,
}: {
  label: string;
  value: string | null;
  placeholder: string;
  hint?: string;
  error?: string | null;
  onPress: () => void;
  disabled?: boolean;
  trailing?: ReactNode;
}) {
  return (
    <Tappable
      onPress={disabled ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${value ?? placeholder}`}
      accessibilityHint="Opens a picker"
      style={{ paddingVertical: 6 }}
    >
      <Text style={{ fontFamily: rf.bold, fontSize: 12, color: error ? rd.red : rd.muted, marginBottom: 4 }}>{label}</Text>
      <View
        style={[
          dashedField,
          { minHeight: 42, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
          !!error && { borderColor: rd.redLine, backgroundColor: "#fdf6f4" },
        ]}
      >
        <Text style={{ flex: 1, fontFamily: rf.regular, fontSize: 15, color: value ? rd.ink : "#9aa094" }} numberOfLines={1}>
          {value ?? placeholder}
        </Text>
        {trailing ?? (
          <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
            <Path d="M9 5l7 7-7 7" stroke="#8a8f85" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        )}
      </View>
      <Under hint={hint} error={error} />
    </Tappable>
  );
}
