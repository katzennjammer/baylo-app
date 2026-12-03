import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";

import { sizedImage } from "../../media/image-url";
import { SwapIcon } from "../icons";
import { DASH, MINT, PAPER, Stamp, Ticket } from "../paper-kit";
import { rd, rf } from "../../theme/redesign";

import { LockIcon, WarningTriangleIcon } from "./icons";
import { ItemRow, NumberedStep, RecordRow } from "./rows";
import {
  Hairline,
  PrimaryButton,
  SecondaryButton,
  Section,
  SectionLabel,
  TertiaryButton,
} from "./chrome";
import * as copy from "./copy";
import {
  offerBorder,
  offerColor,
  offerIcon,
  offerRadius,
  offerSize,
  offerSpace,
  offerType,
  textStyle,
} from "../../theme/offer-tokens";

/**
 * §5.2's blocking and edge states, and §1.10's two failure panels.
 *
 * ── WHAT THESE ALL HAVE IN COMMON ───────────────────────────────────────────
 *
 * None of them is an error screen, and none of them uses an illustration —
 * §5.2 says "No illustration" for the two it could have applied to, and the
 * others follow. Each states a fact, names a number, and hands over a route,
 * which is §10.2's stated rule generalised to every state in the flow.
 *
 * §1.10's rule for the two that ARE failures: "outline warns, fill fails", and
 * a FILLED `#C56A4B` panel is reserved for hard failures which §1.4 says do not
 * occur in these areas. So both panels here are 1.5px outlines on paper.
 */

/* ───────────────────── §5.2 no items to offer (§10.5) ───────────────── */

/**
 * The listing header is RETAINED above this — §5.2 is explicit — so this
 * component is the body only and the screen keeps its own header block.
 *
 * §10.5's tertiary `Save this listing for later` is NOT drawn. There is no
 * saved/watched/bookmarked model on the server at all (the schema has
 * `PostLike` and nothing else of the kind), so the control would do nothing.
 * The primary works, and it is the one that matters: with no items there is
 * nothing to offer, and posting is the whole of the way forward.
 */
export function NoItemsState({
  owner,
  theirItem,
  onPost,
}: {
  owner: string;
  theirItem: string;
  onPost: () => void;
}) {
  return (
    <View>
      <Section pad={offerSpace.section.gap}>
        <Text style={[textStyle(offerType.screenHeading), { color: offerColor.ink }]}>
          {copy.noItems.heading}
        </Text>
        <Text
          style={[
            textStyle(offerType.body),
            { color: offerColor.inkSecondary, marginTop: offerSpace.labelToContent },
          ]}
        >
          {copy.noItems.body}
        </Text>

        <View style={{ marginTop: offerSpace.paragraphToControl, gap: 11 }}>
          <NumberedStep n={1}>{copy.noItems.step1}</NumberedStep>
          <NumberedStep n={2}>{copy.noItems.step2(owner, theirItem)}</NumberedStep>
        </View>

        <View style={{ marginTop: offerSpace.paragraphToControl + 8 }}>
          <PrimaryButton label={copy.noItems.primary} onPress={onPost} />
        </View>
      </Section>
    </View>
  );
}

/* ──────────────── §5.2 a pending offer already exists ───────────────── */

/**
 * §5.2: "Status, not error."
 *
 * Heading, the sent-time sentence, a `What you sent` summary and a meetup row.
 * All of it is real: the summary is built from `GET /api/v1/trades`'s `offers`
 * array, which is the only place an offer's own contents appear on the wire.
 *
 * ── BOTH CONTROLS ARE LIVE ──────────────────────────────────────────────────
 *
 * §5.2's secondary is `Withdraw and offer again`, and it now does exactly that:
 * POST /api/v1/offers/[id]/withdraw retracts the offer, releases the Leaves it
 * had pledged, and declines any deferred agreement proposed with it. §9 shortens
 * the label to `Withdraw and re-offer` on the 360 board, which is why the string
 * arrives as a prop rather than being read from the copy module here.
 */
export function PendingOfferState({
  owner,
  sentIso,
  offeredItems,
  target,
  termsLine,
  message,
  hubName,
  onMessage,
  onChange,
  onWithdraw,
  withdrawing,
}: {
  owner: string;
  sentIso: string;
  offeredItems: { id: string; title: string; image: string | null }[];
  /** The listing the offer is on. */
  target: { title: string; image: string | null };
  /** `Bracket 2 for Bracket 3 · 20 Leaves held`. The offer's terms, in one line. */
  termsLine: string;
  message: string | null;
  /** The listing's first Safe Zone, when it has one. */
  hubName: string | null;
  /** Opens the chat with the owner. */
  onMessage: () => void;
  /** Withdraw, then compose again on this screen. */
  onChange: () => void;
  /** Withdraw and leave. */
  onWithdraw: () => void;
  withdrawing: boolean;
}) {
  const given = offeredItems[0] ?? null;
  // Board 10 (3 Dec 2026): a stamp, the two items as taped polaroids, the
  // terms on a white card, then where it goes from here.
  return (
    <View style={pending.body}>
      <View style={{ alignItems: "center" }}>
        <Stamp label="OFFER SENT" rotate={-3} />
      </View>
      <View style={pending.pols}>
        <Polaroid title={given?.title ?? "Your item"} sub="You give" image={given?.image ?? null} tilt="-4deg" />
        <View style={pending.disc} importantForAccessibility="no-hide-descendants">
          <SwapIcon size={18} stroke={2.4} color={rd.white} />
        </View>
        <Polaroid title={target.title} sub="You get" image={target.image} tilt="4deg" tape={MINT} />
      </View>

      <View style={pending.card}>
        <Row label="Waiting for" value={`${owner} · until ${copy.replyBy(sentIso)}`} />
        {hubName ? <Row label="You meet at" value={hubName} /> : null}
        <Row label="Terms" value={termsLine} last={!message} />
        {message ? <Row label="Your note" value={`"${message}"`} last /> : null}
      </View>

      <View style={pending.card} accessibilityLabel={`Offer progress: sent ${copy.sentAgo(sentIso)}, waiting for ${owner} to answer`}>
        <TimelineStep n={1} state="done" title="Offer sent" sub={`Sent ${copy.sentAgo(sentIso)}`} />
        <TimelineStep n={2} state="now" title={`${owner} answers`} sub="Accept, counter, or decline" />
        <TimelineStep n={3} state="later" title="Plan the meetup" sub="Pick a time at the hub" />
        <TimelineStep n={4} state="later" title="Swap codes" sub="Read each other's codes at the hub" last />
      </View>

      <View style={{ gap: 10, marginTop: 4 }}>
        <Ticket label={`Message ${owner}`} onPress={onMessage} height={52} cutFrom={PAPER} />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Ticket
            label={withdrawing ? "Withdrawing" : "Withdraw offer"}
            tone="red"
            onPress={withdrawing ? undefined : onWithdraw}
            busy={withdrawing}
            height={48}
            cutFrom={PAPER}
            style={{ flex: 1 }}
            textStyle={{ fontSize: 15 }}
          />
          <Ticket
            label="Change offer"
            tone="green"
            onPress={withdrawing ? undefined : onChange}
            accessibilityLabel="Change offer: withdraws this one so you can send a new one"
            height={48}
            cutFrom={PAPER}
            style={{ flex: 1 }}
            textStyle={{ fontSize: 15 }}
          />
        </View>
        <Text style={pending.foot}>{`Withdraw puts your ${given?.title ?? "item"} back on the Market.`}</Text>
      </View>
    </View>
  );
}

function Polaroid({ title, sub, image, tilt, tape = "rgba(246,211,90,0.85)" }: { title: string; sub: string; image: string | null; tilt: string; tape?: string }) {
  return (
    <View style={[pending.pol, { transform: [{ rotate: tilt }] }]} accessible accessibilityLabel={`${sub}: ${title}`}>
      <View style={[pending.polTape, { backgroundColor: tape }]} />
      <View style={pending.polPhoto}>
        {image ? <Image source={{ uri: sizedImage(image, "card") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
      </View>
      <Text style={pending.polTitle} numberOfLines={2}>{title}</Text>
      <Text style={pending.polSub}>{sub}</Text>
    </View>
  );
}

function Row({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[pending.row, !last && pending.rowRule]}>
      <Text style={pending.rowLabel}>{label}</Text>
      <Text style={pending.rowValue} numberOfLines={3}>{value}</Text>
    </View>
  );
}

function TimelineStep({ n, state, title, sub, last }: { n: number; state: "done" | "now" | "later"; title: string; sub: string; last?: boolean }) {
  return (
    <View style={[pending.tl, !last && { paddingBottom: 12 }]}>
      <View
        style={[
          pending.tlDot,
          state === "done" ? pending.tlDone : state === "now" ? pending.tlNow : pending.tlLater,
        ]}
      >
        {state === "done" ? (
          <Text style={pending.tlCheck}>✓</Text>
        ) : (
          <Text style={[pending.tlNum, state === "later" && { color: rd.muted }]}>{n}</Text>
        )}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[pending.tlTitle, state === "later" && { color: rd.ink2 }]}>{title}</Text>
        <Text style={pending.tlSub}>{sub}</Text>
      </View>
    </View>
  );
}

const pending = StyleSheet.create({
  body: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 28, gap: 14 },
  pols: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingTop: 8 },
  pol: { width: 132, backgroundColor: rd.white, padding: 7, paddingBottom: 9, gap: 2, shadowColor: "#503c14", shadowOpacity: 0.14, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  polTape: { position: "absolute", top: -9, alignSelf: "center", width: 46, height: 15, zIndex: 2, transform: [{ rotate: "-3deg" }] },
  polPhoto: { height: 96, overflow: "hidden", backgroundColor: rd.field, marginBottom: 4 },
  polTitle: { fontFamily: rf.bold, fontSize: 13, lineHeight: 16, color: rd.ink },
  polSub: { fontFamily: rf.regular, fontSize: 11.5, color: rd.muted },
  disc: { width: 36, height: 36, borderRadius: 18, backgroundColor: rd.green, alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: rd.white, zIndex: 3 },
  card: { backgroundColor: rd.white, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, shadowColor: "#503c14", shadowOpacity: 0.07, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 9 },
  rowRule: { borderBottomWidth: 1.5, borderBottomColor: "#efe6d2", borderStyle: "dashed" },
  rowLabel: { fontFamily: rf.regular, fontSize: 13.5, color: rd.muted },
  rowValue: { flexShrink: 1, textAlign: "right", fontFamily: rf.semi, fontSize: 13.5, color: rd.ink },
  tl: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  tlDot: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", marginTop: 1 },
  tlDone: { backgroundColor: "#3DBE5A", borderWidth: 2, borderColor: rd.green },
  tlNow: { backgroundColor: rd.yellow, borderWidth: 2, borderColor: "#b8901a" },
  tlLater: { backgroundColor: rd.white, borderWidth: 2, borderColor: DASH },
  tlCheck: { fontFamily: rf.bold, fontSize: 13, color: rd.white },
  tlNum: { fontFamily: rf.bold, fontSize: 12.5, color: rd.ink },
  tlTitle: { fontFamily: rf.bold, fontSize: 14.5, color: rd.ink },
  tlSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted, marginTop: 1 },
  foot: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted, textAlign: "center" },
});

/* ────────────────────────── §1.10 / §5.2 failures ───────────────────── */

/**
 * The send-failed panel: a 1.5px `#C56A4B` outline on paper, a triangle, a
 * heading and a body naming what was preserved.
 *
 * §5.2's ordering matters and is honoured by the caller: "Leaves are released
 * before this renders." The copy says so, and it is true — nothing was pledged,
 * because the offer row was never created.
 *
 * `serverMessage` is the one departure from §10.5's body, and it is an addition
 * rather than a replacement. §10.5 is written for a dropped connection; the same
 * panel also carries the four refusals POST /api/offers can still answer with
 * (a tier item-value cap, a standing default, a block, and an `offeredLeaves`
 * above the AVAILABLE balance — the last of which no endpoint lets this client
 * predict). The server's own sentence carries the numbers, so it is shown
 * verbatim below the panel's heading INSTEAD of the connection-dropped body
 * when there is one.
 */
export function SendFailedPanel({
  owner,
  heldLeaves,
  serverMessage,
  onRetry,
  onKeep,
}: {
  owner: string;
  heldLeaves: number;
  /** The server's own message when it refused. Null for a transport failure. */
  serverMessage: string | null;
  onRetry: () => void;
  onKeep: () => void;
}) {
  return (
    <View style={{ marginBottom: offerSpace.bottomBar.consequenceToButton }}>
      <View
        style={{
          borderWidth: offerBorder.promise,
          borderColor: offerColor.promise,
          borderRadius: offerRadius.row,
          backgroundColor: offerColor.paper,
          padding: 14,
          flexDirection: "row",
          gap: 12,
        }}
        accessibilityRole="alert"
      >
        <WarningTriangleIcon
          size={offerIcon.warning.size}
          stroke={offerIcon.warning.stroke}
          color={offerColor.warm}
        />
        <View style={{ flex: 1 }}>
          <Text style={[textStyle(offerType.errorHeading), { color: offerColor.ink }]}>
            {copy.sendFailed.heading}
          </Text>
          <Text
            style={[textStyle(offerType.errorText), { color: offerColor.inkSecondary, marginTop: 4 }]}
          >
            {serverMessage ?? copy.sendFailed.body(owner, heldLeaves)}
          </Text>
        </View>
      </View>

      <View style={{ marginTop: offerSpace.labelToContent }}>
        <PrimaryButton label={copy.sendFailed.retry} onPress={onRetry} />
        <TertiaryButton label={copy.sendFailed.keep} onPress={onKeep} />
      </View>
    </View>
  );
}

/**
 * The same outline panel, used for a load failure rather than a send failure.
 *
 * §6's Trades table gives this shape a heading and a `Try again`; the offer
 * screen has the same need when /items/[id] or /profile/me will not load, and
 * the treatment is the one §1.10 assigns to "Network error": the same panel,
 * inline in the list position.
 */
export function LoadFailedPanel({
  heading,
  body,
  onRetry,
}: {
  heading: string;
  body: string;
  onRetry: () => void;
}) {
  return (
    <Section pad={offerSpace.section.gap}>
      <View
        style={{
          borderWidth: offerBorder.promise,
          borderColor: offerColor.promise,
          borderRadius: offerRadius.row,
          backgroundColor: offerColor.paper,
          padding: 14,
          flexDirection: "row",
          gap: 12,
        }}
        accessibilityRole="alert"
      >
        <WarningTriangleIcon
          size={offerIcon.warning.size}
          stroke={offerIcon.warning.stroke}
          color={offerColor.warm}
        />
        <View style={{ flex: 1 }}>
          <Text style={[textStyle(offerType.errorHeading), { color: offerColor.ink }]}>
            {heading}
          </Text>
          <Text
            style={[textStyle(offerType.errorText), { color: offerColor.inkSecondary, marginTop: 4 }]}
          >
            {body}
          </Text>
        </View>
      </View>

      <View style={{ marginTop: offerSpace.labelToContent }}>
        <SecondaryButton label="Try again" onPress={onRetry} />
      </View>
    </Section>
  );
}

/* ───────────────────────── the premium lock ─────────────────────────── */

/**
 * The composer under a premium lock, reached by deep link or a stale detail.
 *
 * Item detail normally replaces the offer control before anyone gets here —
 * see `PremiumLockedBar` — so this panel is the belt to that brace: a viewer
 * who arrives with `viewer.offerLock === "premium"` is told the same thing in
 * the same words, and POST /api/offers would answer 403 PREMIUM_REQUIRED if
 * they somehow sent anyway.
 *
 * NOT `LoadFailedPanel`. That panel is a warm-bordered alert with a warning
 * triangle and a "Try again" button, and none of the three is true here:
 * nothing failed, there is nothing to retry, and §1.4 keeps the warm accent
 * for failures, debts and defaults. This is a quiet border, a lock, and a way
 * back — plus the way to the Premium screen, the one paywall, which is where
 * the price and the "payments are not open yet" line live. See the copy
 * module for what this state must not do.
 */
export function PremiumLockedPanel({
  kind = "premium",
  bracket,
  owner,
  onSeePremium,
  onBack,
}: {
  kind?: "premium" | "vip";
  bracket: number;
  owner: string;
  /** Opens the Premium screen — the one paywall. */
  onSeePremium: () => void;
  onBack: () => void;
}) {
  const c = kind === "vip" ? copy.vip : copy.premium;
  return (
    <Section pad={offerSpace.section.gap}>
      <View
        style={{
          borderWidth: offerBorder.hairline,
          borderColor: offerColor.hairline,
          borderRadius: offerRadius.row,
          backgroundColor: offerColor.paper,
          padding: 14,
          flexDirection: "row",
          gap: 12,
        }}
        accessibilityRole="text"
        accessibilityLabel={c.a11y(bracket)}
      >
        <LockIcon
          size={offerIcon.warning.size}
          stroke={offerIcon.warning.stroke}
          color={offerColor.inkSecondary}
        />
        <View style={{ flex: 1 }}>
          <Text style={[textStyle(offerType.errorHeading), { color: offerColor.ink }]}>
            {c.heading}
          </Text>
          <Text
            style={[textStyle(offerType.errorText), { color: offerColor.inkSecondary, marginTop: 4 }]}
          >
            {c.body(bracket, owner)}
          </Text>
        </View>
      </View>

      <View style={{ marginTop: offerSpace.labelToContent, gap: offerSpace.rowGap }}>
        <PrimaryButton label={c.see} onPress={onSeePremium} />
        <SecondaryButton label="Back to the listing" onPress={onBack} />
      </View>
    </Section>
  );
}

/* ────────────────────── §5.2 the loading arrangement ────────────────── */

/**
 * §5.2: the listing header renders from cached feed data immediately; the gap
 * section shows the wash track with a `#EDEBE3` block where the figure goes;
 * the settlement rows render as three 60px `#F5F4EE` rows.
 *
 * NO SHIMMER ON TEXT — §5.2's own instruction, and it is followed everywhere in
 * this flow rather than only on the text: a pulse over a figure that is about to
 * become a fact reads as the figure changing.
 */
export function SettlementSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <View
      style={{ gap: offerSpace.rowGap }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {Array.from({ length: rows }, (_, i) => (
        <View
          key={i}
          style={{
            height: offerSize.settleRow.minHeight,
            borderRadius: offerRadius.row,
            backgroundColor: offerColor.sunk,
          }}
        />
      ))}
    </View>
  );
}
