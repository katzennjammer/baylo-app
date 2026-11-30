import { forwardRef, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";

import { Tappable } from "./Tappable";
import { ApiUrlGear } from "./ApiUrlGear";
import { rd, rf } from "../theme/redesign";

/**
 * Phase 9 (30 Nov 2026): the sign-in boards (Login, LoginEmail, Register,
 * RegisterShop, VerifyEmail).
 *
 * The band is still <AuthScreen>'s, so the sign-in video keeps playing behind
 * it. These are the pieces that sit on top: a title in the band's bottom-left,
 * a round back button, and the sheet's controls (green / grey / Google buttons,
 * one card of fields, a Personal / Shop switch).
 */

/** The board's sheet rides 18px up over the band, with 20px corners. */
export const BOARD_SHEET = { overlap: 18, radius: 20, padX: 16, padTop: 18, gap: 12 } as const;

/** Band heights, from the boards. */
export const boardBand = {
  signIn: 470,
  logIn: 200,
  register: 170,
  verify: 230,
} as const;

/* ─────────────────────────────── the band ─────────────────────────────── */

function BandTop({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        position: "absolute",
        top: Math.max(12, insets.top + 6),
        left: 10,
        right: 12,
        height: 40,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
      }}
    >
      {children}
    </View>
  );
}

function BandBack({ onPress, label = "Back" }: { onPress: () => void; label?: string }) {
  return (
    <Tappable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={{
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: "rgba(255,255,255,0.9)",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
        <Path d="M15 5l-7 7 7 7" stroke={rd.ink} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </Tappable>
  );
}

/**
 * Title and one line under it, in the band's bottom-left. A back button and a
 * step pill ride along the top when given. The server gear stays (dev builds
 * only) so the API address can still be set from Expo Go.
 */
export function BoardBand({
  title,
  sub,
  onBack,
  backLabel,
  step,
}: {
  title: string;
  sub?: string;
  onBack?: () => void;
  backLabel?: string;
  step?: string;
}) {
  return (
    <>
      <BandTop>
        {onBack ? <BandBack onPress={onBack} label={backLabel} /> : null}
        <View style={{ flex: 1 }} />
        {step ? (
          <View style={{ backgroundColor: "rgba(0,0,0,0.25)", paddingHorizontal: 9, paddingVertical: 4, borderRadius: 99 }}>
            <Text style={{ fontFamily: rf.bold, fontSize: 12, color: "#fff" }}>{step}</Text>
          </View>
        ) : null}
        <ApiUrlGear variant="band" />
      </BandTop>
      <View style={{ position: "absolute", left: 18, right: 18, bottom: BOARD_SHEET.overlap + 12 }}>
        <Text style={{ fontFamily: rf.bold, fontSize: 24, lineHeight: 28, color: "#fff" }}>{title}</Text>
        {sub ? (
          <Text style={{ fontFamily: rf.regular, fontSize: 13.5, lineHeight: 19, color: "rgba(255,255,255,0.9)", marginTop: 3 }}>
            {sub}
          </Text>
        ) : null}
      </View>
    </>
  );
}

/** The sign-in board's band: the big wordmark and the promise under it. */
export function BoardHero() {
  return (
    <>
      <BandTop>
        <View style={{ flex: 1 }} />
        <ApiUrlGear variant="band" />
      </BandTop>
      <View style={{ position: "absolute", left: 22, right: 22, bottom: BOARD_SHEET.overlap + 16 }}>
        <Text style={{ fontFamily: rf.display, fontSize: 40, letterSpacing: -1, color: "#fff" }}>
          Baylo<Text style={{ color: rd.yellow }}>.</Text>
        </Text>
        <Text style={{ fontFamily: rf.semi, fontSize: 17, color: "#fff", marginTop: 2 }}>Buy less, Baylo.</Text>
        <Text style={{ fontFamily: rf.regular, fontSize: 14, lineHeight: 20, color: "rgba(255,255,255,0.9)", marginTop: 4 }}>
          Trade what you have for what you need — no cash, no fees, just neighbours in Cebu.
        </Text>
      </View>
    </>
  );
}

/* ─────────────────────────────── buttons ──────────────────────────────── */

type ButtonProps = {
  label: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
};

/** Green. The one thing each screen wants you to do. */
export function BoardPrimary({ label, onPress, busy, disabled }: ButtonProps) {
  const off = disabled || busy;
  return (
    <Tappable
      onPress={off ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      style={{
        backgroundColor: rd.green,
        opacity: disabled && !busy ? 0.5 : 1,
        borderRadius: 12,
        minHeight: 50,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 14,
      }}
    >
      {busy ? (
        <ActivityIndicator color="#fff" />
      ) : (
        <Text style={{ fontFamily: rf.bold, fontSize: 15.5, color: "#fff" }}>{label}</Text>
      )}
    </Tappable>
  );
}

/** Pale grey-green. The second way forward. */
export function BoardSecondary({ label, onPress, busy, disabled }: ButtonProps) {
  const off = disabled || busy;
  return (
    <Tappable
      onPress={off ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      style={{
        backgroundColor: rd.control,
        opacity: disabled && !busy ? 0.5 : 1,
        borderRadius: 12,
        minHeight: 48,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 14,
      }}
    >
      {busy ? (
        <ActivityIndicator color={rd.ink} />
      ) : (
        <Text style={{ fontFamily: rf.bold, fontSize: 15, color: rd.ink }}>{label}</Text>
      )}
    </Tappable>
  );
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

/** White with a hairline, and the G. */
export function BoardGoogle({ onPress, busy, disabled, label = "Continue with Google" }: Omit<ButtonProps, "label"> & { label?: string }) {
  const off = disabled || busy;
  return (
    <Tappable
      onPress={off ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      style={{
        borderWidth: 1,
        borderColor: rd.chipLine,
        borderRadius: 12,
        minHeight: 48,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
        opacity: disabled && !busy ? 0.5 : 1,
        backgroundColor: "#fff",
      }}
    >
      {busy ? (
        <ActivityIndicator color={rd.ink} />
      ) : (
        <>
          <GoogleG />
          <Text style={{ fontFamily: rf.bold, fontSize: 15, color: rd.ink }}>{label}</Text>
        </>
      )}
    </Tappable>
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
      <View style={{ flex: 1, height: 1, backgroundColor: rd.line }} />
      <Text style={{ fontFamily: rf.regular, fontSize: 13, color: "#8a8f85" }}>{label}</Text>
      <View style={{ flex: 1, height: 1, backgroundColor: rd.line }} />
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
    <View style={{ flexDirection: "row", backgroundColor: rd.lineSoft, borderRadius: 12, padding: 4 }} accessibilityRole="tablist">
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
              backgroundColor: on ? "#fff" : "transparent",
              ...(on
                ? { shadowColor: "#12140f", shadowOpacity: 0.12, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 }
                : null),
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

/** The rounded box the fields sit in, with hairlines between them. */
export function BoardCard({ children }: { children: ReactNode }) {
  const rows = (Array.isArray(children) ? children : [children]).filter(Boolean);
  return (
    <View style={{ borderWidth: 1, borderColor: rd.line, borderRadius: 14, overflow: "hidden", backgroundColor: "#fff" }}>
      {rows.map((row, i) => (
        <View key={i} style={i > 0 ? { borderTopWidth: 1, borderTopColor: rd.lineSoft } : undefined}>
          {row}
        </View>
      ))}
    </View>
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
  }
>(function BoardInput({ label, hint, error, reveal, matched, onFocus, onBlur, style, ...input }, ref) {
  const inner = useRef<TextInput | null>(null);
  const [focused, setFocused] = useState(false);
  const labelColor = error ? rd.red : focused ? rd.green : rd.muted;

  return (
    <Pressable
      onPress={() => inner.current?.focus()}
      style={{ paddingHorizontal: 14, paddingVertical: 9, flexDirection: "row", alignItems: "center", backgroundColor: error ? "#fdf6f4" : "#fff" }}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: focused ? rf.semi : rf.regular, fontSize: 12, color: labelColor }}>{label}</Text>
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
          style={[{ fontFamily: rf.regular, fontSize: 15, color: rd.ink, paddingVertical: 0, marginTop: 2, minHeight: 22 }, style]}
          {...input}
        />
        <Under hint={hint} error={error} />
      </View>
      {matched ? (
        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" accessibilityLabel="Passwords match">
          <Path d="M5 12.5l4.5 4.5L19 7.5" stroke={rd.green} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      ) : reveal ? (
        <Tappable onPress={reveal.onToggle} hitSlop={10} accessibilityRole="button" accessibilityLabel={reveal.visible ? "Hide password" : "Show password"}>
          <Text style={{ fontFamily: rf.semi, fontSize: 13, color: rd.green }}>{reveal.visible ? "Hide" : "Show"}</Text>
        </Tappable>
      ) : null}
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
      style={{ paddingHorizontal: 14, paddingVertical: 9, flexDirection: "row", alignItems: "center", backgroundColor: error ? "#fdf6f4" : "#fff" }}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: rf.regular, fontSize: 12, color: error ? rd.red : rd.muted }}>{label}</Text>
        <Text style={{ fontFamily: rf.regular, fontSize: 15, color: value ? rd.ink : "#9aa094", marginTop: 2 }} numberOfLines={1}>
          {value ?? placeholder}
        </Text>
        <Under hint={hint} error={error} />
      </View>
      {trailing ?? (
        <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
          <Path d="M9 5l7 7-7 7" stroke="#8a8f85" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      )}
    </Tappable>
  );
}
