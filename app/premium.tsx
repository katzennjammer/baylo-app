import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { Path, Rect } from "react-native-svg";

import { getActingOrgId } from "../src/api/org-context";
import { useOrganizations } from "../src/api/organizations";
import { useProfileMe, usePublicProfile } from "../src/api/profile";
import { OfferSheet } from "../src/components/offer/OfferSheet";
import { Glyph, LeafIcon, StarIcon, StoreIcon, type IconProps } from "../src/components/icons";
import { RdLock } from "../src/components/market/glyphs";
import { PaperDots, PAPER, Scallop, Ticket } from "../src/components/paper-kit";
import { BRACKET_COUNT, bracketLabel, PREMIUM_MIN_BRACKET, VIP_MIN_BRACKET } from "../src/lib/brackets";
import { MASCOT } from "../src/media/mascots";
import {
  hasPremiumAccess,
  PREMIUM_BRIDGE_FEE_PER_BRACKET,
  PREMIUM_PRICE,
  PREMIUM_TERM_LABEL,
  type PremiumReason,
} from "../src/lib/premium";
import { BRIDGE_FEE_PER_BRACKET } from "../src/lib/trade-rules";
import { noteOpeningReputation } from "../src/media/opening-tier-store";
import { rd, rf } from "../src/theme/redesign";

/**
 * The Premium sheet — the ONE paywall.
 *
 * Reached from the account menu, and from every place the bracket gate blocks
 * an action: the locked offer bar on item detail, the composer's lock panel,
 * and a 403 PREMIUM_REQUIRED / VIP_REQUIRED on send or accept (see
 * `openPremium()` in src/lib/premium). There is no second paywall anywhere;
 * a gate that wants to explain itself sends people here with `reason`.
 *
 * ── IT IS A SHEET, AND THE SAME ONE AS `How trading works` ──────────────────
 *
 * Still a route, so `openPremium()` stays the one way in and every entry point
 * gets the same thing: app/_layout declares `/premium` a `transparentModal`
 * with no navigator animation, and this screen draws nothing but an
 * `OfferSheet` — the shell `How trading works` uses — over whatever opened it.
 * The sheet brings its own slide-up, scrim and rounded top. Unlike that
 * first-run prompt this one is dismissible: a scrim tap, the back gesture, a
 * drag down on the handle, or `Done`, all of which pop the route.
 *
 * ── THE LAYOUT (board 3e) ───────────────────────────────────────────────────
 *
 * A white sheet with a dark header: a yellow PREMIUM · BETA tag, the
 * two-line Bricolage headline with its payoff in yellow, and Chiggy at the
 * bottom right. Under it the gate's one-line reason (when a gate sent you),
 * `What's included for you` as three perks on soft-yellow squares, the price
 * on one line, and the buy button, grey and disabled, with the beta line
 * under it. There is one plan, so there is no plan picker.
 *
 * ── WHAT THIS SCREEN MUST NOT DO ─────────────────────────────────────────────
 *
 * Pretend a purchase exists. There is no Play Billing integration, so the
 * buy button is DISABLED and says why directly under it; nothing here
 * grants Premium, and nothing here charges anyone. Status is read live from
 * `reputation` on GET /api/v1/profile/me — the server's own verdict — never
 * inferred, so this screen cannot say "Active" to someone the gate refuses.
 *
 * Every number is imported, not typed: the bracket floors from brackets.ts,
 * the standard fee from the trade-rules mirror, the Premium rate from
 * premium.ts's mirror of the server's PREMIUM_BRIDGE_FEE_PER_BRACKET, and the
 * price and term from premium.ts.
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** `18 Oct 2026`. */
function formatDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

const DISCOUNT_PERCENT = Math.round(
  ((BRIDGE_FEE_PER_BRACKET - PREMIUM_BRIDGE_FEE_PER_BRACKET) / BRIDGE_FEE_PER_BRACKET) * 100,
);

/** Board 13: each perk's sticker colour and tilt. */
const PERK_COLORS = [rd.yellow, "#9fd3a8", "#e7d3f5"];
const PERK_TILT = [-8, 6, -4];
const NOT_CHARGED = "Payments open in a future update. You will not be charged today. Beta pricing may change.";

/**
 * The perks, each one something a live subscription actually changes on the
 * server today. The search assistant (Premium-gated POST /api/v1/assistant) is
 * deliberately absent: the phone has no way to reach it yet, and a perk you
 * cannot use is not one.
 */
const PERKS: readonly { key: string; Icon: (p: IconProps) => React.JSX.Element; title: string; body: string }[] = [
  {
    key: "brackets",
    Icon: UnlockIcon,
    title: `Trade in ${bracketLabel(PREMIUM_MIN_BRACKET)} and above`,
    // Every bracket from PREMIUM_MIN_BRACKET up since 22 Oct 2026, when the
    // server dropped the VIP-only bracket (9+), a tier nobody could buy.
    body: `Propose on and accept items in Bracket ${PREMIUM_MIN_BRACKET} and every bracket above it.`,
  },
  {
    key: "bridge",
    Icon: LeafIcon,
    title: "Cheaper bridging fees",
    body: `${PREMIUM_BRIDGE_FEE_PER_BRACKET} points per bracket instead of ${BRIDGE_FEE_PER_BRACKET}, whenever you're the one paying the bridge.`,
  },
  {
    key: "badge",
    Icon: StarIcon,
    title: "Premium badge",
    body: "The Premium Member badge on your profile. It stays yours even if Premium lapses.",
  },
];

export default function PremiumScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ reason?: string; bracket?: string }>();
  const reason: PremiumReason | null =
    params.reason === "premium" || params.reason === "vip" ? params.reason : null;
  const bracket = params.bracket ? Number(params.bracket) : NaN;
  const { data, isLoading } = useProfileMe();
  const { height: windowHeight } = useWindowDimensions();

  // ACTING AS A SHOP: this page reads the PERSON's status (profile/me), and a
  // shop holds Premium on its own account. See ShopPremiumNote.
  const actingOrgId = getActingOrgId();
  const orgs = useOrganizations(actingOrgId !== null);
  const shop = actingOrgId ? orgs.data?.data.organizations.find((o) => o.id === actingOrgId) : undefined;
  const shopPremium = usePublicProfile(shop?.orgUserId).data?.user.premium;

  const rep = data?.reputation;
  const personActive = hasPremiumAccess(rep);
  // WHILE ACTING AS A SHOP THIS PAGE IS ABOUT THE SHOP, once the server has said
  // what the shop's status is. Premium is bought separately per account, and
  // the shop's is what the server reads when the shop accepts a Bracket 7+
  // offer or pays a bridging fee -- so a page that kept saying "You're a
  // Premium member" about the PERSON, under a shop's name and from a shop's
  // refusal, was wrong for the question being asked. An older server does not
  // send the shop's status; then the page stays the person's, with the note.
  const viewingShop = shop !== undefined && shopPremium !== undefined;
  const active = viewingShop ? shopPremium === true : personActive;

  // The opening film's cached tier follows the paywall's own read of the
  // server's verdict. There is no purchase callback to hang this on — the buy
  // button is disabled until Play Billing exists — so this is the success path:
  // a grant (today by hand, later a purchase that invalidates profile/me)
  // reaches here as `active`, and the next launch plays the Premium film.
  useEffect(() => {
    if (rep) noteOpeningReputation({ premium: rep.premium, vip: rep.vip });
  }, [rep?.premium, rep?.vip]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => router.back();
  const sheet = {
    dismissible: true,
    swipeToDismiss: true,
    onDismiss: close,
    surface: PAPER,
    handleStrip: { ground: PAPER, handle: "#e0d3b8" },
  };

  if (isLoading) {
    return (
      <OfferSheet {...sheet} height={320}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={rd.green} accessibilityLabel="Loading Premium" />
        </View>
      </OfferSheet>
    );
  }

  const [term, length = ""] = PREMIUM_TERM_LABEL.split(" · ");

  return (
    <OfferSheet {...sheet}>
      <ScrollView style={{ maxHeight: Math.round(windowHeight * 0.86) }} bounces={false} showsVerticalScrollIndicator={false}>
        {/* ── The header, on paper (board 13, 3 Dec 2026) ─────────────── */}
        <View style={s.hero}>
          <PaperDots />
          <View style={s.tag}>
            <Text style={s.tagText}>PREMIUM · BETA</Text>
          </View>
          <Image
            source={MASCOT.leaf}
            contentFit="contain"
            style={s.chiggy}
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
          <Text style={s.headline} accessibilityRole="header">
            {active ? (viewingShop ? "Your shop is a\n" : "You're a\n") : "Trade bigger.\nBridge "}
            <Text style={s.headlineMark}>{active ? "Premium member" : `${DISCOUNT_PERCENT}% cheaper`}</Text>
          </Text>
          {rep && active ? <StatusPill active rep={viewingShop ? {} : rep} /> : null}
        </View>

        <View style={s.body}>
          {/* ── Whose Premium this is, while acting as a shop ────────── */}
          {shop ? <ShopPremiumNote name={shop.name} shopPremium={shopPremium} personActive={personActive} /> : null}

          {/* ── Why you're here, when a gate sent you ────────────────── */}
          {reason && (!active || reason === "vip") ? <BlockedNote reason={reason} bracket={bracket} /> : null}
          {rep && !active && rep.premiumUntil ? <StatusPill active={false} rep={rep} /> : null}

          {/* ── Perks, on a taped card, each with its sticker ──────────── */}
          <View style={s.perkCard}>
            <View style={s.tape} />
            <Text style={s.perksHead}>{active ? "What's included" : "What's included for you"}</Text>
            {PERKS.map(({ key, Icon, title, body }, i) => (
              <View key={key} style={[s.perk, i > 0 && s.perkRule]}>
                <View style={[s.perkIcon, { transform: [{ rotate: `${PERK_TILT[i] ?? 0}deg` }] }]}>
                  <Scallop size={34} color={PERK_COLORS[i] ?? rd.yellow} />
                  <View style={StyleSheet.absoluteFill}>
                    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                      <Icon size={16} stroke={2.2} color={rd.ink} />
                    </View>
                  </View>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.perkTitle}>{title}</Text>
                  <Text style={s.perkBody}>{body}</Text>
                </View>
              </View>
            ))}
          </View>

          {active ? (
            <Ticket label="Done" onPress={close} height={52} cutFrom={PAPER} style={{ marginTop: 4 }} />
          ) : (
            <>
              <View
                style={s.price}
                accessible
                accessibilityLabel={`Premium costs ${PREMIUM_PRICE}, ${term}, ${length}.`}
              >
                <Text style={s.priceText}>{PREMIUM_PRICE}</Text>
                <Text style={s.priceTerm}>{PREMIUM_TERM_LABEL}</Text>
              </View>
              {/* Disabled: there is no Play Billing yet, and the line under it
                  says so. The price is stated once, above, not again here. */}
              <Ticket label="Get Premium" disabled height={52} cutFrom={PAPER} accessibilityLabel={`Get Premium for ${PREMIUM_PRICE}. ${NOT_CHARGED}`} />
              <Text style={s.footnote}>{NOT_CHARGED}</Text>
            </>
          )}
        </View>
      </ScrollView>
    </OfferSheet>
  );
}

/** Active / Not active, with the date the server holds when there is one. */
function StatusPill({
  active,
  rep,
}: {
  active: boolean;
  rep: { vip?: boolean; premiumUntil?: string | null; premiumLifetime?: boolean; vipUntil?: string | null };
}) {
  const viaVip = rep.vip === true;
  const until = viaVip ? rep.vipUntil : rep.premiumUntil;
  const base = viaVip ? "Active through VIP" : "Active";
  let label: string;
  if (!active) {
    label = rep.premiumUntil ? `Not active · expired ${formatDate(rep.premiumUntil)}` : "Not active";
  } else if (!viaVip && rep.premiumLifetime) {
    // A beta lifetime grant holds a 9999 sentinel date; never print it.
    label = "Active · lifetime";
  } else {
    label = until ? `${base} · until ${formatDate(until)}` : base;
  }

  return (
    <View style={[s.pill, active ? s.pillActive : s.pillIdle]}>
      <Text style={[s.pillText, { color: active ? rd.ink : rd.muted }]}>{label}</Text>
    </View>
  );
}

/**
 * What the gate just refused, in one quiet line: a hairline and a padlock,
 * never the red failure accent, because being below a bracket is not an error.
 */
function BlockedNote({ reason, bracket }: { reason: PremiumReason; bracket: number }) {
  const where = Number.isFinite(bracket) ? `That listing is in ${bracketLabel(bracket)}. ` : "";
  const text =
    reason === "vip"
      ? `${where}Brackets ${VIP_MIN_BRACKET} and ${BRACKET_COUNT} need VIP, which isn't part of Premium and isn't available yet.`
      : `${where}Trading at ${bracketLabel(PREMIUM_MIN_BRACKET)} and above opens with Premium.`;

  return (
    <View style={s.note}>
      <RdLock size={14} color={rd.muted} w={2.4} />
      <Text style={s.noteText}>{text}</Text>
    </View>
  );
}

/**
 * Shown while acting as a shop: whose Premium the page is showing, and the
 * other account's, so neither is mistaken for the other. Premium belongs to ONE
 * account and a shop's account is not the person's. The server reads the
 * SHOP's for what the shop does -- accepting an offer of Bracket 7 or above on
 * its listing, and the bridging fee when it is the one paying -- and the
 * PERSON's for the offers they send, which always go out as the person.
 *
 * `shopPremium` is undefined from a server that does not send it (older than
 * 13 Nov 2026): the page is then the person's, and the note says so and says
 * nothing about the shop's status. Same quiet hairline treatment as
 * BlockedNote: this is information, not an error.
 */
function ShopPremiumNote({
  name,
  shopPremium,
  personActive,
}: {
  name: string;
  shopPremium: boolean | undefined;
  personActive: boolean;
}) {
  const text =
    shopPremium === undefined
      ? `You're acting as ${name}. Premium belongs to one account: this page shows yours, and ${name} has its own.`
      : `You're acting as ${name}, so this page shows ${name}'s Premium. Premium is separate for each account, and yours is ${personActive ? "active" : "not active"}.` +
        (shopPremium ? "" : ` ${name} can't accept items in ${bracketLabel(PREMIUM_MIN_BRACKET)} and above until it has Premium.`);
  return (
    <View style={s.note}>
      <StoreIcon size={16} stroke={1.8} color={rd.muted} />
      <Text style={s.noteText}>{text}</Text>
    </View>
  );
}

/** The padlock from the lock states, opened. Same box and shackle geometry. */
function UnlockIcon(props: IconProps) {
  return (
    <Glyph {...props}>
      <Rect x="4" y="10.5" width="16" height="10.5" rx="2.2" />
      <Path d="M7.6 10.5V7.6a4.4 4.4 0 0 1 8.5-1.6" />
    </Glyph>
  );
}

const s = StyleSheet.create({
  hero: { paddingTop: 10, paddingHorizontal: 18, paddingBottom: 6, alignItems: "center", overflow: "hidden" },
  tag: { backgroundColor: rd.yellow, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 2, transform: [{ rotate: "-2deg" }] },
  tagText: { fontFamily: rf.bold, fontSize: 11, letterSpacing: 0.6, color: rd.ink },
  headline: { fontFamily: rf.display, fontSize: 26, lineHeight: 30, color: rd.ink, marginTop: 6, textAlign: "center" },
  headlineMark: { backgroundColor: "#ffe27a" },
  chiggy: { width: 70, height: 92, marginTop: 6 },
  body: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 10, gap: 12, backgroundColor: PAPER },
  note: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: rd.line, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 },
  noteText: { flex: 1, fontFamily: rf.regular, fontSize: 13, lineHeight: 18, color: rd.ink2 },
  perkCard: { backgroundColor: rd.white, borderRadius: 4, paddingHorizontal: 14, paddingTop: 16, paddingBottom: 6, marginTop: 8, transform: [{ rotate: "-0.6deg" }], shadowColor: "#503c14", shadowOpacity: 0.1, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  tape: { position: "absolute", top: -9, alignSelf: "center", width: 54, height: 16, backgroundColor: "rgba(246,211,90,0.85)", transform: [{ rotate: "-3deg" }] },
  perksHead: { fontFamily: rf.bold, fontSize: 15, color: rd.ink, marginBottom: 6 },
  perk: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 10 },
  perkRule: { borderTopWidth: 1.5, borderTopColor: "#efe6d2", borderStyle: "dashed" },
  perkIcon: { width: 34, height: 34 },
  perkTitle: { fontFamily: rf.bold, fontSize: 14.5, color: rd.ink },
  perkBody: { fontFamily: rf.regular, fontSize: 13, lineHeight: 18, color: rd.ink2 },
  price: { flexDirection: "row", alignItems: "baseline", justifyContent: "center", gap: 8, paddingTop: 6 },
  priceText: { fontFamily: rf.display, fontSize: 30, color: rd.ink },
  priceTerm: { fontFamily: rf.regular, fontSize: 13, color: rd.muted },
  footnote: { fontFamily: rf.regular, fontSize: 12, lineHeight: 16, color: rd.muted, textAlign: "center", marginTop: -4 },
  pill: { alignSelf: "flex-start", marginTop: 10, paddingHorizontal: 10, height: 26, borderRadius: 13, justifyContent: "center" },
  pillActive: { backgroundColor: rd.yellow },
  pillIdle: { backgroundColor: rd.control, marginTop: 0 },
  pillText: { fontFamily: rf.semi, fontSize: 12.5 },
});
