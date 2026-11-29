import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, View } from "react-native";

import { ApiError } from "../src/api/client";
import {
  meetupState,
  useActiveTrades,
  useListingOffers,
  useMeetupOptions,
  useArrive,
  useTradeDecision,
  useTradeHistory,
} from "../src/api/trades";
import type { ActiveTrade, LiveOffer, SafeZoneHub } from "../src/api/types";
import { useKeyboardState } from "../src/components/auth-sheet";
import { useMeasuredKeyboardOverlap } from "../src/lib/keyboard-overlap";
import { Splash } from "../src/components/Splash";
import { Tappable } from "../src/components/Tappable";
import {
  CheckIcon,
  ChevronRightIcon,
  CloseIcon,
  MessageIcon,
  PencilIcon,
  PersonIcon,
  SwapIcon,
  WarningIcon,
} from "../src/components/icons";
import { NavDone, OfferScreenHost } from "../src/components/offer/chrome";
import { SheetRow, SheetRows, SheetShell } from "../src/components/sheet-ui";
import { HandoffPanel } from "../src/components/trades/HandoffPanel";
import { MeetupHelpSheet } from "../src/components/trades/MeetupHelpSheet";
import { CardLink } from "../src/components/trades/TradeCard";
import {
  DonePanel,
  FeeNote,
  HubStepPanel,
  OfferPanel,
  RequestPanel,
  WaitingPanel,
} from "../src/components/trades/TradePanels";
import { Gutter, TradesBackTitle } from "../src/components/trades/chrome";
import { useCodeEntry } from "../src/components/trades/code";
import * as copy from "../src/components/trades/copy";
import * as present from "../src/components/trades/present";
import { TradesErrorPanel, TradesSkeleton } from "../src/components/trades/states";
import { useOfferDecisionFlow } from "../src/components/trades/useOfferDecisionFlow";
import { CompareOffer } from "../src/components/trades/CompareOffer";
import { useWithdraw } from "../src/components/trades/useWithdraw";
import { meetupWhen } from "../src/lib/gap";
import { openPremium, premiumGateReason } from "../src/lib/premium";
import { useTradeLiveness } from "../src/lib/trade-liveness";
import { color, icon, size, space, textStyle, type } from "../src/theme/tokens";
import { Image } from "expo-image";
import { RdBack } from "../src/components/market/glyphs";
import { sizedImage } from "../src/media/image-url";
import { bracketOf } from "../src/lib/brackets";
import { rd, rf } from "../src/theme/redesign";
import { FailurePopup } from "../src/components/FailurePopup";
import { distanceKm, formatDistanceKm, useNearHub } from "../src/lib/hub-distance";
import { ensureLocation } from "../src/lib/location-ask";
import { showDialog } from "../src/components/dialog";
import { MASCOT } from "../src/media/mascots";
import { PinIcon } from "../src/components/icons";

/**
 * ONE SCREEN PER TRADE (Round 2, 1 Oct 2026).
 *
 *   /trade?id=<tradeId>        a trade row, in any state, live or finished
 *   /trade?offer=<offerId>     an offer that is not a trade yet
 *   …&handoff=1                open straight on the codes (see below)
 *
 * Header, then the "You give ┆⇄┆ You get" split and the card's progress track,
 * then ONE panel for the step the trade is on, then the bridging fee. Every
 * secondary act lives in the ⋯ menu.
 *
 * ══ WHAT IT REPLACED ════════════════════════════════════════════════════════
 *
 *   app/offer-review.tsx      → redirects here (?offer=); OfferPanel
 *   app/trade-code.tsx        → redirects here (?id=&handoff=1); HandoffPanel
 *   app/trade-summary.tsx     → redirects here (?id=); DonePanel
 *   trades-waiting ?answer=   → redirects here (?id=); RequestPanel
 *   app/trade-meetup.tsx      stays: it is the hub picker this screen opens
 *   app/trades-waiting.tsx    stays: the full "Waiting on them" list
 *
 * ══ THE CODES ARE STILL ISSUED BY ARRIVING AT THEM ══════════════════════════
 *
 * Nothing here changes when codes are minted. The handoff panel calls
 * `confirm/start` on mount, as the code screen did on arrival, and it mounts
 * in exactly the cases that used to land on the code screen:
 *
 *   - CONFIRMING, or ACCEPTED with a hub that was already agreed when the
 *     screen opened (the card's "Show code"); an agreement made while it is
 *     open shows a "Show code" button rather than minting codes on the spot;
 *   - `handoff=1` — the old /trade-code deep link (a trade notification);
 *   - "Meet now and get codes" in the menu — the old Waiting card's tap, which
 *     opened the codes on an accepted trade with no hub agreed.
 *
 * An ACCEPTED trade without an agreed hub otherwise shows the hub step, and
 * opening it issues nothing.
 */
/** Trades already asked "Are you at the hub?" automatically, this app session. */
const askedNearHub = new Set<string>();

export default function TradeScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    id?: string;
    offer?: string;
    handoff?: string;
    /** Set when opened from a listing's offer inbox: that listing's id. */
    listing?: string;
    /** And the inbox's order, comma-separated offer ids, for "Next offer". */
    order?: string;
    /** "1" from the Trades tab's I'm here button: ask "Are you at <hub>?" at once. */
    here?: string;
  }>();
  const tradeId = params.id;
  const offerId = params.offer;

  const active = useActiveTrades();
  const history = useTradeHistory(!!tradeId);
  // How many more places the viewer may suggest, for the meetup card.
  const meetupOptions = useMeetupOptions(
    active.data?.trades.find((x) => x.id === tradeId)?.status === "ACCEPTED" ? tradeId : undefined,
  );
  // A listing's own offers: an offer past the main feed's 50-row cap is still
  // found when it was opened from that listing's inbox.
  const listingOffers = useListingOffers(params.listing || undefined);
  const { keyboardUp } = useKeyboardState();
  const entry = useCodeEntry();
  // The keyboard's real overlap with this screen, MEASURED (18 Nov 2026).
  // The raw keyboard height was added on top of a window Android had already
  // shrunk, so the swap-code field was squeezed and cut off at the top.
  const kb = useMeasuredKeyboardOverlap();
  const scrollRef = useRef<ScrollView>(null);
  // With the keyboard up the swap header drops out above the code field, so
  // start the scroller at the top where the field now is.
  useEffect(() => {
    if (keyboardUp) scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [keyboardUp]);

  useTradeLiveness(active.refetch);

  const [menuOpen, setMenuOpen] = useState(false);
  /** "What happened?" — opened from the handoff panel's link and the ⋯ menu alike. */
  const [helpOpen, setHelpOpen] = useState(false);
  const [forceHandoff, setForceHandoff] = useState(params.handoff === "1");
  const arrivedAgreed = useRef<boolean | null>(null);

  /* ── Resolve the row. The live list first, then history; and the last row
        seen is held across the instant a decision or a completion drops it
        from the list it was found in (offer-review and trade-code both did
        this, for the same reason). ── */
  const liveTrade =
    (tradeId
      ? (active.data?.trades.find((t) => t.id === tradeId) ??
        history.data?.trades.find((t) => t.id === tradeId))
      : null) ?? null;
  const liveOffer =
    (offerId
      ? (active.data?.offers.find((o) => o.id === offerId) ??
        listingOffers.data?.find((o) => o.id === offerId))
      : null) ?? null;
  const [heldTrade, setHeldTrade] = useState<ActiveTrade | null>(null);
  const [heldOffer, setHeldOffer] = useState<LiveOffer | null>(null);
  useEffect(() => {
    if (liveTrade) setHeldTrade(liveTrade);
  }, [liveTrade]);
  useEffect(() => {
    if (liveOffer) setHeldOffer(liveOffer);
  }, [liveOffer]);

  const offerFlow = useOfferDecisionFlow(liveOffer ?? heldOffer);
  const decideTrade = useTradeDecision();
  const arrive = useArrive(tradeId);
  /** "Show code" is reading the location: the button says so instead of looking stuck. */
  const [locating, setLocating] = useState(false);
  /** Board 11b's "Are you at <hub> now?" card, while it is up. */
  const [hubAsk, setHubAsk] = useState<{ hub: SafeZoneHub; km: number | null } | null>(null);
  const [requestFailure, setRequestFailure] = useState<string | null>(null);
  const withdraw = useWithdraw(() => router.back());

  const refreshing = active.isFetching || history.isFetching;
  const trade = liveTrade ?? (refreshing ? heldTrade : null);

  // AN ID THE CACHED LISTS DO NOT HAVE IS ASKED FOR ONCE BEFORE IT IS CALLED
  // GONE. A push opens this screen on lists cached before the event it is
  // about: an offer accepted a moment ago is still under offers[] there, so
  // the brand-new trade looked "not open any more" until the next refetch.
  const refetchedFor = useRef<string | null>(null);
  const missing = (tradeId && !liveTrade) || (offerId && !liveOffer) ? (tradeId ?? offerId) : null;
  useEffect(() => {
    if (!missing || refreshing || refetchedFor.current === missing) return;
    refetchedFor.current = missing;
    void active.refetch();
    if (tradeId) void history.refetch();
  }, [missing, refreshing, active, history, tradeId]);
  // An offer this screen decided stays on screen with its outcome.
  const offer = liveOffer ?? (offerFlow.decided || refreshing ? heldOffer : null);

  /*
   * ASKED NEAR THE HUB (29 Nov 2026). On an agreed meetup you haven't checked
   * in to yet, the screen watches the phone's position (only if location is
   * already allowed) and asks "Are you at <hub> now?" by itself once you are
   * within 1 km. Asked once per trade per app session, so "Not yet" doesn't
   * nag; the Show code button still asks the same thing anywhere.
   */
  const autoAskHub =
    trade &&
    trade.status === "ACCEPTED" &&
    meetupState(trade) === "agreed" &&
    trade.meetup &&
    !trade.arrival?.me &&
    !forceHandoff
      ? trade.meetup.hub
      : null;
  const nearKm = useNearHub(autoAskHub, !!autoAskHub && !!trade && !askedNearHub.has(trade.id));
  const askAtHubRef = useRef<((hub: SafeZoneHub, km: number | null) => void) | null>(null);
  const autoAskTradeId = autoAskHub ? (trade?.id ?? null) : null;
  useEffect(() => {
    if (nearKm === null || !autoAskHub || !autoAskTradeId || askedNearHub.has(autoAskTradeId)) return;
    askedNearHub.add(autoAskTradeId);
    askAtHubRef.current?.(autoAskHub, nearKm);
  }, [nearKm, autoAskHub, autoAskTradeId]);

  // Opened from the Trades tab's "I'm here": the same question, asked once.
  const askedFromParam = useRef(false);
  useEffect(() => {
    if (params.here !== "1" || askedFromParam.current || !autoAskHub || !autoAskTradeId) return;
    askedFromParam.current = true;
    askedNearHub.add(autoAskTradeId);
    // After the first paint, so askAtHubRef holds this render's function.
    const t = setTimeout(() => askAtHubRef.current?.(autoAskHub, null), 0);
    return () => clearTimeout(t);
  }, [params.here, autoAskHub, autoAskTradeId]);

  const apiError = active.error instanceof ApiError ? active.error : null;
  if (apiError?.code === "UNAUTHENTICATED") return <Splash waitingOn="Signing you back in" />;

  const goBack = () => router.back();

  if (!trade && !offer) {
    // Still loading while that one refetch is in flight, or about to start.
    const loading =
      active.isPending || (!!tradeId && history.isPending) || refreshing || (missing !== null && refetchedFor.current !== missing);
    return (
      <OfferScreenHost imeInset={0}>
        <TradesBackTitle title="" onBack={goBack} />
        {loading ? (
          <TradesSkeleton />
        ) : active.isError ? (
          <TradesErrorPanel onRetry={() => void active.refetch()} />
        ) : (
          <Gutter style={{ paddingTop: 18 }}>
            <Text style={[textStyle(type.detailBody), { color: color.inkSecondary }]}>
              {offerId ? copy.tradeScreen.offerGone : copy.tradeScreen.tradeGone}
            </Text>
          </Gutter>
        )}
      </OfferScreenHost>
    );
  }

  /* ── An offer someone made you: the compare view (Nov 2026). ── */
  if (offer && !trade && offer.direction === "received") {
    const order = (params.order ?? "").split(",").filter(Boolean);
    const index = order.indexOf(offer.id);
    const siblings =
      listingOffers.data ??
      (active.data?.offers ?? []).filter((o) => o.direction === "received" && o.post.id === offer.post.id);
    const others = siblings.filter((o) => o.id !== offer.id).length;
    const nextId = index >= 0 && order.length > 1 ? order[(index + 1) % order.length] : null;
    return (
      <>
        <CompareOffer
          offer={offer}
          flow={offerFlow}
          position={index >= 0 ? { index, total: order.length } : null}
          others={others}
          onBack={goBack}
          onNext={
            nextId
              ? () =>
                  router.replace(
                    `/trade?offer=${encodeURIComponent(nextId)}&listing=${encodeURIComponent(params.listing ?? "")}&order=${encodeURIComponent(params.order ?? "")}`,
                  )
              : null
          }
          onChat={() =>
            // Straight into THEIR chat (13 Nov 2026), the way the profile's
            // Message button does; the old link only opened the Messages tab.
            router.push({
              pathname: "/messages/thread",
              params: {
                partner: offer.counterparty.id,
                partnerName: offer.counterparty.name,
                partnerAvatar: offer.counterparty.avatar ?? "",
              },
            })
          }
          onOpenTrade={(id) => router.replace(present.tradeHref(id) as never)}
        />
        {offerFlow.sheet}
      </>
    );
  }

  const counterparty = (trade ?? offer)!.counterparty;
  const partner = present.firstName(counterparty.name);
  const sides = trade ? present.tradeSides(trade) : present.offerSides(offer!);
  const progress = trade ? present.tradeProgress(trade) : present.OFFER_PROGRESS;

  /*
   * An agreed plan opens on the codes only if it was ALREADY agreed when this
   * screen first saw the trade — the old card's "Show code" arrival. Agreeing
   * here, or the other person agreeing while this is open, shows a "Show code"
   * button instead, so agreeing to Saturday's meeting does not mint Saturday's
   * codes on Wednesday.
   */
  if (trade && arrivedAgreed.current === null) {
    arrivedAgreed.current = trade.status === "ACCEPTED" && meetupState(trade) === "agreed";
  }
  const agreedNow = !!trade && trade.status === "ACCEPTED" && meetupState(trade) === "agreed";
  const handoff =
    !!trade &&
    (trade.status === "CONFIRMING" ||
      // Only on an explicit "I'm here" (7 Nov 2026). Arriving on an agreed trade
      // used to open the codes on its own, so tapping a "meetup agreed" push
      // days early minted the two 15-minute codes. See confirmAtHub().
      // and, since the arrival handshake (7 Nov 2026), only once BOTH traders
      // have said they are at the hub: then either phone opens the codes.
      (trade.status === "ACCEPTED" && (forceHandoff || (!!trade.arrival?.me && !!trade.arrival?.partner))));

  /**
   * "Show code" asks first. Opening the code panel ISSUES both codes and they
   * last 15 minutes, so opening them on the way (or days early) wastes them.
   * Location, when the phone already allows it, adds how far away it thinks
   * you are -- a hint, never a block: indoor GPS at a mall is often hundreds
   * of metres off, and refusing a real meetup would be worse than a nudge.
   */
  const confirmAtHub = async (hub: SafeZoneHub) => {
    // Asked here, with the reason on screen, never on launch. See ensureLocation.
    if (locating) return;
    setLocating(true);
    const here = await ensureLocation("Baylo checks you're at the hub before showing the codes, so they aren't used up on the way.").finally(() =>
      setLocating(false),
    );
    askAtHub(hub, here ? distanceKm(here.latitude, here.longitude, hub) : null);
  };

  /** The one "Are you at <hub>?" question: from Show code, and on its own within 1 km. */
  const askAtHub = (hub: SafeZoneHub, km: number | null) => setHubAsk({ hub, km });
  askAtHubRef.current = askAtHub;

  /**
   * "I'm here": tell the server, then show the codes only if the partner is
   * there too. Otherwise the panel below waits for them, and they get a push.
   * A server without the arrival route (404) falls back to the old behaviour.
   */
  const imHere = () =>
    arrive.mutate(undefined, {
      onSuccess: (a) => {
        if (a.partner) setForceHandoff(true);
      },
      onError: (e) => {
        if (e instanceof ApiError && e.status === 404) {
          setForceHandoff(true);
          return;
        }
        showDialog(
          "Could not tell them you're here",
          e instanceof ApiError && e.status < 500 ? e.message : "Check your connection and try again.",
          [{ text: "Got it" }],
          { pose: "worry" },
        );
      },
    });

  const onTradeError = (e: unknown) => {
    const gated = premiumGateReason(e);
    if (gated) {
      openPremium(router, gated);
      return;
    }
    setRequestFailure(e instanceof ApiError ? e.message : "That did not go through. Nothing has changed.");
  };
  const decide = (status: "ACCEPTED" | "REJECTED") => {
    if (!trade) return;
    setRequestFailure(null);
    decideTrade.mutate({ tradeId: trade.id, status }, { onError: onTradeError });
  };

  const openChat = () =>
    router.push({
      pathname: "/messages/thread",
      params: { partner: counterparty.id, partnerName: counterparty.name, partnerAvatar: counterparty.avatar ?? "" },
    });
  /** Boards 11c and 11d fill the chat area themselves, with no message bar. */
  const atHubPanel = !!trade && agreedNow && !handoff && !!trade.meetup && (!!trade.arrival?.me || !!trade.arrival?.partner);

  /* ── The one panel. ── */
  let panel: React.ReactNode;
  if (offer && !trade) {
    panel =
      offer.direction === "received" ? (
        <OfferPanel
          offer={offer}
          flow={offerFlow}
          onOpenTrade={(id) => router.replace(present.tradeHref(id) as never)}
        />
      ) : (
        <WaitingPanel
          line={copy.tradeScreen.waitingOnOffer(partner)}
          detail={present.sentOfferWords(offer).title}
          links={
            <CardLink
              label={copy.tradeCard.withdrawOffer}
              tone="secondary"
              onPress={() => withdraw.offer(offer)}
              accessibilityLabel={`Withdraw your offer to ${partner}`}
            />
          }
        />
      );
  } else if (trade!.status === "PENDING") {
    panel =
      trade!.direction === "received" ? (
        <RequestPanel
          trade={trade!}
          failure={requestFailure}
          onAccept={() => decide("ACCEPTED")}
          onDecline={() => decide("REJECTED")}
        />
      ) : (
        <WaitingPanel
          line={copy.tradeScreen.waitingOnRequest(partner)}
          detail={present.swapLine(trade!)}
          links={
            <CardLink
              label={copy.tradeCard.withdraw}
              tone="secondary"
              onPress={() => withdraw.request(trade!)}
              accessibilityLabel={`Withdraw your swap request to ${partner}`}
            />
          }
        />
      );
  } else if (handoff) {
    panel = (
      <HandoffPanel
        trade={trade!}
        partner={partner}
        entry={entry}
        keyboardUp={keyboardUp}
        onSomethingWrong={() => setHelpOpen(true)}
      />
    );
  } else if (agreedNow && trade!.meetup && trade!.arrival?.me && !trade!.arrival.partner) {
    // Board 11c: you said you're here; your partner hasn't yet. The codes wait for both.
    panel = (
      <WaitingAtHub
        hub={trade!.meetup.hub.name}
        partner={partner}
        telling={arrive.isPending}
        onMessage={openChat}
        onWrong={() => setHelpOpen(true)}
      />
    );
  } else if (agreedNow && trade!.meetup && trade!.arrival?.partner) {
    // Board 11d: they're at the hub already; one tap and the codes open.
    panel = (
      <PartnerHere
        line={`${partner} is at ${trade!.meetup.hub.name}`}
        busy={arrive.isPending}
        onHere={imHere}
      />
    );
  } else if (agreedNow && trade!.meetup) {
    const left = meetupOptions.data?.counters?.yoursLeft;
    panel = (
      <MeetupCard
        hub={trade!.meetup.hub.name}
        when={[meetupWhen(new Date(trade!.meetup.at)), trade!.meetup.note].filter(Boolean).join(" · ")}
        detail={
          left === 0
              ? "You've used your suggestions. You can still cancel at no cost from ···."
              : left != null
                ? `You can still suggest another place ${left} more ${left === 1 ? "time" : "times"}.`
                : null
        }
        hereLabel={locating ? "Checking…" : "I'm here"}
        onHere={locating ? undefined : () => void confirmAtHub(trade!.meetup!.hub)}
        onSuggest={left === 0 ? undefined : () => router.push(`/trade-meetup?id=${encodeURIComponent(trade!.id)}`)}
      />
    );
  } else if (trade!.status === "ACCEPTED") {
    panel = <HubStepPanel trade={trade!} />;
  } else {
    panel = <DonePanel trade={trade!} />;
  }

  /* ── The ⋯ menu: what is still the viewer's to do, and nothing else. ── */
  const live = !!trade && (trade.status === "ACCEPTED" || trade.status === "CONFIRMING");
  const rowIcon = (glyph: typeof SwapIcon, tint: string = color.inkSecondary) => {
    const Glyph = glyph;
    return <Glyph size={icon.menuRow.size} stroke={icon.menuRow.stroke} color={tint} />;
  };
  const close = (fn: () => void) => () => {
    setMenuOpen(false);
    fn();
  };
  const menuRows: React.ReactNode[] = [];
  if (trade?.status === "ACCEPTED" && !handoff) {
    menuRows.push(
      <SheetRow
        key="codes"
        glyph={rowIcon(SwapIcon)}
        label={copy.tradeScreen.getCodesNow}
        onPress={close(() => setForceHandoff(true))}
      />,
    );
  }
  if (trade?.status === "ACCEPTED" && trade.meetup) {
    menuRows.push(
      <SheetRow
        key="change"
        glyph={rowIcon(PencilIcon)}
        label={copy.tradeScreen.changePlace}
        onPress={close(() => router.push(`/trade-meetup?id=${encodeURIComponent(trade.id)}`))}
      />,
    );
  }
  if (live) {
    menuRows.push(
      <SheetRow
        key="wrong"
        glyph={rowIcon(WarningIcon)}
        label={copy.code.somethingWrong}
        onPress={close(() => setHelpOpen(true))}
      />,
    );
  }
  menuRows.push(
    <SheetRow
      key="message"
      glyph={rowIcon(MessageIcon)}
      label={copy.tradeScreen.message(partner)}
      onPress={close(() => router.push(`/(app)/messages?partner=${encodeURIComponent(counterparty.id)}`))}
    />,
    <SheetRow
      key="profile"
      glyph={rowIcon(PersonIcon)}
      label={copy.tradeScreen.viewProfile(partner)}
      onPress={close(() => router.push(`/view-profile?id=${encodeURIComponent(counterparty.id)}`))}
    />,
  );
  if (offer && !trade && offer.direction === "sent") {
    menuRows.push(
      <SheetRow
        key="withdraw"
        glyph={rowIcon(CloseIcon, color.urgent)}
        label={copy.tradeCard.withdrawOffer}
        destructive
        onPress={close(() => withdraw.offer(offer))}
      />,
    );
  }
  if (trade?.status === "PENDING" && trade.direction === "sent") {
    menuRows.push(
      <SheetRow
        key="withdraw"
        glyph={rowIcon(CloseIcon, color.urgent)}
        label={copy.tradeCard.withdraw}
        destructive
        onPress={close(() => withdraw.request(trade))}
      />,
    );
  }

  const busy = offerFlow.busy || decideTrade.isPending || withdraw.busy;
  const dealSub = (() => {
    const b = (x: number | null | undefined) => (x == null ? "?" : String(x));
    const fee = trade?.bridgeFeeLeaves ? `${trade.bridgeFeeLeaves}-point fee` : "no fee";
    const st = !trade
      ? offer?.direction === "sent"
        ? "offer sent"
        : "offer"
      : trade.status === "PENDING"
        ? "requested"
        : trade.status === "COMPLETED"
          ? "swapped"
          : trade.status === "ACCEPTED" || trade.status === "CONFIRMING"
            ? "accepted"
            : "called off";
    const give = trade ? (trade.direction === "sent" ? trade.offeredItem : trade.requestedItem) : null;
    const get = trade ? (trade.direction === "sent" ? trade.requestedItem : trade.offeredItem) : null;
    const gb = give?.valueLeaves != null ? bracketOf(give.valueLeaves) : null;
    const tb = get?.valueLeaves != null ? bracketOf(get.valueLeaves) : null;
    return [gb != null || tb != null ? `Bracket ${b(gb)} for ${b(tb)}` : null, trade ? fee : null, st].filter(Boolean).join(" · ");
  })();

  return (
    <View ref={kb.rootRef} onLayout={kb.onRootLayout} style={{ flex: 1 }}>
    <OfferScreenHost imeInset={keyboardUp ? kb.overlap : 0} dimmed={busy}>
      {/* Board 11's header: who you're trading with, and ··· for the rest. */}
      <View style={s.top}>
        <Tappable onPress={goBack} accessibilityRole="button" accessibilityLabel="Back to Trades" style={s.back}>
          <RdBack size={22} color={rd.ink} />
        </Tappable>
        <Tappable
          onPress={() => router.push(`/view-profile?id=${encodeURIComponent(counterparty.id)}`)}
          accessibilityRole="button"
          accessibilityLabel={copy.tradeScreen.viewProfile(partner)}
          style={s.who}
        >
          {counterparty.avatar ? (
            <Image source={{ uri: sizedImage(counterparty.avatar, "thumb") }} contentFit="cover" style={s.avatar} />
          ) : (
            <View style={[s.avatar, { backgroundColor: rd.yellow }]}>
              <Text style={s.avatarText}>{counterparty.name.trim().charAt(0).toUpperCase()}</Text>
            </View>
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.whoName} numberOfLines={1}>
              {counterparty.name}
            </Text>
            <Text style={s.whoSub} numberOfLines={1}>
              View profile
            </Text>
          </View>
        </Tappable>
        {keyboardUp ? (
          <NavDone onPress={() => entry.inputRef.current?.blur()} />
        ) : (
          <Tappable
            onPress={() => setMenuOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={copy.tradeScreen.moreLabel}
            style={s.kebab}
            pressedStyle={{ opacity: 0.6 }}
          >
            <Text style={s.dots}>···</Text>
          </Tappable>
        )}
      </View>

      {/* The deal, pinned, with its four steps. */}
      {keyboardUp ? null : <DealStrip give={sides.give} get={sides.get} sub={dealSub} progress={progress} />}

      <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 32 }}>
        {/* The swap and the track. Under the keyboard both drop out as null in
            slots that stay, so the code field never changes index. */}

        <Gutter style={{ paddingTop: keyboardUp ? space.home.tileBody : space.home.sectionTop - 4 }}>
          {panel}
        </Gutter>

        {/* The agreed plan, right under the code panel, so nobody reads a code
            out at the wrong car park. */}
        {handoff && trade?.meetup?.agreedAt && !keyboardUp ? (
          <Gutter style={{ paddingTop: space.home.tileBody }}>
            <Text style={[textStyle(type.metadata), { color: color.inkSecondary }]}>
              {copy.meetup.where(trade.meetup.hub.name, meetupWhen(new Date(trade.meetup.at)))}
            </Text>
          </Gutter>
        ) : null}
        {keyboardUp || !trade ? null : (
          <Gutter style={{ paddingTop: space.home.sectionTop }}>
            <FeeNote trade={trade} />
          </Gutter>
        )}

        <FailurePopup message={withdraw.failure} />

        {/* A finished trade's way back to the person, as on the old summary. */}
        {trade && !live && trade.status !== "PENDING" && !keyboardUp ? (
          <Tappable
            onPress={() => router.push(`/view-profile?id=${encodeURIComponent(counterparty.id)}`)}
            accessibilityRole="button"
            accessibilityLabel={copy.tradeScreen.viewProfile(partner)}
            style={s.profileRow}
            pressedStyle={{ backgroundColor: color.inset }}
          >
            <Text style={[textStyle(type.username), { color: color.ink, flex: 1 }]}>
              {copy.tradeScreen.viewProfile(partner)}
            </Text>
            <ChevronRightIcon size={icon.chevron.size} stroke={icon.chevron.stroke} color={color.inkMuted} />
          </Tappable>
        ) : null}

      </ScrollView>

      {/* The chat is its own screen; this bar opens it. */}
      {keyboardUp || atHubPanel || handoff ? null : (
        <View style={s.composer}>
          <Tappable
            onPress={openChat}
            accessibilityRole="button"
            accessibilityLabel={`Message ${counterparty.name}`}
            style={s.composerField}
            pressedStyle={{ opacity: 0.8 }}
          >
            <Text style={s.composerText}>{`Message ${partner}`}</Text>
            <MessageIcon size={20} stroke={1.9} color={rd.green} />
          </Tappable>
        </View>
      )}

      {menuOpen ? (
        <SheetShell title={copy.tradeScreen.title(partner)} onClose={() => setMenuOpen(false)}>
          <SheetRows>{menuRows}</SheetRows>
        </SheetShell>
      ) : null}

      {/* Only while the trade is live: a trade cancelled from the sheet drops
          out of ACCEPTED/CONFIRMING, and the sheet with it. */}
      {helpOpen && trade && live ? (
        <MeetupHelpSheet trade={trade} partner={partner} onClose={() => setHelpOpen(false)} />
      ) : null}

      {offerFlow.sheet}

      <AtHubDialog
        ask={hubAsk}
        onNotYet={() => setHubAsk(null)}
        onHere={() => {
          setHubAsk(null);
          imHere();
        }}
      />
    </OfferScreenHost>
    </View>
  );
}

const STEP_LABELS = ["Accepted", "Meetup set", "At the hub", "Swapped"] as const;

/** Board 11's pinned deal: both photos, the swap in words, and four steps. */
function DealStrip({
  give,
  get,
  sub,
  progress,
}: {
  give: present.CardSide;
  get: present.CardSide;
  sub: string;
  progress: present.CardProgress | null;
}) {
  const short = (x: string) => x.split(/[,(]/)[0]!.trim();
  return (
    <View style={s.deal}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={s.dealThumb}>
          {give.image ? <Image source={{ uri: sizedImage(give.image, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
        </View>
        <SwapIcon size={16} stroke={2} color={rd.muted} />
        <View style={s.dealThumb}>
          {get.image ? <Image source={{ uri: sizedImage(get.image, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.dealTitle} numberOfLines={1}>{`${short(give.title)} for ${short(get.title)}`}</Text>
          <Text style={s.dealSub} numberOfLines={1}>
            {sub}
          </Text>
        </View>
      </View>
      {progress ? (
        <View style={{ flexDirection: "row", gap: 6 }} accessible accessibilityLabel={`Step ${progress.current + 1} of 4: ${STEP_LABELS[progress.current]}`}>
          {STEP_LABELS.map((label, i) => {
            const done = progress.done[i];
            const now = i === progress.current && !done;
            return (
              <View key={label} style={{ flex: 1, gap: 4 }}>
                <View style={[s.stepBar, { backgroundColor: done ? rd.green : now ? "#9fc796" : "#dfe4da" }]} />
                <Text style={[s.stepText, { color: done ? rd.ink : now ? rd.green : rd.muted }]} numberOfLines={1}>
                  {label}
                </Text>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/** The agreed meetup, as the card board 11 puts inside the chat. */
function MeetupCard({
  hub,
  when,
  detail,
  hereLabel,
  onHere,
  onSuggest,
}: {
  hub: string;
  when: string;
  detail: string | null;
  hereLabel: string;
  onHere?: () => void;
  onSuggest?: () => void;
}) {
  return (
    <View style={s.meet}>
      <View style={s.meetHead}>
        <CheckIcon size={16} stroke={2.4} color={rd.green} />
        <Text style={s.meetHeadText}>Meetup agreed by both of you</Text>
      </View>
      <View style={{ paddingHorizontal: 12, paddingVertical: 10, gap: 4 }}>
        <Text style={s.meetHub}>{hub}</Text>
        <Text style={s.meetWhen}>{when}</Text>
        {detail ? <Text style={s.meetNote}>{detail}</Text> : null}
      </View>
      <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 12, paddingBottom: 12 }}>
        <Tappable onPress={onHere} disabled={!onHere} accessibilityRole="button" style={[s.meetBtn, { backgroundColor: rd.yellow }]} pressedStyle={{ opacity: 0.85 }}>
          <Text style={s.meetBtnText}>{hereLabel}</Text>
        </Tappable>
        {onSuggest ? (
          <Tappable onPress={onSuggest} accessibilityRole="button" style={[s.meetBtn, { backgroundColor: rd.control }]} pressedStyle={{ opacity: 0.85 }}>
            <Text style={s.meetBtnText}>Suggest another</Text>
          </Tappable>
        ) : null}
      </View>
    </View>
  );
}

/** Board 11b: Chiggy asks before the 15-minute codes can start. */
function AtHubDialog({
  ask,
  onNotYet,
  onHere,
}: {
  ask: { hub: SafeZoneHub; km: number | null } | null;
  onNotYet: () => void;
  onHere: () => void;
}) {
  const far = ask && ask.km !== null && ask.km > 0.3 ? ` Your phone puts you about ${formatDistanceKm(ask.km)} away.` : "";
  return (
    <Modal visible={!!ask} transparent animationType="fade" statusBarTranslucent onRequestClose={onNotYet}>
      <View style={s.scrim}>
        <View style={s.dialog} accessibilityViewIsModal accessibilityLabel="Are you at the hub">
          <Image source={MASCOT.box} contentFit="contain" style={{ width: 92, height: 92, marginTop: -2 }} accessible={false} />
          <Text style={s.dialogTitle}>{ask ? `Are you at ${ask.hub.name} now?` : ""}</Text>
          <Text style={s.dialogBody}>{`Your codes last 15 minutes, so open them when you're both there.${far}`}</Text>
          <View style={{ flexDirection: "row", gap: 8, alignSelf: "stretch", marginTop: 8 }}>
            <Tappable onPress={onNotYet} accessibilityRole="button" style={[s.dialogBtn, { backgroundColor: rd.control }]} pressedStyle={{ opacity: 0.85 }}>
              <Text style={[s.dialogBtnText, { color: rd.ink }]}>Not yet</Text>
            </Tappable>
            <Tappable onPress={onHere} accessibilityRole="button" style={[s.dialogBtn, { backgroundColor: rd.green }]} pressedStyle={{ opacity: 0.85 }}>
              <Text style={[s.dialogBtnText, { color: rd.white }]}>I'm here</Text>
            </Tappable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** Board 11c: you're at the hub, they aren't yet. */
function WaitingAtHub({
  hub,
  partner,
  telling,
  onMessage,
  onWrong,
}: {
  hub: string;
  partner: string;
  telling: boolean;
  onMessage: () => void;
  onWrong: () => void;
}) {
  return (
    <View style={{ gap: 8 }}>
      <View style={s.waitCard}>
        <Image source={MASCOT.search} contentFit="contain" style={{ width: 96, height: 96 }} accessible={false} />
        <Text style={s.waitTitle}>{`You're at ${hub}`}</Text>
        <Text style={s.waitBody}>
          {telling
            ? `Telling ${partner} you're here…`
            : `Waiting for ${partner}. We've told them you're here. Your codes start when you're both at the hub.`}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: rd.gold }} />
          <Text style={s.waitStatus}>{`${partner} hasn't arrived yet`}</Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Tappable onPress={onMessage} accessibilityRole="button" style={s.greyBtn} pressedStyle={{ opacity: 0.85 }}>
          <Text style={s.greyBtnText}>{`Message ${partner}`}</Text>
        </Tappable>
        <Tappable onPress={onWrong} accessibilityRole="button" style={s.greyBtn} pressedStyle={{ opacity: 0.85 }}>
          <Text style={s.greyBtnText}>Something's wrong</Text>
        </Tappable>
      </View>
    </View>
  );
}

/** Board 11d: the other person is at the hub; "I'm here too" opens the codes. */
function PartnerHere({ line, busy, onHere }: { line: string; busy: boolean; onHere: () => void }) {
  return (
    <View style={{ gap: 16 }}>
      <View style={s.herePill}>
        <PinIcon size={14} stroke={2} color={rd.green} />
        <Text style={s.herePillText} numberOfLines={2}>
          {line}
        </Text>
      </View>
      <View style={{ gap: 8 }}>
        <Tappable onPress={busy ? undefined : onHere} disabled={busy} accessibilityRole="button" style={s.hereBtn} pressedStyle={{ opacity: 0.85 }}>
          <Text style={s.hereBtnText}>{busy ? "Opening…" : "I'm here too"}</Text>
        </Tappable>
        <Text style={s.hereFoot}>When you both tap it, the swap codes open.</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: rd.sheetScrim, alignItems: "center", justifyContent: "center", padding: 24 },
  dialog: {
    backgroundColor: rd.white,
    borderRadius: 18,
    paddingTop: 18,
    paddingHorizontal: 18,
    paddingBottom: 14,
    alignSelf: "stretch",
    alignItems: "center",
    gap: 8,
    elevation: 10,
  },
  dialogTitle: { fontFamily: rf.bold, fontSize: 19, lineHeight: 24, color: rd.ink, textAlign: "center" },
  dialogBody: { fontFamily: rf.regular, fontSize: 14, lineHeight: 20, color: rd.ink2, textAlign: "center" },
  dialogBtn: { flex: 1, borderRadius: 10, padding: 12, alignItems: "center", justifyContent: "center" },
  dialogBtnText: { fontFamily: rf.bold, fontSize: 15 },
  waitCard: { borderWidth: 1, borderColor: rd.line, borderRadius: 16, padding: 16, alignItems: "center", gap: 6 },
  waitTitle: { fontFamily: rf.bold, fontSize: 17, color: rd.ink, textAlign: "center" },
  waitBody: { fontFamily: rf.regular, fontSize: 14, lineHeight: 20, color: rd.ink2, textAlign: "center" },
  waitStatus: { fontFamily: rf.regular, fontSize: 13, color: rd.muted },
  greyBtn: { flex: 1, backgroundColor: rd.control, borderRadius: 10, padding: 12, alignItems: "center", justifyContent: "center" },
  greyBtnText: { fontFamily: rf.bold, fontSize: 14.5, color: rd.ink, textAlign: "center" },
  herePill: {
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: rd.field,
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  herePillText: { fontFamily: rf.semi, fontSize: 13, color: rd.ink, flexShrink: 1 },
  hereBtn: { backgroundColor: rd.green, borderRadius: 12, padding: 14, alignItems: "center" },
  hereBtnText: { fontFamily: rf.bold, fontSize: 16, color: rd.white },
  hereFoot: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted, textAlign: "center" },
  top: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 8,
    paddingLeft: 4,
    paddingRight: 10,
    borderBottomWidth: 1,
    borderBottomColor: rd.line,
    backgroundColor: rd.white,
  },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  who: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: { width: 40, height: 40, borderRadius: 20, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: rf.bold, fontSize: 16, color: rd.ink },
  whoName: { fontFamily: rf.bold, fontSize: 16, color: rd.ink },
  whoSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  kebab: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  dots: { fontFamily: rf.bold, fontSize: 18, color: rd.ink, letterSpacing: 1 },
  deal: { paddingVertical: 10, paddingHorizontal: 12, backgroundColor: "#f7f9f5", borderBottomWidth: 1, borderBottomColor: rd.line, gap: 10 },
  dealThumb: { width: 46, height: 46, borderRadius: 8, overflow: "hidden", backgroundColor: rd.field },
  dealTitle: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  dealSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  stepBar: { height: 4, borderRadius: 2 },
  stepText: { fontFamily: rf.semi, fontSize: 11.5, textAlign: "center" },
  meet: { borderWidth: 1, borderColor: rd.line, backgroundColor: rd.white, borderRadius: 16, overflow: "hidden" },
  meetHead: { backgroundColor: rd.field, paddingVertical: 10, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
  meetHeadText: { fontFamily: rf.bold, fontSize: 13.5, color: rd.ink },
  meetHub: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  meetWhen: { fontFamily: rf.regular, fontSize: 13.5, color: rd.ink2 },
  meetNote: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  meetBtn: { flex: 1, borderRadius: 10, paddingVertical: 10, alignItems: "center", justifyContent: "center" },
  meetBtnText: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  composer: { paddingTop: 8, paddingHorizontal: 12, paddingBottom: 14, borderTopWidth: 1, borderTopColor: rd.line, backgroundColor: rd.white },
  composerField: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#eef1ec",
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  composerText: { fontFamily: rf.regular, fontSize: 15, color: rd.muted },
  profileRow: {
    marginTop: space.home.sectionTop,
    minHeight: size.control.social,
    paddingHorizontal: space.screenX,
    flexDirection: "row",
    alignItems: "center",
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: color.divider,
  },
});
