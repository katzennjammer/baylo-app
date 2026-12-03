import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RdBack } from "../src/components/market/glyphs";
import { SwapIcon } from "../src/components/icons";
import { sizedImage } from "../src/media/image-url";
import { rd, rf } from "../src/theme/redesign";

import { ApiError } from "../src/api/client";
import {
  currentConsent,
  termsFor,
  useOfferContext,
  useSendOffer,
  useWithdrawOffer,
  MAX_OFFER_MESSAGE,
  type OfferDraft,
  type OfferableItem,
} from "../src/api/offer";
import { useKeyboardState } from "../src/components/auth-sheet";
import { useMeasuredKeyboardOverlap } from "../src/lib/keyboard-overlap";
import { Splash } from "../src/components/Splash";
import { BridgeConsentSheet } from "../src/components/offer/BridgeConsentSheet";
import {
  Hairline,
  NavDone,
  OfferNav,
  OfferScreenHost,
  Section,
  SectionLabel,
  SendingButton,
  useOfferBoard,
} from "../src/components/offer/chrome";
import * as copy from "../src/components/offer/copy";
import { OFFER_REPLY_DAYS } from "../src/components/offer/copy";
import { OfferSheet, PickerBody } from "../src/components/offer/OfferSheet";
import { PickerRow } from "../src/components/offer/PickerRow";
import { ItemRow } from "../src/components/offer/rows";
import {
  LoadFailedPanel,
  NoItemsState,
  NoneInRangeNote,
  PendingOfferState,
  PremiumLockedPanel,
  SendFailedPanel,
  SettlementSkeleton,
} from "../src/components/offer/states";
import { BRACKET_COUNT, bracketLabel, bracketOf } from "../src/lib/brackets";
import { Tappable } from "../src/components/Tappable";
import { displayedBridgeFee, openPremium, premiumGateReason } from "../src/lib/premium";
import { grouped, shelfMisses } from "../src/lib/gap";
import { offerAllowed, type OfferTerms } from "../src/lib/trade-rules";
import {
  offerColor,
  offerKeyboard,
  offerSpace,
  offerType,
  textStyle,
} from "../src/theme/offer-tokens";
import { NOTE, PAPER, PaperDots, Stamp, Ticket } from "../src/components/paper-kit";

/**
 * The offer flow, bracket-based. One scrolling screen.
 *
 * ══ WHAT AN OFFER IS ════════════════════════════════════════════════════════
 *
 * One item for one item. The two items' brackets decide everything the screen
 * has to say: the same bracket is a straight swap; one below means this
 * proposer pays a bridging fee on send; one above means the RECEIVER pays one
 * on accept; two or more apart cannot be sent. `termsFor()` answers all of
 * that in one call and every section below reads its answer — there is no
 * gap to classify, no shortfall to settle, no promise to set up.
 *
 * ══ WHAT THIS SCREEN IS RESPONSIBLE FOR ══════════════════════════════════════
 *
 * Choosing which item is offered, holding the draft, and putting the consent
 * sheet between a paying proposer and their tap. Every piece of geometry,
 * every string and all the arithmetic live elsewhere — `offer-tokens.ts`,
 * `copy.ts`, `lib/trade-rules.ts` — so this file reads as a state machine
 * rather than as a layout.
 *
 * ══ NO EXACT VALUE FOR EITHER ITEM ═════════════════════════════════════════
 *
 * The listing header, the offering row, the picker, the bracket section and
 * the pinned line all name both items by BRACKET. Exact values live on the
 * owner's own listing page and in the post wizard, and nowhere in this flow.
 *
 * ══ A ROOT ROUTE, NOT A TAB SCREEN ═══════════════════════════════════════════
 *
 * Pushed over the tabs, so the bottom bar IS the bottom of the screen and
 * closing it returns to whichever tab was underneath.
 */
export default function OfferScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { itemId } = useLocalSearchParams<{ itemId?: string; title?: string }>();

  const { context: liveContext, isPending, isError, error, refetch } = useOfferContext(itemId);
  const send = useSendOffer();
  const withdraw = useWithdrawOffer();

  /* ── one send, and a screen that holds still while it leaves ──────────
   *
   * `inFlight` drops a second press that lands before the re-render that
   * swaps the button for `SendingButton` — `mutate` does not dedupe, so two
   * presses in one frame were two POSTs.
   *
   * `frozen` is the context as it stood when Send was pressed. The success
   * path invalidates the item and live-offer queries this screen reads, and
   * their answers land while the native-stack pop is still animating: the new
   * pending offer flipped the tree to `PendingOfferState` (or, with the item
   * now pending-offered, to the none-in-range panel) inside a screen Fabric
   * was tearing down — `addViewAt: The specified child already has a parent`.
   * Rendering from the snapshot keeps the tree identical until unmount; an
   * error lets go of it. `sent` keeps the "Sending" chrome up for the same
   * stretch, after `isPending` has gone false. */
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [frozen, setFrozen] = useState<typeof liveContext>(null);
  const [sent, setSent] = useState(false);
  const context = frozen ?? liveContext;

  /* ── the IME. See the note on `OfferScreenHost`. ────────────────────── */
  const { keyboardUp } = useKeyboardState();
  // The keyboard's real overlap, MEASURED (18 Nov 2026): the raw keyboard
  // height on top of a window Android had already shrunk squeezed the
  // message box. Same fix as the swap-code screen; see keyboard-overlap.ts.
  const kb = useMeasuredKeyboardOverlap();
  const [messageFocused, setMessageFocused] = useState(false);

  const board = useOfferBoard();

  /* ── the draft ──────────────────────────────────────────────────────── */
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [hubId, setHubId] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  const owner = context ? copy.firstName(context.item.owner.name) : "";

  /* ── which item is being offered ────────────────────────────────────── */
  const chosen: OfferableItem | null = useMemo(() => {
    if (!context) return null;
    if (chosenId) {
      const selected = context.myItems.find((i) => i.id === chosenId) ?? null;
      return selected && !context.pendingOfferedItemIds.has(selected.id) ? selected : null;
    }
    // Default: the closest LEGAL item — same bracket first, then one apart.
    // A person is overwhelmingly likely to make that choice, and it saves a
    // sheet on the way in. If nothing on the shelf is legal, nothing is
    // preselected and the screen says so instead of composing a refusal.
    const legal = context.myItems.filter((i) => {
      if (context.pendingOfferedItemIds.has(i.id)) return false;
      const t = termsFor(context, i);
      return t !== null && t.allowed;
    });
    if (legal.length === 0) return null;
    const target = context.targetBracket ?? 0;
    return legal.reduce((a, b) =>
      Math.abs((a.bracket ?? 0) - target) <= Math.abs((b.bracket ?? 0) - target) ? a : b,
    );
  }, [context, chosenId]);

  const terms: OfferTerms | null = context && chosen ? termsFor(context, chosen) : null;
  // The proposer pays an up-bridge from their own balance, so their own
  // subscription prices it — 8/bracket for Premium, as the server holds.
  // Display only; see displayedBridgeFee().
  const proposerFee =
    terms?.payer === "proposer" ? displayedBridgeFee(terms, context?.senderPremium ?? false) : 0;
  // A receiver-pays bridge is priced by the listing owner's subscription,
  // which the phone is never told — so this is only ever tested for > 0 and
  // never shown as a figure. See copy.footnote.theyPay.
  const receiverFee = terms?.payer === "receiver" ? terms.fee : 0;

  const hub = context?.hubs.find((h) => h.id === hubId) ?? null;

  /* ── sending ────────────────────────────────────────────────────────── */
  const draft: OfferDraft | null =
    context && chosen && terms?.allowed
      ? {
          postId: context.item.id,
          offeredItem: chosen,
          // Consent rides only on a proposer-pays bridge, and only after the
          // sheet has been through. `onSend` is reached from the sheet's
          // Propose in that case and from the bottom bar otherwise.
          consent: proposerFee > 0 ? currentConsent() : null,
          hubName: hub?.name ?? null,
          message,
        }
      : null;

  const onSend = useCallback(() => {
    if (!draft || inFlight.current) return;
    inFlight.current = true;
    setFrozen(context);
    setFailed(null);
    send.mutate(draft, {
      onSuccess: () => {
        // The latch stays set: this screen is leaving and must not send again.
        setSent(true);
        // The sheet is a `Modal` — its own Android window. Closing it and
        // popping the screen in one commit is the other half of the crash, so
        // the sheet goes first and the pop waits a frame.
        setConsentOpen(false);
        requestAnimationFrame(() => {
          // Hardware back still works while sending; don't pop a second screen.
          if (mounted.current) router.back();
        });
      },
      onError: (e) => {
        inFlight.current = false;
        setFrozen(null);
        setConsentOpen(false);
        // The bracket gate refused (the lock was stale — a subscription lapsed,
        // or the value moved). Nothing was sent and nothing was held, so the
        // answer is the Premium screen, not a retry panel.
        const gated = premiumGateReason(e);
        if (gated) {
          openPremium(router, gated, context?.targetBracket ?? undefined);
          return;
        }
        // The server's own sentence when it refused, because it carries the
        // numbers this client cannot predict — see `SendFailedPanel`.
        if (e instanceof ApiError) {
          setFailed(e.status >= 400 && e.status < 500 ? e.message : null);
          return;
        }
        setFailed(e instanceof Error && e.message ? e.message : null);
      },
    });
  }, [draft, send, router, context]);

  /** The bottom-bar press. A paying proposer goes through the sheet first. */
  const onPrimary = useCallback(() => {
    if (proposerFee > 0) {
      setConsentOpen(true);
      return;
    }
    onSend();
  }, [proposerFee, onSend]);

  /* ── 401 → the session guard is about to take over ──────────────────── */
  const apiError = error instanceof ApiError ? error : null;
  if (isError && apiError?.code === "UNAUTHENTICATED") {
    return <Splash waitingOn="Signing you back in" />;
  }

  /* ── loading ────────────────────────────────────────────────────────── */
  if (isPending || !context) {
    return (
      <OfferScreenHost imeInset={0}>
        <OfferNav title={copy.chrome.navTitle} onBack={() => router.back()} />
        {isError ? (
          <LoadFailedPanel
            heading="Can't open this offer"
            body={
              apiError?.message ??
              "The connection dropped. Nothing has changed on your side — the listing is still there."
            }
            onRetry={refetch}
          />
        ) : (
          <View>
            <Hairline />
            <Section pad={offerSpace.section.gap}>
              <SectionLabel>{copy.label.brackets}</SectionLabel>
              <View style={{ marginTop: offerSpace.gapBlock.labelToFigure }}>
                <SettlementSkeleton rows={2} />
              </View>
            </Section>
          </View>
        )}
      </OfferScreenHost>
    );
  }

  /* ═══ the blocking states, in the order they take precedence ══════════ */

  /**
   * A PENDING offer already stands. "Status, not error." First, because
   * everything below it would be composing a second offer on the same
   * listing, which the server refuses with OFFER_ALREADY_PENDING.
   */
  const pendingId = context.existingOffer?.id ?? context.viewer.existingOfferId;
  if (pendingId) {
    const existing = context.existingOffer;
    const existingTerms =
      existing && existing.bridgeFeeLeaves && existing.bridgeFeePayer
        ? existing.bridgeFeePayer === "proposer"
          ? copy.pending.termsHeld(existing.bridgeFeeLeaves)
          : copy.pending.termsTheyPay(owner, existing.bridgeFeeLeaves)
        : copy.pending.termsFree;
    return (
      <OfferScreenHost imeInset={0}>
        <OfferNav title="Your offer" subtitle={`To ${context.item.owner.name}${existing ? ` · sent ${copy.sentAgo(existing.createdAt)}` : ""}`} onBack={() => router.back()} />
        <ScrollView>
          {failed ? (
            <Section pad={offerSpace.section.offering}>
              <Text style={[textStyle(offerType.errorText), { color: offerColor.warm }]}>
                {failed}
              </Text>
            </Section>
          ) : null}

          {existing ? (
            <PendingOfferState
              owner={owner}
              sentIso={existing.createdAt}
              offeredItems={existing.offeredItems}
              termsLine={
                existing.offeredBracket !== null && existing.targetBracket !== null
                  ? `${copy.bracket.suffix(existing.offeredBracket, existing.targetBracket)} · ${existingTerms}`
                  : existingTerms
              }
              message={existing.message}
              hubName={context.hubs[0]?.name ?? null}
              target={{ title: context.item.title, image: context.item.images[0] ?? null }}
              withdrawing={withdraw.isPending}
              onMessage={() =>
                router.push({
                  pathname: "/messages/thread",
                  params: {
                    partner: context.item.owner.id,
                    partnerName: context.item.owner.name,
                    partnerAvatar: context.item.owner.avatar ?? "",
                  },
                })
              }
              // Withdrawing frees the listing, and this same screen then
              // shows the composer: that is "change offer".
              onChange={() =>
                withdraw.mutate(
                  { offerId: pendingId, postId: context.item.id },
                  { onError: (e) => setFailed(e instanceof ApiError ? e.message : null) },
                )
              }
              onWithdraw={() =>
                withdraw.mutate(
                  { offerId: pendingId, postId: context.item.id },
                  {
                    onSuccess: () => router.back(),
                    onError: (e) => setFailed(e instanceof ApiError ? e.message : null),
                  },
                )
              }
            />
          ) : (
            <Section pad={offerSpace.section.gap}>
              <Text style={[textStyle(offerType.screenHeading), { color: offerColor.ink }]}>
                {copy.pending.heading}
              </Text>
            </Section>
          )}
        </ScrollView>
      </OfferScreenHost>
    );
  }

  /** No items to offer. Keyed on the SHELF, not on `chosen`. */
  if (context.myItems.length === 0) {
    return (
      <OfferScreenHost imeInset={0}>
        <OfferNav title={copy.chrome.navTitle} onBack={() => router.back()} />
        <ScrollView>
          <ListingHeader context={context} />
          <Hairline />
          <NoItemsState
            owner={owner}
            theirItem={context.item.title}
            onPost={() => router.push("/post-item")}
          />
        </ScrollView>
      </OfferScreenHost>
    );
  }

  /**
   * The premium lock: bracket 7 and above, no live subscription. ABOVE the
   * tier cap, matching `enforceInitiateTrade()`'s order on the server.
   */
  if (context.premiumLocked && context.targetBracket !== null) {
    return (
      <OfferScreenHost imeInset={0}>
        <OfferNav title={copy.chrome.navTitle} onBack={() => router.back()} />
        <ScrollView>
          <ListingHeader context={context} />
          <Hairline />
          <PremiumLockedPanel
            kind={context.lockKind ?? "premium"}
            bracket={context.targetBracket}
            owner={owner}
            onSeePremium={() =>
              openPremium(router, context.lockKind ?? "premium", context.targetBracket ?? undefined)
            }
            onBack={() => router.back()}
          />
        </ScrollView>
      </OfferScreenHost>
    );
  }

  /** The tier's item cap, in brackets. `enforceItemValueCeiling()` on the server. */
  if (context.tierItemCapExceeded && context.maxItemBracket !== null && context.targetBracket !== null) {
    return (
      <OfferScreenHost imeInset={0}>
        <OfferNav title={copy.chrome.navTitle} onBack={() => router.back()} />
        <ScrollView>
          <ListingHeader context={context} />
          <Hairline />
          <LoadFailedPanel
            heading={copy.tierCap.heading(context.reputation.tier, context.maxItemBracket)}
            body={copy.tierCap.body(context.targetBracket)}
            onRetry={() => router.back()}
          />
        </ScrollView>
      </OfferScreenHost>
    );
  }

  /**
   * A shelf with items, none of them within a bracket of this listing. The
   * picker would open with every row greyed; this says why first, and the
   * picker stays reachable so the person can see their shelf against it.
   */
  if (!chosen || !terms || !terms.allowed) {
    const miss = context.targetBracket === null ? null : shelfMisses(context.myItems.map((i) => i.valueLeaves), context.targetBracket);
    return (
      <OfferScreenHost imeInset={0}>
        <OfferNav title={copy.chrome.navTitle} onBack={() => router.back()} />
        <ScrollView>
          <ListingHeader context={context} />
          <Hairline />
          {context.targetBracket === null ? (
            <LoadFailedPanel
              heading="This listing has no value yet"
              body="An offer is judged on brackets, and a listing with no value has none. Ask the owner to set one."
              onRetry={() => router.back()}
            />
          ) : (
            <NoneInRangeNote
              heading={copy.noneInRange.heading(context.targetBracket)}
              body={`${copy.noneInRange.body} ${miss === "above" ? copy.noneInRange.above : miss === "below" ? copy.noneInRange.below : ""}`.trim()}
              listingBracket={context.targetBracket}
              shelfBrackets={context.myItems.map((i) => i.valueLeaves).filter((v): v is number => v !== null).map(bracketOf)}
              bracketCount={BRACKET_COUNT}
              onTryAgain={() => router.back()}
              onChange={() => setPicker(true)}
            />
          )}
        </ScrollView>
        {picker ? <Picker context={context} chosen={chosen} owner={owner} onPick={(id) => { setChosenId(id); }} onClose={() => setPicker(false)} /> : null}
      </OfferScreenHost>
    );
  }

  const yourBracket = chosen.bracket as number;
  const theirBracket = context.targetBracket as number;

  /* ═══ the message field, keyboard up ═════════════════════════════════ */

  if (keyboardUp && messageFocused) {
    return (
      <View ref={kb.rootRef} onLayout={kb.onRootLayout} style={{ flex: 1 }}>
      <OfferScreenHost imeInset={kb.overlap}>
        <OfferNav
          title={copy.chrome.navTitle}
          onBack={null}
          trailing={<NavDone onPress={() => setMessageFocused(false)} />}
        />

        {/* The pinned mono line holds the offer's terms while everything else
            is off screen: `Vans · Bracket 2 → Air Max · Bracket 3 · 20-Leaf fee`. */}
        <View
          style={{
            minHeight: offerKeyboard.pinnedLine.height,
            paddingTop: offerKeyboard.pinnedLine.top,
            paddingBottom: offerKeyboard.pinnedLine.bottom,
            paddingHorizontal: offerKeyboard.pinnedLine.x,
            justifyContent: "center",
          }}
        >
          <Text
            style={[textStyle(offerType.rowSubtitle), { color: offerColor.inkSecondary }]}
            numberOfLines={1}
          >
            {`${chosen.title} · ${bracketLabel(yourBracket)} → ${context.item.title} · ${bracketLabel(theirBracket)}` +
              (proposerFee > 0 ? ` · ${grouped(proposerFee)}-point fee` : "") +
              (receiverFee > 0 ? ` · ${owner} pays the fee` : "")}
          </Text>
        </View>
        <Hairline />

        <MessageField
          value={message}
          onChange={setMessage}
          autoFocus
          onFocus={() => setMessageFocused(true)}
          onBlur={() => setMessageFocused(false)}
          expand
        />
      </OfferScreenHost>
      </View>
    );
  }

  /* ═══ the offer screen at rest ═══════════════════════════════════════ */

  const sending = send.isPending || sent;

  const others = context.myItems.filter((i) => i.id !== chosen.id).slice(0, 8);
  const footnote = sending
    ? copy.sending.footnote(proposerFee)
    : proposerFee > 0
      ? context.balance >= proposerFee
        ? copy.footnote.heldFrom(proposerFee, context.balance, owner)
        : copy.consent.shortBody(proposerFee, context.balance)
      : receiverFee > 0
        ? copy.footnote.theyPay(owner)
        : "You can withdraw any time before they answer.";

  return (
    <View style={[rs.screen, { paddingTop: insets.top }]} pointerEvents={sending ? "none" : "auto"}>
      {/* Round 3 (john, 3 Dec 2026): the paper look. Taped polaroids around a
          swap disc, the terms on a taped note, picked stamps, dashed hubs. */}
      <PaperDots />
      <View style={rs.nav}>
        {sending ? (
          <View style={rs.navBack} />
        ) : (
          <Tappable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back to the listing" style={rs.navBack}>
            <RdBack size={22} color={rd.ink} />
          </Tappable>
        )}
        <Text style={rs.navTitle} numberOfLines={1} accessibilityRole="header">{`Offer to ${owner}`}</Text>
      </View>

      <ScrollView scrollEnabled={!sending} keyboardShouldPersistTaps="handled" contentContainerStyle={rs.body}>
        {/* Shop mode (16 Nov 2026): say WHICH account this goes out as, and
            whose balance pays. The person's own offers show nothing new. */}
        {context.sendingAsShop ? (
          <View style={[rs.card, { gap: 2 }]}>
            <Text style={rs.label}>Sending as</Text>
            <Text style={rs.h2} numberOfLines={1}>
              {context.sendingAsShop}
            </Text>
            <Text style={rs.label}>{`Shop balance: ${grouped(context.balance)} points · items from ${context.sendingAsShop}`}</Text>
          </View>
        ) : null}

        {/* Their item and yours, side by side. */}
        <View style={rs.swap}>
          <Side
            label="You give"
            title={chosen.title}
            image={chosen.image}
            bracket={yourBracket}
            mine
            onPress={sending ? undefined : () => setPicker(true)}
          />
          <View style={rs.arrow} importantForAccessibility="no-hide-descendants">
            <SwapIcon size={18} stroke={2.6} color={rd.white} />
          </View>
          <Side label="You get" title={context.item.title} image={context.item.images[0] ?? null} bracket={theirBracket} tilt="4deg" />
        </View>

        {/* The terms, plain like a receipt. */}
        <View style={rs.note}>
          <View style={rs.tape} />
          <Term label="Brackets" value={`${yourBracket} for ${theirBracket}`} />
          <Term
            label="Bridging fee"
            value={proposerFee > 0 ? `You pay ${grouped(proposerFee)} points` : receiverFee > 0 ? `${owner} pays ${grouped(receiverFee)} points` : "None"}
          />
          <Term label="Offer open for" value={`${OFFER_REPLY_DAYS} days`} last />
          <Text style={rs.hand}>{`${owner} has ${OFFER_REPLY_DAYS} days to answer`}</Text>
        </View>

        {/* Another of yours. Out of range ones are shown faded, with why. */}
        {others.length > 0 ? (
          <View style={rs.card}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
              <Text style={rs.h2}>Or offer something else</Text>
              {context.myItems.length > others.length + 1 ? (
                <Tappable onPress={() => setPicker(true)} accessibilityRole="button" hitSlop={8}>
                  <Text style={rs.link}>See all</Text>
                </Tappable>
              ) : null}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              <MiniPick item={chosen} label={`B${yourBracket}`} selected />
              {others.map((i) => {
                const pending = context.pendingOfferedItemIds.has(i.id);
                const ok = !pending && !!termsFor(context, i)?.allowed;
                const short = i.title.split(/[\s,]+/)[0] ?? i.title;
                const label = pending ? `${short} · offered` : ok ? `${short} · B${i.bracket}` : `${short} · too far`;
                return <MiniPick key={i.id} item={i} label={label} faded={!ok} onPress={ok ? () => setChosenId(i.id) : undefined} />;
              })}
            </ScrollView>
          </View>
        ) : null}

        {/* Where to meet, and a word to them. */}
        <View style={[rs.card, { gap: 8 }]}>
          {context.hubs.length > 0 ? (
            <>
              <Text style={rs.h2}>Meet at</Text>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                {context.hubs.map((h) => {
                  const on = hubId === h.id;
                  return (
                    <Tappable
                      key={h.id}
                      onPress={h.isActive ? () => setHubId(on ? null : h.id) : undefined}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on, disabled: !h.isActive }}
                      accessibilityLabel={h.isActive ? h.name : `${h.name}, no longer a Safe Hub`}
                      style={[rs.hub, on && rs.hubOn, !h.isActive && { opacity: 0.45 }]}
                    >
                      <Text style={[rs.hubText, on && { color: rd.white, fontFamily: rf.bold }, !h.isActive && rs.struck]}>{h.name}</Text>
                    </Tappable>
                  );
                })}
              </View>
            </>
          ) : null}
          <Text style={rs.label}>{`Message to ${owner} (optional)`}</Text>
          <TextInput
            value={message}
            onChangeText={(v) => setMessage(v.slice(0, MAX_OFFER_MESSAGE))}
            onFocus={() => setMessageFocused(true)}
            onBlur={() => setMessageFocused(false)}
            placeholder="Hi! Is Saturday afternoon okay?"
            placeholderTextColor={rd.muted}
            accessibilityLabel={`Message to ${owner}`}
            style={rs.input}
            maxLength={MAX_OFFER_MESSAGE}
          />
        </View>
      </ScrollView>

      <View style={[rs.bar, { paddingBottom: Math.max(18, insets.bottom) }]}>
        {failed !== null || send.isError ? (
          <SendFailedPanel
            owner={owner}
            heldLeaves={proposerFee}
            serverMessage={failed}
            onRetry={onPrimary}
            onKeep={() => {
              setFailed(null);
              send.reset();
            }}
          />
        ) : null}
        {sending ? (
          <SendingButton label={copy.sending.label} />
        ) : (
          <Ticket label={proposerFee > 0 ? copy.button.sendWithFee(proposerFee) : "Send offer"} onPress={onPrimary} />
        )}
        {footnote ? <Text style={rs.foot}>{footnote}</Text> : null}
      </View>

      {picker ? (
        <Picker
          context={context}
          chosen={chosen}
          owner={owner}
          onPick={(id) => setChosenId(id)}
          onClose={() => setPicker(false)}
        />
      ) : null}

      {consentOpen ? (
        <BridgeConsentSheet
          side="send"
          otherName={owner}
          yourBracket={yourBracket}
          theirBracket={theirBracket}
          fee={proposerFee}
          balance={context.balance}
          payerName={context.sendingAsShop}
          busy={sending}
          onConfirm={onSend}
          onDismiss={() => setConsentOpen(false)}
        />
      ) : null}
    </View>
  );
}

/* ───────────────────────── board 10's pieces ───────────────────────── */

function Side({
  label,
  title,
  image,
  bracket,
  mine,
  onPress,
  tilt = "-4deg",
}: {
  label: string;
  title: string;
  image: string | null;
  bracket: number;
  mine?: boolean;
  onPress?: () => void;
  tilt?: string;
}) {
  const body = (
    <>
      <View style={[rs.sidePhoto, { transform: [{ rotate: tilt }] }]}>
        <View style={[rs.sideTape, mine && { backgroundColor: "rgba(150,205,160,0.85)" }]} />
        <View style={rs.sidePhotoInner}>
          {image ? <Image source={{ uri: sizedImage(image, "card") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
        </View>
        <Text style={rs.sideTitle} numberOfLines={2}>
          {title}
        </Text>
      </View>
      <Text style={rs.sideLabel}>{mine && onPress ? `${label} · tap to change` : label}</Text>
      <Stamp label={bracketLabel(bracket).toUpperCase()} color={mine ? rd.green : "#7a5a00"} rotate={mine ? -5 : 4} />
    </>
  );
  return onPress ? (
    <Tappable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}: ${title}. Change item`} style={rs.side}>
      {body}
    </Tappable>
  ) : (
    <View style={rs.side} accessible accessibilityLabel={`${label}: ${title}, ${bracketLabel(bracket)}`}>
      {body}
    </View>
  );
}

function Term({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[rs.term, !last && rs.termRule]}>
      <Text style={rs.termLabel}>{label}</Text>
      <Text style={rs.termValue}>{value}</Text>
    </View>
  );
}

function MiniPick({
  item,
  label,
  selected,
  faded,
  onPress,
}: {
  item: OfferableItem;
  label: string;
  selected?: boolean;
  faded?: boolean;
  onPress?: () => void;
}) {
  return (
    <Tappable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled: !onPress && !selected }}
      accessibilityLabel={`${item.title}. ${label}`}
      style={[{ width: 84, gap: 4 }, faded && { opacity: 0.45 }]}
    >
      <View style={[rs.miniPol, { transform: [{ rotate: selected ? "-3deg" : "2deg" }] }]}>
        <View style={rs.mini}>
          {item.image ? <Image source={{ uri: sizedImage(item.image, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
        </View>
        {selected ? <Stamp label="PICKED" color={rd.green} rotate={-8} size={9} style={rs.picked} /> : null}
      </View>
      <Text style={[rs.miniText, selected && { fontFamily: rf.bold }]} numberOfLines={1}>
        {label}
      </Text>
    </Tappable>
  );
}

const rs = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PAPER },
  nav: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 8 },
  navBack: { width: 42, height: 42, borderRadius: 21, backgroundColor: rd.white, alignItems: "center", justifyContent: "center", shadowColor: "#503c14", shadowOpacity: 0.12, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  navTitle: { flex: 1, fontFamily: rf.display, fontSize: 20, color: rd.ink },
  body: { paddingTop: 10, paddingHorizontal: 12, paddingBottom: 16, gap: 14 },
  card: { backgroundColor: rd.white, borderRadius: 14, padding: 12, shadowColor: "#503c14", shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  swap: { flexDirection: "row", alignItems: "center", gap: 2, paddingTop: 14 },
  side: { flex: 1, minWidth: 0, alignItems: "center", gap: 8 },
  sidePhoto: { width: 140, backgroundColor: rd.white, padding: 6, paddingBottom: 8, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 5, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  sideTape: { position: "absolute", top: -9, left: "50%", marginLeft: -24, width: 48, height: 16, backgroundColor: "rgba(240,190,40,0.85)", transform: [{ rotate: "-3deg" }], zIndex: 2 },
  sidePhotoInner: { width: "100%", aspectRatio: 1, overflow: "hidden", backgroundColor: rd.field },
  sideLabel: { fontFamily: rf.regular, fontSize: 12, color: rd.muted },
  sideTitle: { fontFamily: rf.bold, fontSize: 13, lineHeight: 16, color: rd.ink, textAlign: "center", marginTop: 6 },
  arrow: { width: 34, height: 34, borderRadius: 17, backgroundColor: rd.green, alignItems: "center", justifyContent: "center", marginTop: -40, zIndex: 3, borderWidth: 3, borderColor: PAPER },
  note: { backgroundColor: NOTE, borderRadius: 3, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 12, transform: [{ rotate: "-0.8deg" }], shadowColor: "#503c14", shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  tape: { position: "absolute", top: -8, left: "50%", marginLeft: -26, width: 52, height: 16, backgroundColor: "rgba(246,170,190,0.85)", transform: [{ rotate: "-3deg" }] },
  hand: { alignSelf: "flex-start", marginTop: 6, fontFamily: rf.semi, fontSize: 13, color: rd.red, transform: [{ rotate: "-2deg" }] },
  term: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 10 },
  termRule: { borderBottomWidth: 1.5, borderStyle: "dashed", borderBottomColor: "rgba(122,90,0,0.25)" },
  termLabel: { fontFamily: rf.regular, fontSize: 14, color: rd.muted },
  termValue: { flexShrink: 1, textAlign: "right", fontFamily: rf.semi, fontSize: 14, color: rd.ink },
  h2: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  link: { fontFamily: rf.semi, fontSize: 13.5, color: rd.green },
  label: { fontFamily: rf.regular, fontSize: 13, color: rd.muted },
  miniPol: { backgroundColor: rd.white, padding: 4, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 2 }, elevation: 2, marginTop: 4 },
  mini: { width: 76, height: 64, overflow: "hidden", backgroundColor: rd.field },
  picked: { position: "absolute", left: 6, bottom: 6 },
  miniText: { fontFamily: rf.semi, fontSize: 11.5, color: rd.ink },
  hub: { borderWidth: 1.5, borderStyle: "dashed", borderColor: "#e0d3b8", backgroundColor: "#fffdf6", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  hubOn: { backgroundColor: rd.green, borderColor: rd.green, borderStyle: "solid" },
  hubText: { fontFamily: rf.semi, fontSize: 13, color: rd.ink },
  struck: { textDecorationLine: "line-through" },
  input: {
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: "#e0d3b8",
    backgroundColor: "#fffdf6",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: rf.regular,
    fontSize: 14,
    color: rd.ink,
  },
  bar: { backgroundColor: PAPER, paddingTop: 12, paddingHorizontal: 16, gap: 6 },
  send: { backgroundColor: rd.green, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  sendText: { fontFamily: rf.bold, fontSize: 16, color: rd.white },
  foot: { fontFamily: rf.regular, fontSize: 12, color: rd.muted, textAlign: "center" },
});

/* ───────────────────────────── the picker ───────────────────────────── */

/**
 * The `Change item` sheet. Every AVAILABLE item on the shelf, in order; the
 * ones within a bracket of the listing are selectable, the rest are greyed
 * with the reason. See `PickerRow`.
 */
function Picker({
  context,
  chosen,
  owner,
  onPick,
  onClose,
}: {
  context: NonNullable<ReturnType<typeof useOfferContext>["context"]>;
  chosen: OfferableItem | null;
  owner: string;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const target = context.targetBracket as number;
  return (
    <OfferSheet dismissible onDismiss={onClose}>
      <PickerBody
        heading={copy.chrome.sheetHeading}
        subtitle={copy.sheetSubtitle(owner, context.item.title, target)}
        footnote={copy.chrome.sheetFootnote}
        buttonLabel={copy.chrome.sheetButton}
        canUse={chosen !== null}
        onUse={onClose}
      >
        {context.myItems.filter((item) => !context.pendingOfferedItemIds.has(item.id)).map((item) => {
          const t = termsFor(context, item);
          const reason =
            item.bracket === null || item.valueLeaves === null
              ? copy.picker.unvalued
              : t === null
                ? copy.picker.unvalued
                : !offerAllowed(t.legality)
                  ? t.legality === "tooLow"
                    ? copy.picker.tooLow
                    : copy.picker.tooHigh
                  : null;
          return (
            <PickerRow
              key={item.id}
              title={item.title}
              image={item.image}
              meta={item.bracket !== null ? copy.picker.rowMeta(item.bracket) : ""}
              reason={reason}
              selected={chosen?.id === item.id}
              onPress={() => onPick(item.id)}
            />
          );
        })}
      </PickerBody>
    </OfferSheet>
  );
}

/* ─────────────────────── the listing header ─────────────────────────── */

/**
 * A 56px photo with a title and a mono line, then a hairline. The listing is
 * named by BRACKET: `Bracket 3 · Marco`.
 */
function ListingHeader({
  context,
}: {
  context: NonNullable<ReturnType<typeof useOfferContext>["context"]>;
}) {
  const { item } = context;
  return (
    <Section pad={offerSpace.section.listingHeader}>
      <ItemRow
        image={item.images[0] ?? null}
        title={item.title}
        meta={
          context.targetBracket !== null
            ? `${bracketLabel(context.targetBracket)} · ${copy.firstName(item.owner.name)}`
            : `${copy.firstName(item.owner.name)}`
        }
      />
    </Section>
  );
}

/* ────────────────────── §10.1's message field ───────────────────────── */

/**
 * `Add a message (optional)` with §10.1's counter row.
 *
 * The keyboard-up version is the same component with `expand`, which lets the
 * text area fill the free space and pins the counter to the bottom of it.
 */
function MessageField({
  value,
  onChange,
  autoFocus = false,
  onFocus,
  onBlur,
  expand = false,
}: {
  value: string;
  onChange: (s: string) => void;
  autoFocus?: boolean;
  onFocus: () => void;
  onBlur: () => void;
  expand?: boolean;
}) {
  return (
    <View
      style={
        expand
          ? { flex: 1, paddingHorizontal: offerSpace.screenX, paddingTop: offerSpace.section.settle.top }
          : { marginTop: offerSpace.labelToContent }
      }
    >
      <TextInput
        value={value}
        onChangeText={onChange}
        onFocus={onFocus}
        onBlur={onBlur}
        autoFocus={autoFocus}
        multiline
        // The server's own MAX_MESSAGE, so the composer stops rather than being
        // refused. Mirrored in `src/api/offer.ts`.
        maxLength={MAX_OFFER_MESSAGE}
        placeholder={copy.chrome.messagePlaceholder}
        placeholderTextColor={offerColor.inkTertiary}
        textAlignVertical="top"
        style={[
          textStyle(offerType.body),
          {
            color: offerColor.ink,
            ...(expand ? { flex: 1 } : { minHeight: 72 }),
            padding: 0,
          },
        ]}
        cursorColor={offerColor.green}
        selectionColor={offerColor.green}
        accessibilityLabel={copy.label.message}
      />

      <View
        style={{
          marginTop: offerSpace.labelToContent,
          paddingBottom: expand ? offerSpace.section.settle.bottom : 0,
          flexDirection: "row",
          justifyContent: "space-between",
        }}
      >
        <Text style={[textStyle(offerType.helper), { color: offerColor.inkTertiary }]}>
          {copy.chrome.messageOptional}
        </Text>
        <Text style={[textStyle(offerType.helper), { color: offerColor.inkTertiary }]}>
          {copy.messageCounter(value.length, MAX_OFFER_MESSAGE)}
        </Text>
      </View>
    </View>
  );
}

