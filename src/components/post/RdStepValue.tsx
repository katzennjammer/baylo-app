import { useState } from "react";
import { ActivityIndicator, Linking, StyleSheet, Text, View } from "react-native";

import { CATEGORIES, CATEGORY_LABELS } from "../../api/post";
import { BRACKET_COUNT, bracketLabel, bracketOf } from "../../lib/brackets";
import { classifyValue, valueCap } from "../../lib/trade-rules";
import { activeValuation, currentAi, effectiveValue, usePost } from "../../post/state";
import { AiTag } from "../paper-kit";
import { rd, rf } from "../../theme/redesign";
import { rules } from "../../theme/post-tokens";
import { Tappable } from "../Tappable";
import { useAiValuation } from "./ai-valuation";
import { RdChip, RdInput, RdLabel, RdLink, rdPost } from "./rd-post";
import { Skeleton } from "./ui";

const php = (n: number) => `₱${n.toLocaleString("en-PH")}`;

function safeHttps(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}
function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
function shortDate(iso: string): string | null {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/**
 * Board 16, Post: value. The number in points and its bracket, the AI price
 * check that produced it (the prices it found, each one opens), "Set my own
 * value", and what you'd take back.
 */
export function RdStepValue() {
  const { state, dispatch } = usePost();
  useAiValuation();
  const valuation = activeValuation(state);
  const value = effectiveValue(state);
  const ai = state.aiValuation;
  const result = currentAi(state);
  const locked = state.revaluationSpent;
  const own = state.ownValue;
  const [moreOpen, setMoreOpen] = useState(false);
  const [text, setText] = useState(own && value !== null ? String(value) : "");
  const [linkError, setLinkError] = useState(false);

  const loading = !valuation || (!locked && (ai === null || ai.status === "loading"));
  const suggested = valuation?.suggestedLeaves ?? null;
  const decision = suggested !== null ? classifyValue(value, suggested) : null;
  const cap = suggested !== null ? valueCap(suggested) : null;

  // Looking for: what's chosen, then the first few others, then "+ More".
  const chosen = state.returnCategories;
  const atCap = chosen.length >= rules.maxReturnCategories;
  const others = CATEGORIES.filter((c) => c !== state.category && !chosen.includes(c));
  const shown = moreOpen ? [...chosen, ...others] : [...chosen, ...others.slice(0, Math.max(0, 3 - chosen.length))];

  return (
    <View style={[rdPost.body, { paddingTop: 16 }]}>
      <View style={rdPost.block}>
        <RdLabel>Value</RdLabel>
        {loading ? (
          <>
            <Skeleton width={150} height={44} radius={8} />
            <View style={s.card}>
              <View style={s.loadingRow}>
                <ActivityIndicator size="small" color={rd.green} />
                <Text style={[rdPost.small, { flex: 1 }]}>Checking online prices for this item. This can take up to a minute. Only the title, category and condition are sent, not your photo.</Text>
              </View>
            </View>
          </>
        ) : (
          <>
            <View style={s.valueRow}>
              <Text style={s.value}>{value === null ? "—" : value.toLocaleString("en-US")}</Text>
              <Text style={s.valueSub}>{value === null ? "points" : `points · ${bracketLabel(bracketOf(value))}`}</Text>
            </View>

            {state.aiNotice ? <Text style={[rdPost.small, { color: rd.red }]}>{state.aiNotice}</Text> : null}

            {result ? (
              <View style={s.card}>
                <View style={[s.cardRow, s.cardLine]}>
                  <AiTag label="AI price check" />
                  {shortDate(result.checkedAt) ? <Text style={s.cardMeta}>{`Checked ${shortDate(result.checkedAt)}`}</Text> : null}
                </View>
                {result.sources.length > 0 ? (
                  <View style={[s.cardLine, { paddingTop: 4, paddingBottom: 2 }]}>
                    <Text style={[s.cardMeta, { paddingTop: 4 }]}>Prices the AI found online (tap to open)</Text>
                    {result.sources.map((src, i) => {
                      const url = safeHttps(src.url);
                      if (!url) return null;
                      return (
                        <Tappable key={url} accessibilityRole="link" onPress={() => { setLinkError(false); void Linking.openURL(url).catch(() => setLinkError(true)); }}
                          style={[s.source, i < result.sources.length - 1 && s.cardLine]}>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={s.sourceTitle} numberOfLines={1}>{`${src.title} ↗`}</Text>
                            <Text style={s.sourceHost} numberOfLines={1}>{hostOf(url)}</Text>
                          </View>
                          <Text style={s.price}>{php(src.pricePhp)}</Text>
                        </Tappable>
                      );
                    })}
                  </View>
                ) : null}
                <View style={[s.cardRow, s.cardLine, { paddingVertical: 8 }]}>
                  <Text style={[s.cardMeta, { fontSize: 13.5 }]}>Typical online price</Text>
                  <Text style={s.price}>{php(result.market.typicalPhp)}</Text>
                </View>
                <View style={[s.cardRow, { paddingVertical: 9 }]}>
                  <Text style={s.cardHead}>Suggested by AI</Text>
                  <Text style={s.suggested}>{`${result.valuation.suggestedLeaves.toLocaleString("en-US")} · ${bracketLabel(bracketOf(result.valuation.suggestedLeaves))}`}</Text>
                </View>
              </View>
            ) : valuation ? (
              <View style={s.card}>
                <View style={[s.cardRow, s.cardLine]}>
                  <Text style={s.cardHead}>{locked ? "Already valued" : "Standard estimate"}</Text>
                </View>
                <Text style={[rdPost.small, { paddingVertical: 8 }]}>
                  {locked
                    ? "Each listing can be valued again once, and this one already was."
                    : `${ai?.status === "fallback" ? `${ai.message} ` : ""}This value is Baylo's standard estimate from the category, condition and finished trades, not from online prices.`}
                </Text>
                <View style={[s.cardRow, { paddingVertical: 9, borderTopWidth: 1, borderTopColor: rd.lineSoft }]}>
                  <Text style={s.cardHead}>Suggested</Text>
                  <Text style={s.suggested}>{`${valuation.suggestedLeaves.toLocaleString("en-US")} · ${bracketLabel(bracketOf(valuation.suggestedLeaves))}`}</Text>
                </View>
                {!locked ? <View style={{ paddingBottom: 8 }}><RdLink label="Check online prices again" onPress={() => dispatch({ type: "ai/reset", notice: "" })} /></View> : null}
              </View>
            ) : null}

            {linkError ? <Text style={rdPost.small}>Couldn't open that listing.</Text> : null}
            {result ? <Text style={rdPost.tiny}>{`Asking prices found by AI${shortDate(result.checkedAt) ? ` on ${shortDate(result.checkedAt)}` : ""}, not confirmed sales.`}</Text> : null}

            {locked ? null : own ? (
              <View style={{ gap: 6, marginTop: 2 }}>
                <View style={s.stepRow}>
                  <Tappable
                    onPress={() => {
                      const next = Math.max(0, (value ?? suggested ?? 0) - 10);
                      setText(String(next));
                      dispatch({ type: "value/typed", leaves: next });
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="10 points less"
                    style={s.stepBtn}
                  >
                    <Text style={s.stepGlyph}>−</Text>
                  </Tappable>
                  <View style={{ flex: 1 }}>
                <RdInput
                  value={text}
                  onChangeText={(t) => {
                    const digits = t.replace(/[^0-9]/g, "");
                    setText(digits);
                    dispatch({ type: "value/typed", leaves: digits === "" ? null : Number(digits) });
                  }}
                  placeholder={suggested !== null ? String(suggested) : "Your value"}
                  keyboardType="number-pad"
                  maxLength={7}
                  autoFocus
                  accessibilityLabel="Your value in points"
                  style={s.bigInput}
                />
                  </View>
                  <Tappable
                    onPress={() => {
                      const next = (value ?? suggested ?? 0) + 10;
                      setText(String(next));
                      dispatch({ type: "value/typed", leaves: next });
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="10 points more"
                    style={s.stepBtn}
                  >
                    <Text style={s.stepGlyph}>+</Text>
                  </Tappable>
                </View>
                {suggested !== null ? (
                  <BracketRuler value={value} suggested={suggested} reviewAbove={cap?.maxBracketWithoutReview ?? null} />
                ) : null}
                <Text style={[rdPost.small, decision === "needsReview" && { color: rd.ink, fontFamily: rf.semi }]} accessibilityLiveRegion="polite">
                  {value === null
                    ? "Type a value in points."
                    : decision === "lowered"
                      ? `${bracketLabel(bracketOf(value))} · below the suggestion. Lowering is always fine.`
                      : decision === "raisedWithinCap"
                        ? `${bracketLabel(bracketOf(value))} · within one bracket of the suggestion. Goes live right away.`
                        : decision === "needsReview"
                          ? `${bracketLabel(bracketOf(value))} · more than one bracket above. An admin checks it before it shows.`
                          : `${bracketLabel(bracketOf(value))} · the suggested value`}
                </Text>
                {cap?.maxValueWithoutReview != null ? <Text style={rdPost.tiny}>{`Live without a check up to ${cap.maxValueWithoutReview.toLocaleString("en-US")} points (${bracketLabel(cap.maxBracketWithoutReview)}).`}</Text> : null}
                <RdLink label="Use the suggestion instead" onPress={() => { setText(""); dispatch({ type: "value/suggestion" }); }} />
              </View>
            ) : (
              <>
                <RdLink label="Set my own value" onPress={() => dispatch({ type: "value/own" })} />
                <Text style={rdPost.small}>A value far from the suggestion goes to a quick admin review before it shows.</Text>
              </>
            )}
          </>
        )}
      </View>

      <View style={rdPost.block}>
        <RdLabel note="optional">Looking for</RdLabel>
        <View style={rdPost.wrap}>
          {shown.map((c) => {
            const on = chosen.includes(c);
            return <RdChip key={c} small label={CATEGORY_LABELS[c]} on={on} disabled={!on && atCap} onPress={() => dispatch({ type: "return/toggle", category: c })} />;
          })}
          {moreOpen ? null : <RdChip small label="+ More" on={false} onPress={() => setMoreOpen(true)} />}
        </View>
        {atCap ? <Text style={rdPost.small}>{`That's ${rules.maxReturnCategories}. Tap one to swap it out.`}</Text> : null}
      </View>
    </View>
  );
}

/**
 * The brackets as a row of cells (style C, 2 Dec 2026): the suggestion ringed
 * in purple, yours in yellow, and the ones an admin checks first hatched red.
 */
function BracketRuler({ value, suggested, reviewAbove }: { value: number | null; suggested: number; reviewAbove: number | null }) {
  const sug = bracketOf(suggested);
  const yours = value === null ? null : bracketOf(value);
  const last = Math.min(BRACKET_COUNT, Math.max(sug, yours ?? 1, reviewAbove ?? 1) + 2);
  const first = Math.max(1, Math.min(sug, yours ?? sug) - 1);
  const cells = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  return (
    <View accessible accessibilityLabel={`Suggested ${bracketLabel(sug)}${yours ? `, yours ${bracketLabel(yours)}` : ""}`} style={{ gap: 6, marginTop: 4 }}>
      <View style={{ flexDirection: "row", gap: 4 }}>
        {cells.map((b) => {
          const review = reviewAbove !== null && b > reviewAbove;
          const on = b === yours;
          return (
            <View
              key={b}
              style={[
                s.cell,
                review && s.cellReview,
                b === sug && s.cellSug,
                on && s.cellYours,
              ]}
            >
              <Text style={[s.cellText, b === sug && { color: "#7a3fb0" }, on && { color: rd.ink }]}>{`B${b}`}</Text>
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: "row", gap: 12, justifyContent: "center" }}>
        <Legend swatch={s.cellSug} label="Suggested" />
        <Legend swatch={s.cellYours} label="Yours" />
        {reviewAbove !== null ? <Legend swatch={s.cellReview} label="Admin checks first" /> : null}
      </View>
    </View>
  );
}

function Legend({ swatch, label }: { swatch: object; label: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <View style={[{ width: 10, height: 10, borderRadius: 3, backgroundColor: rd.white }, swatch]} />
      <Text style={{ fontFamily: rf.regular, fontSize: 11, color: rd.muted }}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  stepRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  stepBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: rd.white, alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  stepGlyph: { fontFamily: rf.bold, fontSize: 22, color: rd.ink, marginTop: -2 },
  bigInput: { textAlign: "center", fontFamily: rf.display, fontSize: 28, borderColor: "#c9a42a", backgroundColor: rd.white, paddingVertical: 8 },
  cell: { flex: 1, height: 40, borderRadius: 8, backgroundColor: rd.white, alignItems: "center", justifyContent: "center" },
  cellReview: { backgroundColor: "#fbe7e2" },
  cellSug: { borderWidth: 2.5, borderColor: "#7a3fb0" },
  cellYours: { backgroundColor: rd.yellow },
  cellText: { fontFamily: rf.display, fontSize: 12.5, color: "#8c8a7e" },
  // Style C: the number on a tilted white plate, the AI's work on a lilac-edged card.
  valueRow: { alignItems: "center", gap: 8, paddingVertical: 4 },
  value: {
    fontFamily: rf.display,
    fontSize: 44,
    color: rd.ink,
    backgroundColor: rd.white,
    paddingHorizontal: 18,
    paddingVertical: 4,
    borderRadius: 12,
    overflow: "hidden",
    transform: [{ rotate: "-2deg" }],
  },
  valueSub: { fontFamily: rf.semi, fontSize: 13, color: rd.muted },
  card: { backgroundColor: rd.white, borderWidth: 2, borderColor: "#e9d9f7", borderRadius: 14, paddingVertical: 4, paddingHorizontal: 12 },
  loadingRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  cardRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingTop: 9, paddingBottom: 7 },
  cardLine: { borderBottomWidth: 1, borderBottomColor: rd.lineSoft },
  cardHead: { fontFamily: rf.bold, fontSize: 13.5, color: rd.ink },
  cardMeta: { fontFamily: rf.regular, fontSize: 12, color: rd.muted },
  source: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 7 },
  sourceTitle: { fontFamily: rf.semi, fontSize: 13.5, color: "#1d4fa0" },
  sourceHost: { fontFamily: rf.regular, fontSize: 11.5, color: "#8a8f85" },
  price: { fontFamily: rf.semi, fontSize: 13.5, color: rd.ink },
  suggested: { fontFamily: rf.display, fontSize: 16, color: rd.ink },
});
