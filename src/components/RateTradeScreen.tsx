import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  useColorScheme,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError } from "../api/client";
import { useSubmitTradeReview, useTradeHistory } from "../api/trades";
import { MASCOT } from "../media/mascots";
import { showDialog } from "./dialog";
import { offerType, textStyle } from "../theme/offer-tokens";
import { offerColor } from "../theme/offer-tokens";
import { StyleSheet } from "react-native";
import { sizedImage } from "../media/image-url";
import { SwapIcon } from "./icons";
import { RdBack } from "./market/glyphs";
import { tradeSides } from "./trades/present";
import { rd, rf } from "../theme/redesign";

const labels = ["", "Poor", "Fair", "Good", "Great", "Excellent"];
/** Waits between refetches while a just-finished trade is not in history yet. */
const MISSING_RETRY_DELAYS = [0, 1000, 2000, 3000, 4000, 5000];

export default function RateTradeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const dark = useColorScheme() === "dark";
  const { id } = useLocalSearchParams<{ id?: string }>();
  const history = useTradeHistory(!!id);
  const submit = useSubmitTradeReview();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState(false);
  const [checkedMissingTradeId, setCheckedMissingTradeId] = useState<string | null>(null);

  const colors = useMemo(
    () => dark
      ? {
          background: "#14140F",
          surface: "#211F18",
          ink: "#FAFAF7",
          secondary: "#C5C1B5",
          tertiary: "#999487",
          border: "#4A473C",
          field: "#2C2A22",
          gold: "#F4B942",
          disabled: "#676257",
          onGold: "#211A08",
        }
      : {
          background: offerColor.paper,
          surface: "#FFFFFF",
          ink: offerColor.ink,
          secondary: offerColor.inkSecondary,
          tertiary: offerColor.inkTertiary,
          border: offerColor.rule,
          field: "#FFFFFF",
          gold: "#B7791F",
          disabled: "#B8B5AA",
          onGold: "#FFFFFF",
        },
    [dark],
  );

  const trade = history.data?.trades.find((item) => item.id === id) ?? null;
  const partnerName = trade?.counterparty.name ?? "your trading partner";

  // The last code can land BEFORE the trade is COMPLETED: the swap codes are
  // marked used first, then the completion transaction runs (rewards, items,
  // messages). The partner's screen sees "both codes used", opens this screen,
  // and the history list does not have the trade yet. One refetch was not
  // enough (3 Dec 2026, "Trade details unavailable" right after a swap), so it
  // keeps asking for about 15 seconds before it says the trade is missing.
  const missingAttempts = useRef<{ id: string; count: number } | null>(null);
  useEffect(() => {
    if (!id || !history.data || trade || history.isFetching || history.isError) return;
    if (missingAttempts.current?.id !== id) missingAttempts.current = { id, count: 0 };
    const attempt = missingAttempts.current;
    if (attempt.count >= MISSING_RETRY_DELAYS.length) {
      setCheckedMissingTradeId(id);
      return;
    }
    const delay = MISSING_RETRY_DELAYS[attempt.count]!;
    attempt.count += 1;
    const timer = setTimeout(() => void history.refetch(), delay);
    return () => clearTimeout(timer);
  }, [history.data, history.isError, history.isFetching, history.refetch, id, trade]);

  function goBack() {
    router.back();
  }

  function submitReview() {
    if (!id || stars === 0) {
      setError("Choose a star rating to continue.");
      return;
    }
    setError(null);
    submit.mutate(
      { tradeId: id, stars, comment: comment.trim().slice(0, 400), tags },
      {
        onSuccess: () =>
          showDialog(
            "Review sent!",
            `Thanks for rating ${partnerName}. Your review helps keep Baylo trustworthy.`,
            [{ text: "Back to trades", onPress: goBack }],
            { pose: "celebrate" },
          ),
        onError: (cause) => {
          if (cause instanceof ApiError && cause.status === 409) {
            setDuplicate(true);
            setError("This trade has already been rated.");
            void history.refetch();
            return;
          }
          const message = cause instanceof ApiError ? cause.message : "Could not submit your review.";
          setError(message);
          showDialog("Your review was not sent", message, [{ text: "Got it" }], { pose: "worry" });
        },
      },
    );
  }

  if (!trade && id && !history.isError && checkedMissingTradeId !== id) {
    return (
      <TradeLookupState
        variant="loading"
        onBack={goBack}
        colors={colors}
        dark={dark}
        topInset={insets.top}
      />
    );
  }

  if (!trade) {
    return (
      <TradeLookupState
        variant={history.isError ? "error" : "missing"}
        onBack={goBack}
        onRetry={history.isError ? () => void history.refetch() : undefined}
        colors={colors}
        dark={dark}
        topInset={insets.top}
      />
    );
  }

  const alreadyRated = duplicate || !!trade?.myReview;
  const first = partnerName.split(/\s+/)[0] || partnerName;
  const sides = tradeSides(trade);
  const short = (t: string) => t.split(/[,(]/)[0]!.trim();
  const hub = trade.safeZoneHub?.name ?? trade.meetup?.hub.name ?? null;
  const doneAt = new Date(trade.codesMatchedAt ?? trade.updatedAt);
  const today = new Date().toDateString() === doneAt.toDateString();
  const shown = trade.myReview?.rating ?? stars;

  return (
    <View style={{ flex: 1, backgroundColor: rd.white, paddingTop: insets.top }}>
      {/* Board C3: the chat's header, then the finished deal. */}
      <View style={r.top}>
        <Pressable onPress={goBack} style={r.back} accessibilityRole="button" accessibilityLabel="Back">
          <RdBack size={22} color={rd.ink} />
        </Pressable>
        {trade.counterparty.avatar ? (
          <Image source={{ uri: sizedImage(trade.counterparty.avatar, "thumb") }} contentFit="cover" style={r.avatar} />
        ) : (
          <View style={[r.avatar, { backgroundColor: rd.yellow, alignItems: "center", justifyContent: "center" }]}>
            <Text style={r.avatarText}>{partnerName.trim().charAt(0).toUpperCase()}</Text>
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={r.name} numberOfLines={1}>{partnerName}</Text>
          <Text style={r.sub} numberOfLines={1}>
            {today ? "Trade completed today" : `Trade completed ${doneAt.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`}
          </Text>
        </View>
      </View>
      <View style={r.deal}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View style={r.thumb}>
            {sides.give.image ? <Image source={{ uri: sizedImage(sides.give.image, "thumb") }} contentFit="cover" style={{ width: "100%", height: "100%" }} /> : null}
          </View>
          <SwapIcon size={16} stroke={2} color={rd.muted} />
          <View style={r.thumb}>
            {sides.get.image ? <Image source={{ uri: sizedImage(sides.get.image, "thumb") }} contentFit="cover" style={{ width: "100%", height: "100%" }} /> : null}
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={r.dealTitle} numberOfLines={1}>{`${short(sides.give.title)} for ${short(sides.get.title)}`}</Text>
            <Text style={r.sub} numberOfLines={1}>{hub ? `Swapped at ${hub}` : "Swapped"}</Text>
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: 6 }}>
          {["Offer", "Accepted", "Meetup set", "Swapped"].map((label) => (
            <View key={label} style={{ flex: 1, gap: 4 }}>
              <View style={{ height: 4, borderRadius: 2, backgroundColor: rd.green }} />
              <Text style={r.step} numberOfLines={1}>{label}</Text>
            </View>
          ))}
        </View>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 18, paddingHorizontal: 20, paddingBottom: 28, alignItems: "center", gap: 12 }}>
        <Text accessibilityRole="header" style={r.h}>
          {alreadyRated ? "You've already reviewed this trade." : `How was trading with ${first}?`}
        </Text>
        <View style={{ flexDirection: "row", gap: 6 }}>
          {[1, 2, 3, 4, 5].map((value) => (
            <Pressable
              key={value}
              onPress={() => { setStars(value); setError(null); }}
              disabled={alreadyRated}
              accessibilityRole="button"
              accessibilityLabel={`${value} star${value === 1 ? "" : "s"}`}
              style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
            >
              <Ionicons name={value <= shown ? "star" : "star-outline"} size={36} color={value <= shown ? "#e2a400" : "#c9d1c3"} />
            </Pressable>
          ))}
        </View>
        <Text style={r.word}>
          {trade.myReview?.rating ? `${trade.myReview.rating} stars` : alreadyRated ? "Already reviewed" : stars ? labels[stars] : "Tap a star"}
        </Text>

        {!alreadyRated ? (
          <>
            <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6 }}>
              {TAGS.map(({ code: tag, label }) => {
                const on = tags.includes(tag);
                return (
                  <Pressable
                    key={tag}
                    onPress={() => setTags((t) => (on ? t.filter((x) => x !== tag) : [...t, tag]))}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    style={[r.tag, on ? r.tagOn : null]}
                  >
                    <Text style={[r.tagText, on ? { color: rd.white } : null]}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={{ alignSelf: "stretch", gap: 5 }}>
              <Text style={r.label}>
                Describe your experience <Text style={{ fontFamily: rf.regular, color: rd.muted }}>optional</Text>
              </Text>
              <TextInput
                value={comment}
                onChangeText={setComment}
                maxLength={400}
                multiline
                placeholder="How did the swap go?"
                placeholderTextColor="#8a8f85"
                textAlignVertical="top"
                style={r.field}
              />
            </View>
            <Text style={r.foot}>Your review helps keep Baylo trustworthy.</Text>
          </>
        ) : trade.myReview ? (
          <Text style={r.foot}>{`You rated ${first} ${trade.myReview.rating}/5.`}</Text>
        ) : null}

        {error ? <Text accessibilityLiveRegion="polite" style={r.error}>{error}</Text> : null}
        {history.isError ? <Text style={r.error}>Could not load this trade. Try again from Trades history.</Text> : null}
      </ScrollView>

      <View style={[r.bar, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        {alreadyRated ? (
          <Pressable onPress={goBack} style={[r.btn, { backgroundColor: rd.control }]} accessibilityRole="button">
            <Text style={[r.btnText, { color: rd.ink }]}>Back</Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={submitReview}
            disabled={submit.isPending || stars === 0}
            style={[r.btn, { backgroundColor: rd.yellow, opacity: stars > 0 ? 1 : 0.5 }]}
            accessibilityRole="button"
          >
            <Text style={[r.btnText, { color: rd.ink }]}>{submit.isPending ? "Sending…" : "Submit review"}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

/**
 * Board C3's quick tags, sent as codes in their own field (Review.tags,
 * 1 Dec 2026). The server knows these four codes and drops anything else.
 */
const TAGS = [
  { code: "ON_TIME", label: "On time" },
  { code: "AS_DESCRIBED", label: "Item as described" },
  { code: "FRIENDLY", label: "Friendly" },
  { code: "EASY_TO_TALK_TO", label: "Easy to talk to" },
] as const;

const r = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, paddingLeft: 4, paddingRight: 10, borderBottomWidth: 1, borderBottomColor: rd.line },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  avatar: { width: 40, height: 40, borderRadius: 20, overflow: "hidden" },
  avatarText: { fontFamily: rf.bold, fontSize: 16, color: rd.ink },
  name: { fontFamily: rf.bold, fontSize: 16, color: rd.ink },
  sub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  deal: { paddingVertical: 10, paddingHorizontal: 12, backgroundColor: "#f7f9f5", borderBottomWidth: 1, borderBottomColor: rd.line, gap: 10 },
  thumb: { width: 46, height: 46, borderRadius: 8, overflow: "hidden", backgroundColor: rd.field },
  dealTitle: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  step: { fontFamily: rf.semi, fontSize: 11.5, color: rd.ink, textAlign: "center" },
  h: { fontFamily: rf.bold, fontSize: 19, color: rd.ink, textAlign: "center" },
  word: { fontFamily: rf.bold, fontSize: 15, color: "#b8860b", marginTop: -4 },
  tag: { borderWidth: 1, borderColor: rd.chipLine, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 12 },
  tagOn: { backgroundColor: rd.ink, borderColor: rd.ink },
  tagText: { fontFamily: rf.semi, fontSize: 13.5, color: rd.ink },
  label: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  field: { borderRadius: 10, padding: 12, minHeight: 64, fontFamily: rf.regular, fontSize: 14.5, color: rd.ink, borderWidth: 2, borderStyle: "dashed", borderColor: "#e0d3b8", backgroundColor: "#fffdf6" },
  foot: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted, textAlign: "center" },
  error: { fontFamily: rf.semi, fontSize: 13.5, color: rd.red, textAlign: "center" },
  bar: { paddingTop: 12, paddingHorizontal: 16, borderTopWidth: 1, borderTopColor: rd.line, gap: 8 },
  btn: { borderRadius: 12, padding: 14, alignItems: "center" },
  btnText: { fontFamily: rf.bold, fontSize: 15.5 },
});

function TradeLookupState({
  variant,
  onBack,
  onRetry,
  colors,
  dark,
  topInset,
}: {
  variant: "loading" | "missing" | "error";
  onBack: () => void;
  onRetry?: () => void;
  colors: { background: string; surface: string; ink: string; secondary: string; border: string; gold: string };
  dark: boolean;
  topInset: number;
}) {
  const loading = variant === "loading";
  const title = loading
    ? "Finding your completed trade"
    : variant === "error"
      ? "Couldn't load your trade"
      : "Trade details unavailable";
  const message = loading
    ? "Your trade is complete. We're loading the details for your review."
    : variant === "error"
      ? "We couldn't check the completed trade just now. Try again."
      : "That completed trade is no longer available.";

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: topInset }}>
      <Header title="Rate trade" onBack={onBack} colors={colors} />
      {loading ? (
        <View style={{ flex: 1, justifyContent: "center", paddingHorizontal: 16 }}>
          <View
            style={{
              alignSelf: "center",
              width: "100%",
              maxWidth: 460,
              minHeight: 104,
              flexDirection: "row",
              alignItems: "center",
              gap: 14,
              padding: 14,
              borderRadius: 18,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              shadowColor: "#000000",
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.06,
              shadowRadius: 4,
              elevation: 1,
            }}
            accessibilityRole="progressbar"
            accessibilityLabel="Finding your completed trade"
          >
            <View
              style={{
                width: 64,
                height: 64,
                borderRadius: 32,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: dark ? "#2D3C31" : offerColor.trackGreen,
              }}
            >
              <Image
                source={MASCOT.search}
                contentFit="contain"
                style={{ width: 52, height: 52 }}
                accessible={false}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <Text
                accessibilityRole="header"
                style={[textStyle(offerType.buttonSecondary), { color: colors.ink }]}
              >
                {title}
              </Text>
              <Text style={[textStyle(offerType.helper), { color: colors.secondary }]}>
                {message}
              </Text>
            </View>
            <ActivityIndicator size="small" color={offerColor.green} accessibilityLabel="Loading trade" />
          </View>
        </View>
      ) : (
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 24,
            gap: 14,
          }}
        >
          <Image
            source={variant === "error" ? MASCOT.worry : MASCOT.search}
            contentFit="contain"
            style={{ width: 140, height: 140 }}
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
          <Text
            accessibilityRole="header"
            style={[textStyle(offerType.screenHeading), { color: colors.ink, textAlign: "center" }]}
          >
            {title}
          </Text>
          <Text style={[textStyle(offerType.body), { color: colors.secondary, textAlign: "center" }]}>
            {message}
          </Text>
          {variant === "error" ? (
            <Pressable
              onPress={onRetry}
              style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 16 }}
              accessibilityRole="button"
            >
              <Text style={[textStyle(offerType.buttonSecondary), { color: colors.gold }]}>Try again</Text>
            </Pressable>
          ) : null}
        </View>
      )}
    </View>
  );
}

function Header({ title, onBack, colors }: { title: string; onBack: () => void; colors: { ink: string; border: string } }) {
  return (
    <View style={{ height: 52, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <Pressable onPress={onBack} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }} accessibilityRole="button" accessibilityLabel="Go back">
        <Ionicons name="chevron-back" size={22} color={colors.ink} />
      </Pressable>
      <Text style={[textStyle(offerType.navTitle), { color: colors.ink, marginLeft: 4 }]}>{title}</Text>
    </View>
  );
}
