import { askCancelReason } from "../src/lib/cancel-reasons";
import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { ApiError } from "../src/api/client";
import { showDialog } from "../src/components/dialog";
import {
  planConflictOf,
  replacesOf,
  meetupPlanPassed,
  suggestRoom,
  useActiveTrades,
  useCancelTrade,
  useMeetupOptions,
  useProposeMeetup,
} from "../src/api/trades";
import type { MeetupPlan, SafeZoneHub } from "../src/api/types";
import { Splash } from "../src/components/Splash";
import { Tappable } from "../src/components/Tappable";
import { OfferScreenHost } from "../src/components/offer/chrome";
import { firstName } from "../src/components/offer/copy";
import {
  HubPickerSheet,
  SafeHubRewardSheet,
} from "../src/components/trades/MeetupSheets";
import { SuggestionCard } from "../src/components/trades/TradePanels";
import { showMeetupCounterIntro } from "../src/components/trades/meetup-counter-intro";
import { Gutter, TradesBackTitle } from "../src/components/trades/chrome";
import * as copy from "../src/components/trades/copy";
import { TradesErrorPanel, TradesSkeleton } from "../src/components/trades/states";
import { meetupWhen, shortDate } from "../src/lib/gap";
import { distanceKm, formatDistanceKm, useLastKnownLocation } from "../src/lib/hub-distance";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RdClose } from "../src/components/market/glyphs";
import { rd, rf } from "../src/theme/redesign";
import {
  MEETUP_MAX_DAYS_AHEAD,
  addDays,
  combine,
  fullWhen,
  meetupGap,
  pickerStartTime,
  startOfDay,
  type ClockTime,
  type MeetupGap,
} from "../src/lib/meetup-when";
import { useTradeLiveness } from "../src/lib/trade-liveness";
import { color, space, textStyle, type } from "../src/theme/tokens";
import { MascotEmptyState } from "../src/components/MascotEmptyState";
import { Ticket, PAPER, NOTE } from "../src/components/paper-kit";

/**
 * The hub picker: "Plan your meetup with Aj" (three-step layout, Oct 2026).
 *
 * Opened from the trade screen's hub step ("Choose a hub", "Suggest another",
 * "Change suggestion"). It does ONE thing — POST …/meetup — and goes back.
 * Agreeing to the other person's suggestion is on the trade screen.
 *
 * ══ UNCHANGED FROM THE SCREEN IT REPLACES ═══════════════════════════════════
 *
 *   - THE PLAN IS NOT THE CLAIM. Nothing here writes `safeZoneHubId`.
 *   - Nothing here issues codes.
 *   - Any active hub can be suggested; only a hub both listings name earns the
 *     safe hub reward at confirmation. The server's rule, not this screen's.
 *   - The standing plan seeds the form, so a counter changes one half, not both.
 *   - `meta.rule` failures: a closed hub is un-selected; an unknown one
 *     refetches the list.
 *   - The payload is {hubId, at, note, replaces}, built exactly as before.
 *
 * ══ WHAT CHANGED (Oct 2026) ═════════════════════════════════════════════════
 *
 *   - Three numbered steps — Where, When, Note — each ticked once done, so all
 *     of it fits on one screen. Where is ONE card showing the chosen hub; the
 *     list moved into a searchable sheet (MeetupSheets.tsx), the partner's
 *     suggestion and the shared hubs pinned first, the rest by city.
 *   - The time is a full-width row, not a chip.
 *   - The button says what is missing instead of greying out silently, and a
 *     plain-words summary sits above it once everything is chosen.
 *   - A time earlier than now, or a day past the server's 90-day limit, is
 *     refused HERE, before a round trip. The server's checks stay the backstop
 *     (it allows 15 minutes of slack in the past; this screen allows none).
 *   - "Safe hub reward" opens a sheet that explains it.
 *
 * ══ A PICK OVER SOMEBODY ELSE'S PLAN IS A COUNTER, AND SAYS SO ══════════════
 *
 * Since 8 Oct 2026 the server refuses a fresh pick while the partner's
 * suggestion stands, and takes a counter only when it names the plan it
 * replaces. `basis` is that plan: the one standing when this screen first
 * read fresh data, not whatever a later refetch brought in, so a suggestion
 * that lands while somebody is picking is SHOWN to them (a 409) rather than
 * silently countered. On MEETUP_PENDING_FROM_PARTNER the screen swaps to the
 * partner's suggestion with Agree / Suggest another; "Suggest another" makes
 * that suggestion the basis and keeps every choice already made here.
 */
export default function TradeMeetupScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string }>();

  const active = useActiveTrades();
  const options = useMeetupOptions(id);
  const propose = useProposeMeetup(id);
  const cancel = useCancelTrade();
  const location = useLastKnownLocation();

  const trade = (active.data?.trades ?? []).find((t) => t.id === id) ?? null;
  const plan = options.data ? options.data.plan : (trade?.meetup ?? null);
  const you = options.data?.you ?? (trade?.direction === "sent" ? "sender" : "receiver");
  const theirSuggestion = plan && !plan.agreedAt && plan.proposedBy !== you ? plan.hub.id : null;
  // Its time has passed: rescheduling is free (9 Dec 2026, was 24 h later).
  const expiredPlan = !!plan && meetupPlanPassed(plan.at);

  useTradeLiveness(
    useCallback(
      (o: { cancelRefetch: boolean }) => Promise.all([active.refetch(o), options.refetch(o)]),
      [active.refetch, options.refetch],
    ),
  );

  const [hubId, setHubId] = useState<string | null>(null);
  const [day, setDay] = useState<Date | null>(null);
  const [time, setTime] = useState<ClockTime | null>(null);
  const [note, setNote] = useState("");
  const [picking, setPicking] = useState<"date" | "time" | null>(null);
  const [sheet, setSheet] = useState<"hubs" | null>(null);
  const [rewardOpen, setRewardOpen] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  /** The plan a send counters. `undefined` until fresh data has arrived. */
  const [basis, setBasis] = useState<MeetupPlan | null | undefined>(undefined);
  /** The partner's suggestion a 409 handed back, while it is on screen. */
  const [conflictPlan, setConflictPlan] = useState<MeetupPlan | null>(null);

  // Fresh, not cached: staleTime 0 refetches on mount, and the cached copy
  // shown meanwhile is exactly the one that may predate the partner's pick.
  useEffect(() => {
    if (basis === undefined && options.isFetchedAfterMount && options.data) setBasis(options.data.plan);
  }, [basis, options.isFetchedAfterMount, options.data]);

  // Local choice wins; the standing plan fills in what was not touched.
  const previousPlanAt = plan ? new Date(plan.at) : null;
  const planAt = plan && !expiredPlan ? previousPlanAt : null;
  const chosenHubId = hubId ?? plan?.hub.id ?? null;
  const chosenDay = day ?? (planAt ? startOfDay(planAt) : expiredPlan ? addDays(startOfDay(new Date()), 1) : null);
  const chosenTime = time ?? (planAt
    ? { h: planAt.getHours(), m: planAt.getMinutes() }
    : expiredPlan && previousPlanAt
      ? { h: previousPlanAt.getHours(), m: previousPlanAt.getMinutes() }
      : null);
  const chosenWhen = chosenDay && chosenTime ? combine(chosenDay, chosenTime) : null;

  const partner = firstName(trade?.counterparty.name ?? "them");

  const shared = useMemo(() => new Set(options.data?.sharedHubIds ?? []), [options.data]);
  const hubs = options.data?.hubs ?? [];
  const kmTo = useMemo(
    () => (location ? (h: SafeZoneHub) => distanceKm(location.latitude, location.longitude, h) : null),
    [location],
  );
  // A HUB YOU BOTH LISTED IS CHOSEN FOR YOU (7 Nov 2026), so only the time is
  // left to pick. Nearest first when the phone already knows where it is.
  // Still "Tap to change"; never overrides a plan already on the table or a
  // hub picked here.
  const defaultHubId = useMemo(() => {
    const candidates = hubs.filter((h) => shared.has(h.id));
    if (candidates.length === 0) return null;
    if (!kmTo) return candidates[0]!.id;
    return [...candidates].sort((a, b) => kmTo(a) - kmTo(b))[0]!.id;
  }, [hubs, shared, kmTo]);
  // ── The counter limit (29 Nov 2026) ──
  // Sending from here COUNTERS the standing plan when it is the partner's or
  // already agreed. After MAX counters the server only takes the fair hub, so
  // the hub is fixed to it and the screen says why, with a free cancel.
  //
  // 9 Dec 2026: the fair hub is ONE last suggestion, not an endless one. Once
  // it is used too ("none"), this screen only offers Agree and a free cancel.
  // A plan whose time has passed is rescheduled free, so it is not a counter.
  const standingNow = basis !== undefined ? basis : plan;
  const isCounter =
    !!standingNow && !meetupPlanPassed(standingNow.at) && (standingNow.proposedBy !== you || !!standingNow.agreedAt);
  const counterInfo = options.data?.counters;
  const fair = options.data?.fairHub ?? null;
  const room = isCounter ? suggestRoom(counterInfo, standingNow) : "any";
  const limitReached = room !== "any";
  // No fair hub can be worked out (neither listing has a hub or an area): the
  // server takes no suggestion then, so the screen offers Agree and cancel
  // instead of a Send that is always refused (10 Dec 2026).
  const allUsed = room === "none" || (room === "fairOnly" && !!options.data && !fair);
  const effectiveHubId = limitReached && fair ? fair.hub.id : (chosenHubId ?? defaultHubId);
  const chosenHub = hubs.find((h) => h.id === effectiveHubId) ?? null;

  const apiError = active.error instanceof ApiError ? active.error : null;
  if (apiError?.code === "UNAUTHENTICATED") return <Splash waitingOn="Signing you back in" />;

  const title = copy.picker.title(partner);

  if (options.isPending || (!trade && active.isPending)) {
    return (
      <OfferScreenHost imeInset={0}>
        <TradesBackTitle title={title} onBack={() => router.back()} />
        <TradesSkeleton />
      </OfferScreenHost>
    );
  }
  if (!trade && !options.data) {
    return (
      <OfferScreenHost imeInset={0}>
        <TradesBackTitle title={title} onBack={() => router.back()} />
        {options.isError ? (
          <TradesErrorPanel onRetry={() => void Promise.all([active.refetch(), options.refetch()])} />
        ) : (
          <Gutter style={{ paddingTop: 18 }}>
            <Text style={[textStyle(type.detailBody), { color: color.inkSecondary }]}>
              That trade is not open any more.
            </Text>
          </Gutter>
        )}
      </OfferScreenHost>
    );
  }
  if (hubs.length === 0 && !options.isError) {
    return (
      <OfferScreenHost imeInset={0}>
        <TradesBackTitle title={title} onBack={() => router.back()} />
        <Gutter style={{ paddingTop: 18 }}>
          <Text style={[textStyle(type.detailBody), { color: color.inkSecondary }]}>
            {copy.meetup.noHubsAtAll}
          </Text>
        </Gutter>
      </OfferScreenHost>
    );
  }

  const onError = (e: unknown) => {
    const planConflict = planConflictOf(e);
    if (planConflict) {
      const standing = planConflict.plan;
      if (standing && !standing.agreedAt && standing.proposedBy !== you) {
        setFailure(null);
        setConflictPlan(standing);
        return;
      }
      // Agreed, or the viewer's own (another device), or gone: say so, and
      // make the next send name what is really standing.
      setBasis(standing);
      setFailure(
        standing?.agreedAt
          ? copy.picker.alreadyAgreed(partner, copy.meetup.where(standing.hub.name, meetupWhen(new Date(standing.at))))
          : copy.picker.planChanged,
      );
      return;
    }
    if (e instanceof ApiError) {
      const rule = (e.meta as { rule?: string } | undefined)?.rule;
      setFailure(rule === "SAFEZONE_HUB_CLOSED" ? copy.meetup.hubClosed : e.message);
      // Too soon to change your own suggestion again: the choice stays as it is.
      if (rule && rule !== "MEETUP_CHANGE_TOO_SOON") setHubId(null);
      if (rule === "SAFEZONE_HUB_INVALID" || rule === "MEETUP_COUNTER_LIMIT") void options.refetch();
      return;
    }
    setFailure("That did not go through. Nothing has changed.");
  };

  const confirmCancel = () => {
    if (!id) return;
    showDialog(
      "Cancel this trade?",
      "It costs nothing: any bridging fee comes back to you in full, and both items go back on the market.",
      [
        { text: "Keep trading", style: "cancel" },
        {
          text: "Cancel trade",
          style: "destructive",
          onPress: async () => {
            const reason = await askCancelReason(partner);
            cancel.mutate({ tradeId: id, reason }, { onSuccess: () => router.back(), onError: () => setFailure("We could not cancel that just now. Try again.") });
          },
        },
      ],
      { pose: "worry" },
    );
  };

  const gapNow = () => meetupGap({ hubId: chosenHub?.id ?? null, day: chosenDay, time: chosenTime, now: new Date() });

  const send = () => {
    // Checked again at the tap, not only at render: a screen left open can
    // cross the chosen time without re-rendering.
    const missing = gapNow();
    if (missing || !chosenHub || !chosenWhen) {
      if (missing) setFailure(gapLabel(missing));
      return;
    }
    setFailure(null);
    const standing = basis !== undefined ? basis : plan;
    // A fresh pick only over nothing, or over the viewer's own unanswered one.
    const counters = !!standing && (standing.proposedBy !== you || !!standing.agreedAt);
    propose.mutate(
      { hubId: chosenHub.id, at: chosenWhen, note, replaces: counters ? replacesOf(standing) : undefined },
      { onSuccess: () => router.back(), onError },
    );
  };

  if (conflictPlan && id) {
    return (
      <OfferScreenHost imeInset={0}>
        <TradesBackTitle title={title} onBack={() => router.back()} />
        <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: 24 }}>
          <Gutter style={{ paddingTop: space.home.tileBody }}>
            <SuggestionCard
              tradeId={id}
              plan={conflictPlan}
              partner={partner}
              shared={shared.has(conflictPlan.hub.id)}
              notice={copy.picker.alreadySuggested(partner)}
              onAgreed={() => router.back()}
              onSuggestAnother={
                suggestRoom(counterInfo, conflictPlan) === "none"
                  ? undefined
                  : () =>
                      showMeetupCounterIntro(() => {
                        setBasis(conflictPlan);
                        setConflictPlan(null);
                      })
              }
            />
          </Gutter>
          {/* The duck in the space below the card (7 Nov 2026), centred. */}
          <View style={{ flex: 1, justifyContent: "center", paddingTop: 24 }}>
            <MascotEmptyState
              pose="search"
              size={120}
              title={`${partner} picked a place`}
              message="Agree to lock it in, or suggest another place."
            />
          </View>
        </ScrollView>
      </OfferScreenHost>
    );
  }

  const now = new Date();
  const today = startOfDay(now);
  const tomorrow = addDays(today, 1);
  const isToday = !!chosenDay && chosenDay.getTime() === today.getTime();
  const isTomorrow = !!chosenDay && chosenDay.getTime() === tomorrow.getTime();
  const otherDay = !!chosenDay && !isToday && !isTomorrow;

  const gap = gapNow();
  const whenProblem = gap === "past" || gap === "tooFar" ? gapLabel(gap) : null;

  const onPicked = (e: DateTimePickerEvent, picked?: Date) => {
    const mode = picking;
    setPicking(null);
    if (e.type === "dismissed" || !picked) return;
    setFailure(null);
    if (mode === "date") setDay(startOfDay(picked));
    else setTime({ h: picked.getHours(), m: picked.getMinutes() });
  };

  const pickDay = (d: Date) => {
    setFailure(null);
    setDay(d);
  };

  // Board 11e's hub list: the chosen one, then shared hubs, then nearest; three rows.
  const hubRows = (() => {
    const pool = hubs.filter((h) => h.isActive || h.id === chosenHub?.id);
    const rank = (h: SafeZoneHub) =>
      (h.id === chosenHub?.id ? 0 : 4) + (shared.has(h.id) ? 0 : 2) + (h.id === theirSuggestion ? 0 : 1);
    return [...pool]
      .sort((a, b) => rank(a) - rank(b) || (kmTo ? kmTo(a) - kmTo(b) : 0))
      .slice(0, 3);
  })();
  const isTime = (h: number) => !!chosenTime && chosenTime.h === h && chosenTime.m === 0;
  const otherTime = !!chosenTime && !QUICK_TIMES.some((q) => isTime(q.h));
  const maxSuggestions = counterInfo?.max ?? 3;

  return (
    <View style={[ms.screen, { paddingTop: insets.top }]} pointerEvents={propose.isPending ? "none" : "auto"}>
      <View style={ms.grip} />
      <View style={ms.head}>
        <Text style={ms.h1} accessibilityRole="header">{`Plan your meetup with ${partner}`}</Text>
        <Tappable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Close" style={ms.close}>
          <RdClose size={13} color={rd.ink} w={2.6} />
        </Tappable>
      </View>

      <ScrollView contentContainerStyle={ms.body} keyboardShouldPersistTaps="handled">
        {options.isError ? <TradesErrorPanel onRetry={() => void options.refetch()} /> : null}

        <Text style={ms.label}>Where</Text>
        {expiredPlan && plan ? (
          // Copilot's reschedule note, restyled as the screen's own notice (9 Dec 2026).
          <View style={ms.notice}>
            <View style={ms.freePill}>
              <Text style={ms.freePillText}>Free</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={ms.noticeTitle}>{`${fullWhen(new Date(plan.at))} has passed`}</Text>
              <Text style={ms.small}>{`Pick a new place and time for ${partner} to agree to. It doesn't use up a suggestion.`}</Text>
            </View>
          </View>
        ) : null}
        {limitReached ? (
          <CounterLimitCard partner={partner} max={maxSuggestions} fair={allUsed ? null : fair} allUsed={room === "none"} cancelling={cancel.isPending} onCancel={confirmCancel} />
        ) : null}
        {allUsed && standingNow && id ? (
          standingNow.agreedAt ? (
            <Text style={ms.small}>{`You both agreed: ${copy.meetup.where(standingNow.hub.name, meetupWhen(new Date(standingNow.at)))}.`}</Text>
          ) : (
            <SuggestionCard
              tradeId={id}
              plan={standingNow}
              partner={partner}
              shared={shared.has(standingNow.hub.id)}
              onAgreed={() => router.back()}
            />
          )
        ) : null}
        {allUsed ? null : (<>
        {(limitReached && chosenHub ? [chosenHub] : hubRows).map((h) => {
          const on = chosenHub?.id === h.id;
          const km = kmTo ? kmTo(h) : null;
          const whose = shared.has(h.id) ? "on both your listings" : h.id === theirSuggestion ? `${partner} suggested it` : null;
          return (
            <Tappable
              key={h.id}
              onPress={limitReached ? undefined : () => {
                setFailure(null);
                setHubId(h.id);
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${h.name}. ${[h.typeLabel, whose, km !== null ? formatDistanceKm(km) : null].filter(Boolean).join(", ")}`}
              style={[ms.hub, on && ms.hubOn]}
            >
              <View style={[ms.radio, on && ms.radioOn]} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                  <Text style={[ms.hubName, !h.isActive && { textDecorationLine: "line-through" }]}>{h.name}</Text>
                  {shared.has(h.id) ? (
                    <Tappable onPress={() => setRewardOpen(true)} accessibilityRole="button" accessibilityLabel="What is the Safe hub reward?" hitSlop={6} style={ms.reward}>
                      <Text style={ms.rewardText}>Safe hub reward</Text>
                    </Tappable>
                  ) : null}
                </View>
                <Text style={ms.hubSub} numberOfLines={1}>
                  {[h.typeLabel, whose, km !== null ? formatDistanceKm(km) : null].filter(Boolean).join(" · ")}
                </Text>
              </View>
            </Tappable>
          );
        })}
        {!limitReached ? (
          <Tappable onPress={() => setSheet("hubs")} accessibilityRole="button" hitSlop={6} style={{ alignSelf: "flex-start" }}>
            <Text style={ms.link}>Choose another hub</Text>
          </Tappable>
        ) : null}
        {isCounter && counterInfo && !limitReached ? (
          <Text style={ms.small}>
            {counterInfo.yoursLeft === 1
              ? "This is your last free choice of place. After it you get one more suggestion, at the fairest hub for you both, and then you can only agree or cancel."
              : `You can suggest another place ${counterInfo.yoursLeft} more times.`}
          </Text>
        ) : null}

        <Text style={[ms.label, { marginTop: 2 }]}>When</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} accessibilityRole="radiogroup">
          <Pick label={copy.picker.today} on={isToday} onPress={() => pickDay(today)} />
          <Pick label={copy.picker.tomorrow} on={isTomorrow} onPress={() => pickDay(tomorrow)} />
          {otherDay ? <Pick label={shortDate(chosenDay!)} on onPress={() => setPicking("date")} /> : null}
          <Pick label="Pick a date" on={false} onPress={() => setPicking("date")} />
        </ScrollView>
        <View style={{ flexDirection: "row", gap: 6 }} accessibilityRole="radiogroup">
          {QUICK_TIMES.map((q) => (
            <Pick
              key={q.label}
              label={q.label}
              on={isTime(q.h)}
              grow
              onPress={() => {
                setFailure(null);
                setTime({ h: q.h, m: 0 });
              }}
            />
          ))}
        </View>
        <Pick
          label={otherTime ? `Other time: ${twelve(chosenTime!)}` : "Other time"}
          on={otherTime}
          onPress={() => setPicking("time")}
        />
        {whenProblem ? (
          <Text accessibilityLiveRegion="polite" style={[ms.small, { color: rd.red }]}>
            {whenProblem}
          </Text>
        ) : null}

        {picking ? (
          <DateTimePicker
            value={picking === "date" ? (chosenDay ?? tomorrow) : (chosenWhen ?? pickerStartTime(chosenDay, now))}
            mode={picking}
            display={Platform.OS === "ios" ? "spinner" : "default"}
            minimumDate={picking === "date" ? today : undefined}
            maximumDate={picking === "date" ? addDays(today, MEETUP_MAX_DAYS_AHEAD) : undefined}
            onChange={onPicked}
          />
        ) : null}

        <TextInput
          value={note}
          onChangeText={setNote}
          maxLength={200}
          placeholder="Note (optional), e.g. I'll wear a green cap"
          placeholderTextColor={rd.muted}
          style={ms.note}
          cursorColor={rd.green}
          accessibilityLabel="Note, optional"
        />
        </>)}
      </ScrollView>

      <View style={[ms.bar, { paddingBottom: Math.max(16, insets.bottom) }]}>
        {failure ? (
          <Text accessibilityLiveRegion="polite" style={[ms.small, { color: rd.red, textAlign: "center" }]}>
            {failure}
          </Text>
        ) : !gap && chosenHub && chosenWhen ? (
          <Text style={[ms.small, { color: rd.ink, textAlign: "center" }]}>{copy.picker.summary(fullWhen(chosenWhen), chosenHub.name)}</Text>
        ) : null}
        {allUsed ? null : (
          <>
            <Ticket label={propose.isPending ? "Sending…" : gap ? gapLabel(gap) : `Suggest to ${partner}`} onPress={send} disabled={!!gap || propose.isPending} />
            <Text style={[ms.small, { textAlign: "center" }]}>
              {expiredPlan
                ? `${partner} needs to agree to the new meetup. This reschedule doesn't use a suggestion.`
                : limitReached
                  ? `This is your last suggestion. After it you can only agree or cancel at no cost.`
                  : `${partner} can agree or suggest another. You each get ${maxSuggestions} suggestions, then one last one at a fair hub Baylo picks.`}
            </Text>
          </>
        )}
      </View>

      {sheet === "hubs" ? (
        <HubPickerSheet
          hubs={hubs}
          shared={shared}
          suggestedId={theirSuggestion}
          partner={partner}
          selectedId={chosenHub?.id ?? null}
          kmTo={kmTo}
          showNoShared={shared.size === 0}
          onPick={(picked) => {
            setFailure(null);
            setHubId(picked);
            setSheet(null);
          }}
          onReward={() => setRewardOpen(true)}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {rewardOpen ? <SafeHubRewardSheet onClose={() => setRewardOpen(false)} /> : null}
    </View>
  );
}

const QUICK_TIMES = [
  { label: "10:00 AM", h: 10 },
  { label: "1:00 PM", h: 13 },
  { label: "3:00 PM", h: 15 },
  { label: "5:00 PM", h: 17 },
] as const;

/** "6:30 PM". */
function twelve(t: ClockTime): string {
  const h = t.h % 12 || 12;
  return `${h}:${String(t.m).padStart(2, "0")} ${t.h >= 12 ? "PM" : "AM"}`;
}

function Pick({ label, on, grow, onPress }: { label: string; on: boolean; grow?: boolean; onPress: () => void }) {
  return (
    <Tappable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      accessibilityLabel={label}
      style={[ms.pick, on && ms.pickOn, grow && { flex: 1, paddingHorizontal: 4, alignItems: "center" }]}
      pressedStyle={{ opacity: 0.8 }}
    >
      <Text style={[ms.pickText, on && { color: rd.white }]} numberOfLines={1}>
        {label}
      </Text>
    </Tappable>
  );
}

const ms = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PAPER },
  grip: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: rd.chipLine, marginTop: 8 },
  head: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 10 },
  h1: { flex: 1, fontFamily: rf.bold, fontSize: 19, color: rd.ink },
  close: { width: 32, height: 32, borderRadius: 16, backgroundColor: rd.field, alignItems: "center", justifyContent: "center" },
  body: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 16, gap: 10 },
  label: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  hub: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: rd.line, borderRadius: 12, paddingVertical: 9, paddingHorizontal: 10 },
  hubOn: { borderWidth: 2, borderColor: rd.green },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: "#b9c2b3" },
  radioOn: { borderWidth: 7, borderColor: rd.green },
  hubName: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  hubSub: { fontFamily: rf.regular, fontSize: 12, color: rd.muted },
  reward: { backgroundColor: rd.yellow, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1 },
  rewardText: { fontFamily: rf.bold, fontSize: 10.5, color: rd.ink },
  link: { fontFamily: rf.bold, fontSize: 13.5, color: rd.green },
  small: { fontFamily: rf.regular, fontSize: 12, lineHeight: 17, color: rd.muted },
  pick: { borderWidth: 1, borderColor: rd.chipLine, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12, alignSelf: "flex-start" },
  pickOn: { backgroundColor: rd.ink, borderColor: rd.ink },
  pickText: { fontFamily: rf.semi, fontSize: 13.5, color: rd.ink },
  note: { borderWidth: 1, borderColor: rd.chipLine, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12, fontFamily: rf.regular, fontSize: 14, color: rd.ink },
  notice: { flexDirection: "row", alignItems: "flex-start", gap: 10, backgroundColor: NOTE, borderRadius: 12, padding: 12 },
  noticeTitle: { fontFamily: rf.bold, fontSize: 13.5, color: rd.ink },
  freePill: { backgroundColor: rd.green, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2, marginTop: 1 },
  freePillText: { fontFamily: rf.bold, fontSize: 11, color: rd.white },
  limit: { backgroundColor: rd.field, borderRadius: 12, padding: 14, gap: 6 },
  limitTitle: { fontFamily: rf.bold, fontSize: 14.5, color: rd.ink },
  limitBody: { fontFamily: rf.regular, fontSize: 13, lineHeight: 18, color: rd.ink2 },
  limitCancel: { fontFamily: rf.bold, fontSize: 13.5, color: rd.red, marginTop: 2 },
  bar: { paddingHorizontal: 16, paddingTop: 10, gap: 6, backgroundColor: PAPER },
  send: { backgroundColor: rd.green, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  sendText: { fontFamily: rf.bold, fontSize: 16, color: rd.white },
});

/* ─────────────────────────────── pieces ─────────────────────────────── */

/** The button's words for what is still missing. */
/**
 * Shown once the viewer has countered MAX times (29 Nov 2026): the hub is
 * fixed to the fairest one for both, and cancelling is offered as free.
 */
function CounterLimitCard({
  partner,
  max,
  fair,
  allUsed = false,
  cancelling,
  onCancel,
}: {
  partner: string;
  max: number;
  fair: { hub: SafeZoneHub; kmFromYours: number | null; kmFromTheirs: number | null } | null;
  /** The one fair-hub suggestion is used too (9 Dec 2026): agree or cancel. */
  allUsed?: boolean;
  cancelling: boolean;
  onCancel: () => void;
}) {
  const distances =
    fair && fair.kmFromYours !== null && fair.kmFromTheirs !== null
      ? ` It is about ${fair.kmFromYours} km from your hubs and ${fair.kmFromTheirs} km from ${partner}'s.`
      : "";
  return (
    <View style={ms.limit}>
      <Text style={ms.limitTitle}>
        {allUsed ? "You have used all your suggestions" : fair ? `Meet in the middle at ${fair.hub.name}` : "Time to settle the meeting"}
      </Text>
      <Text style={ms.limitBody}>
        {allUsed
          ? `Your ${max} suggestions and your one at the fair hub are used up, so the plan stays as it is. Agree to it, or cancel the trade at no cost.`
          : fair
          ? `You have suggested another place ${max} times. To settle it, Baylo picked the fairest hub for you both.${distances} Pick a time there for your last suggestion, or cancel the trade at no cost.`
          : `You have suggested another place ${max} times. Agree to the current plan, or cancel the trade at no cost.`}
      </Text>
      <Tappable onPress={onCancel} disabled={cancelling} accessibilityRole="button" accessibilityLabel="Cancel trade at no cost">
        <Text style={ms.limitCancel}>
          {cancelling ? "Cancelling…" : "Cancel trade at no cost"}
        </Text>
      </Tappable>
    </View>
  );
}

function gapLabel(gap: MeetupGap): string {
  switch (gap) {
    case "hub":
      return copy.picker.needHub;
    case "day":
      return copy.picker.needDay;
    case "time":
      return copy.picker.needTime;
    case "past":
      return copy.picker.pastTime;
    case "tooFar":
      return copy.picker.tooFar(MEETUP_MAX_DAYS_AHEAD);
  }
}

