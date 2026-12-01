import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";

import { ApiError } from "../../api/client";
import {
  CODE_LENGTH,
  codeState,
  confirmSides,
  isCodeRejection,
  ownCode,
  useConfirmStart,
  useConfirmStatus,
  useConfirmSubmit,
  useCancelTrade,
  type CodeRejection,
} from "../../api/trades";
import type { ActiveTrade } from "../../api/types";
import { openMailApp } from "../../lib/open-mail";
import { CodeCounter, CodeEntry, type CodeEntryState } from "./code";
import * as copy from "./copy";
import * as present from "./present";
import { Image } from "expo-image";
import { MASCOT } from "../../media/mascots";
import { Tappable } from "../Tappable";
import { CheckIcon, CloseIcon } from "../icons";
import { Ionicons } from "@expo/vector-icons";
import { includedIcon } from "../../lib/included";
import { viewerIsSender } from "../../lib/trade-sides";
import { showDialog } from "../dialog";
import { SheetNote, SheetRow, SheetRows, SheetShell } from "../sheet-ui";
import { rd, rf } from "../../theme/redesign";
import { FailurePopup } from "../FailurePopup";

/**
 * The handoff step: read your code, type theirs. `app/trade-code.tsx`'s
 * behaviour, unchanged, in the trade screen's layout (Round 2, 1 Oct 2026).
 *
 * ══ WHAT IS CARRIED OVER EXACTLY ════════════════════════════════════════════
 *
 *   - MOUNTING THIS PANEL ISSUES THE CODES. `confirm/start` once, on an
 *     ACCEPTED or CONFIRMING trade, exactly as arriving at the code screen did.
 *     It is idempotent while both codes are live, so re-mounting costs nothing.
 *   - `confirm/status` polls every 2 s while the panel is up.
 *   - The submit carries the trade's claimed hub, and a wrong code keeps its
 *     digits; five wrong burns the pair and "Ask Aj to read it again" reissues.
 *   - Matched → straight to rating, as before.
 *
 * ══ YOUR CODE FIRST, THE EMAIL AS THE BACKUP ════════════════════════════════
 *
 * Whenever `confirm/status` returns the viewer's own code (`ownCode()` is not
 * null), step 1 IS that code — hidden as six dots behind "Show my code", and
 * hidden again whenever the screen loses focus or the app is backgrounded —
 * with the email named underneath as the backup. When it returns null (no
 * key, a rotated key, an expired or burned code) step 1 is the email alone.
 */
export function HandoffPanel({
  trade,
  partner,
  entry,
  keyboardUp,
  onSomethingWrong,
}: {
  trade: ActiveTrade;
  partner: string;
  /** Owned by the screen, so the field survives the screen's own re-layouts. */
  entry: CodeEntryState;
  keyboardUp: boolean;
  /** Opens the screen's "What happened?" sheet — the same one the ⋯ menu opens. */
  onSomethingWrong: () => void;
}) {
  const router = useRouter();
  const start = useConfirmStart(trade.id);
  const status = useConfirmStatus(trade.id);
  const submit = useConfirmSubmit(trade.id);

  const myCode = ownCode(status.data);
  const sides = confirmSides(status.data, trade.direction);
  const state = codeState(sides);

  const [rejection, setRejection] = useState<CodeRejection | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);

  // Re-hide on blur and on backgrounding. Somebody who shows their code, puts
  // the phone in a pocket and takes it out later should not find it showing.
  useFocusEffect(useCallback(() => () => setRevealed(false), []));
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") setRevealed(false);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (trade.status !== "ACCEPTED" && trade.status !== "CONFIRMING") return;
    if (!start.isIdle) return;
    start.mutate(undefined, {
      onError: (e) =>
        setFailure(e instanceof ApiError ? e.message : "Could not start the confirmation just now."),
    });
  }, [trade.status, start]);

  const prompted = useRef(false);
  useEffect(() => {
    if (state !== "matched" || prompted.current) return;
    prompted.current = true;
    router.replace(`/rate-trade?id=${encodeURIComponent(trade.id)}`);
  }, [router, state, trade.id]);

  const send = () => {
    setRejection(null);
    setFailure(null);
    submit.mutate(
      { code: entry.value, safeZoneHubId: trade.safeZoneHub?.id ?? null },
      {
        onError: (e) => {
          if (isCodeRejection(e)) {
            setRejection(e);
            return;
          }
          setFailure(e instanceof ApiError ? e.message : "Could not check that code just now.");
        },
      },
    );
  };

  const reissue = () => {
    entry.clear();
    setRejection(null);
    start.mutate(undefined, {
      onError: (e) =>
        setFailure(e instanceof ApiError ? e.message : "Could not issue new codes just now."),
    });
  };

  const openEmail = async () => {
    setFailure(null);
    if (!(await openMailApp())) setFailure(copy.handoff.openEmailFailed);
  };

  const burned = rejection?.locked === true;
  // Codes live 15 minutes. Before, a code that ran out left nothing to press:
  // the email's code had expired too, and submit answered "click the button
  // again" with no button. confirm/start re-issues once they have expired.
  const expiresAt = status.data?.expiresAt ? Date.parse(status.data.expiresAt) : null;
  const expired = !!status.data?.started && expiresAt !== null && expiresAt < Date.now() && !sides.iSubmitted;

  const theirs = present.tradeSides(trade).get.title.split(/[,(]/)[0]!.trim();

  // The listing you are getting: its "Comes with" list and, for food, its amount.
  const getItem = viewerIsSender(trade.direction) ? trade.requestedItem : trade.offeredItem;
  const included = getItem?.included ?? [];
  const amount = getItem?.isPerishable ? amountLabel(getItem.quantity, getItem.quantityUnit) : null;
  // Ticks live here, not in each row, so the sheet can name what is still unticked.
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const toggle = (key: string) => setTicked((t) => ({ ...t, [key]: !t[key] }));
  const [missingOpen, setMissingOpen] = useState(false);
  const unticked = included.filter((l) => !ticked[`i:${l}`]);
  const missingLabel = unticked.length === 1 ? unticked[0]! : null;
  const cancelTrade = useCancelTrade();
  const callOff = () =>
    showDialog("Call off this trade?", `It ends now, at no cost to you, and ${partner} sees "not as described". This can't be undone.`, [
      { text: "Keep trading", style: "cancel" },
      {
        text: "Call it off",
        style: "destructive",
        onPress: () =>
          cancelTrade.mutate(
            { tradeId: trade.id, reason: "NOT_AS_DESCRIBED" },
            {
              onSuccess: () => setMissingOpen(false),
              onError: (e) => showDialog("Could not call it off", e instanceof ApiError ? e.message : "Nothing has changed. Try again."),
            },
          ),
      },
    ]);
  const busy = submit.isPending;

  /*
   * ONE TREE. Under the keyboard, the top cards drop out as `null` in slots
   * that stay, and the code field never moves index. See "ONE TREE, NOT TWO"
   * in the old `app/trade-code.tsx`: a moved TextInput is an unmounted one,
   * and the keyboard closes with it. Board 12's layout (Nov 2026).
   */
  return (
    <View style={{ gap: 14 }}>
      {keyboardUp ? null : (
        <View style={s.cheer}>
          <Image source={MASCOT.celebrateTrimmed} contentFit="contain" style={{ width: 64, height: 64 }} accessible={false} />
          <Text style={s.cheerText}>
            <Text style={{ fontFamily: rf.bold }}>{`You and ${partner} are both here.`}</Text>
            {` Check the ${theirs.toLowerCase()} first, then swap codes out loud.`}
          </Text>
        </View>
      )}

      {keyboardUp ? null : (
        <View style={s.codeCard}>
          <Text style={s.codeLabel}>{`Your code · read it to ${partner}`}</Text>
          {myCode ? (
            <>
              <Text
                style={s.codeDigits}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.6}
                maxFontSizeMultiplier={1.2}
                accessibilityLabel={revealed ? `Your code is ${myCode.split("").join(" ")}` : "Your code, hidden"}
              >
                {revealed ? myCode : "•".repeat(CODE_LENGTH)}
              </Text>
              <Tappable onPress={() => setRevealed((r) => !r)} accessibilityRole="button" hitSlop={8}>
                <Text style={s.codeLink}>{revealed ? "Hide my code" : copy.handoff.show}</Text>
              </Tappable>
              <Text style={s.codeNote}>
                {revealed ? "Also sent to your email · valid for 15 minutes" : copy.handoff.hiddenNote}
              </Text>
            </>
          ) : (
            <>
              <Text style={[s.codeNote, { textAlign: "center" }]}>{copy.handoff.step1Body}</Text>
              <Tappable onPress={() => void openEmail()} accessibilityRole="button" hitSlop={8}>
                <Text style={s.codeLink}>{copy.handoff.openEmail}</Text>
              </Tappable>
            </>
          )}
          {sides.theySubmitted ? <Text style={[s.codeNote, { color: rd.green }]}>{copy.handoff.theyTypedYours(partner)}</Text> : null}
        </View>
      )}

      <View style={{ gap: 8 }}>
        <Text style={s.h2}>{copy.handoff.step2(partner)}</Text>
        {sides.iSubmitted ? (
          <Text style={s.body}>{copy.code.notYetTyped(partner)}</Text>
        ) : (
          <>
            <CodeEntry
              entry={entry}
              rejected={!!rejection}
              onSubmit={entry.complete ? send : undefined}
              label={copy.handoff.step2(partner)}
              compact
            />
            {rejection ? <CodeCounter remaining={rejection.remaining} /> : null}
            <Text style={s.hint}>
              {rejection
                ? copy.handoff.readAgain(partner)
                : "5 tries. When both codes match, the trade completes. Codes last 15 minutes."}
            </Text>
          </>
        )}
        <FailurePopup message={failure} />
      </View>

      {keyboardUp || sides.iSubmitted ? null : (
        <View style={s.checks}>
          <Text style={s.h2}>Before you type</Text>
          <Check label={`The ${theirs.toLowerCase()} matches the photos`} on={!!ticked["photos"]} onToggle={() => toggle("photos")} />
          {/* A perishable's amount is always a check (1 Dec 2026). */}
          {amount ? (
            <Check label={`${amount}, as listed`} icon="scale-outline" on={!!ticked["amount"]} onToggle={() => toggle("amount")} />
          ) : null}
          {included.length > 0 ? (
            <>
              <Text style={s.from}>{`${partner}'s listing says it comes with`}</Text>
              {included.map((label) => (
                <Check key={label} label={label} icon={includedIcon(label)} on={!!ticked[`i:${label}`]} onToggle={() => toggle(`i:${label}`)} />
              ))}
              <Tappable onPress={() => setMissingOpen(true)} accessibilityRole="button" hitSlop={6} style={{ alignSelf: "flex-start", paddingVertical: 4 }}>
                <Text style={s.miss}>Something's missing?</Text>
              </Tappable>
            </>
          ) : (
            <Check label="Everything in the listing is included" on={!!ticked["all"]} onToggle={() => toggle("all")} />
          )}
        </View>
      )}

      {missingOpen ? (
        <SheetShell
          title={missingLabel ? `The ${missingLabel} isn't there?` : "Something isn't there?"}
          onClose={() => setMissingOpen(false)}
          closeLabel="Back"
          busy={cancelTrade.isPending}
        >
          <SheetNote>{`${partner}'s listing said the ${theirs.toLowerCase()} comes with ${missingLabel ? "it" : "these"}. You decide what happens.`}</SheetNote>
          <SheetRows>
            <SheetRow
              glyph={<CheckIcon size={20} stroke={2} color={rd.ink2} />}
              label="Swap anyway"
              sub="You're fine without it. Back to the codes."
              disabled={cancelTrade.isPending}
              onPress={() => setMissingOpen(false)}
            />
            <SheetRow
              glyph={<CloseIcon size={20} stroke={2} color="#a32d16" />}
              label="Call it off: not as described"
              sub={`Ends the trade at no cost to you. ${partner} is told why.`}
              destructive
              disabled={cancelTrade.isPending}
              onPress={callOff}
            />
          </SheetRows>
        </SheetShell>
      ) : null}

      {expired && !burned ? (
        <View style={{ gap: 8 }}>
          <Text style={s.body}>{copy.handoff.expired}</Text>
          <Tappable onPress={reissue} disabled={start.isPending} accessibilityRole="button" style={s.greyBtn} pressedStyle={{ opacity: 0.85 }}>
            <Text style={s.greyBtnText}>{copy.handoff.newCodes}</Text>
          </Tappable>
        </View>
      ) : null}

      <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: rd.line, paddingTop: 12 }}>
        {burned ? (
          <Tappable onPress={reissue} accessibilityRole="button" style={s.greyBtn} pressedStyle={{ opacity: 0.85 }}>
            <Text style={s.greyBtnText}>{copy.code.readItAgainButton(partner)}</Text>
          </Tappable>
        ) : sides.iSubmitted || expired ? null : (
          <Tappable
            onPress={send}
            disabled={!entry.complete || busy}
            accessibilityRole="button"
            accessibilityLabel={`Submit ${partner}'s code`}
            accessibilityHint={entry.complete ? undefined : `Type all ${CODE_LENGTH} digits first`}
            style={[s.confirm, (!entry.complete || busy) && { opacity: 0.5 }]}
            pressedStyle={{ opacity: 0.85 }}
          >
            <Text style={s.confirmText}>{busy ? "Checking…" : "Confirm swap"}</Text>
          </Tappable>
        )}
        <Tappable onPress={onSomethingWrong} accessibilityRole="button" style={{ alignItems: "center", padding: 6 }}>
          <Text style={s.wrong}>Something's wrong, don't swap</Text>
        </Tappable>
      </View>
    </View>
  );
}

/** One "Before you type" line: a reminder you tick, never a gate. */
function Check({ label, on, onToggle, icon }: { label: string; on: boolean; onToggle: () => void; icon?: React.ComponentProps<typeof Ionicons>["name"] }) {
  return (
    <Tappable
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 32 }}
    >
      <View style={[s.box, on ? { backgroundColor: rd.green, borderColor: rd.green } : null]}>
        {on ? <CheckIcon size={14} stroke={3} color={rd.white} /> : null}
      </View>
      {icon ? <Ionicons name={icon} size={18} color={rd.muted} /> : null}
      <Text style={[s.body, { flex: 1, color: rd.ink }]}>{label}</Text>
    </Tappable>
  );
}

/** "12 pieces" / "2 kg" / "1.5 liters" for a perishable's amount check. */
function amountLabel(quantity: number | null | undefined, unit: string | null | undefined): string | null {
  if (quantity == null || !unit) return null;
  const n = Number.isInteger(quantity) ? String(quantity) : String(Math.round(quantity * 100) / 100);
  if (unit === "PCS") return `${n} ${quantity === 1 ? "piece" : "pieces"}`;
  if (unit === "KG") return `About ${n} kg`;
  if (unit === "LITERS") return `${n} ${quantity === 1 ? "liter" : "liters"}`;
  return null;
}

const s = StyleSheet.create({
  cheer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: rd.line,
    borderRadius: 14,
    paddingVertical: 8,
    paddingLeft: 4,
    paddingRight: 12,
  },
  cheerText: { flex: 1, fontFamily: rf.regular, fontSize: 14, lineHeight: 19, color: rd.ink },
  codeCard: { borderWidth: 1, borderColor: rd.line, borderRadius: 16, padding: 16, alignItems: "center", gap: 6 },
  codeLabel: { fontFamily: rf.semi, fontSize: 13, color: rd.muted, textTransform: "uppercase", letterSpacing: 0.6, textAlign: "center" },
  codeDigits: { fontFamily: rf.bold, fontSize: 44, letterSpacing: 10, color: rd.ink, fontVariant: ["tabular-nums"] },
  codeLink: { fontFamily: rf.bold, fontSize: 14, color: rd.green },
  codeNote: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  h2: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  body: { fontFamily: rf.regular, fontSize: 14, lineHeight: 20, color: rd.ink2 },
  hint: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  checks: { gap: 8, borderTopWidth: 1, borderTopColor: rd.line, paddingTop: 12 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: "#b9c2b3", alignItems: "center", justifyContent: "center" },
  confirm: { backgroundColor: rd.green, borderRadius: 12, padding: 14, alignItems: "center" },
  confirmText: { fontFamily: rf.bold, fontSize: 16, color: rd.white },
  wrong: { fontFamily: rf.semi, fontSize: 14, color: "#a32d16" },
  from: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted, marginTop: 4 },
  miss: { fontFamily: rf.semi, fontSize: 14, color: rd.green },
  greyBtn: { backgroundColor: rd.control, borderRadius: 10, padding: 12, alignItems: "center" },
  greyBtnText: { fontFamily: rf.bold, fontSize: 14.5, color: rd.ink },
});
