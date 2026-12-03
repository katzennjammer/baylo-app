import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";

import { PlusIcon } from "../icons";
import { ArrowsIcon } from "./icons";
import * as copy from "./copy";
import { BRACKET_COUNT, bracketOf, type Bracket } from "../../lib/brackets";
import { bracketsBeyondReach, isOutOfReach } from "../../lib/gap";
import { MASCOT } from "../../media/mascots";
import { NOTE } from "../paper-kit";
import { rd, rf } from "../../theme/redesign";

/**
 * §7.3 — the `Where you stand` insert on item detail.
 *
 * ── WHERE IT GOES AND WHAT IT DOES NOT TOUCH ────────────────────────────────
 *
 * "Inserted between the value row and *Description*." The PHOTO ABOVE IT STAYS
 * IN FULL COLOUR — §7.3 says so in bold and §1.9 repeats it: the grey belongs to
 * the grid, not to the item. Nothing on the detail screen is greyed, dimmed or
 * disabled by this insert, and the `Offer a trade` button in the bottom bar
 * stays green and live.
 *
 * ── THE ORDER IS FIXED BY §7.3 ──────────────────────────────────────────────
 *
 *   label → one paragraph → bracket ticks → legend → two route rows → footnote
 *
 * and §3.6 fixes every gap between them. Both routes are ROWS, not buttons —
 * §7.3 again — because a route here is an explanation of what would work, not a
 * control that does it.
 *
 * ── NOT AN ERROR, AND THE COPY IS POLICED FOR IT ────────────────────────────
 *
 * §1.4's closing line keeps the warm accent out of this area as a failure
 * signal; the one place it appears is the bar's distance cells, where it marks
 * a distance. §10.8's closing list bans `locked`, `unavailable`, `you can't`,
 * `too expensive`, `upgrade`, `unlock` and any figure describing the user's
 * total worth — the last of which is why this insert names the viewer's HIGHEST
 * ITEM and never a sum of everything they own.
 *
 * ── EVERYTHING IS A BRACKET ─────────────────────────────────────────────────
 *
 * The paragraph names your highest item by bracket and the listing by
 * bracket. The distance is stated in brackets, the ticks are drawn in
 * brackets, and the reach itself is a bracket (see `reachBracket()` in
 * gap.ts), so no line of this insert can put an exact figure on either item
 * or contradict the grey on the grid. Your own exact value is on your own
 * listing page; this insert is on somebody else's.
 *
 * NOT DRAWN UNDER A PREMIUM LOCK. This insert explains why an out-of-reach
 * listing cannot be offered on yet. Item detail decides, and a premium lock
 * wins over this explanation.
 *
 * ── THE EMPTY SHELF — A VARIANT THE SPEC DID NOT WRITE ──────────────────────
 *
 * §7.1's floor means a viewer with NOTHING posted still has a reach (bracket 2), so
 * the grid greys for them exactly as it does for anyone else — but §10.8's
 * paragraph names "your highest item", the bar has a "your item" segment, and
 * the legend reads `Your chair 760`; none of that can be drawn from nothing.
 * The insert used to gate itself on `highestItemValue > 0` for that reason,
 * which produced the bug this variant fixes: a greyed tile whose detail
 * screen said nothing at all about why.
 *
 * `highestItem: null` is that viewer. Three things change and nothing else:
 *
 *   - a heading line goes in between the label and the paragraph, and the
 *     paragraph is rewritten around the floor rather than around an item;
 *   - the ticks draw NO green "your item" cells — they start at the floor. Not
 *     one cell: a green cell with a label under it would claim an item that
 *     does not exist. The left legend label becomes `Starting reach`;
 *   - the route is `Post an item` — the real fix, and the thing the standard
 *     set is missing — instead of `Trade up to it`, because "a trade or two
 *     near your own value" is advice about a shelf this viewer has not got.
 *
 * ── ONE ROUTE, NOT TWO (17 Sep 2026) ────────────────────────────────────────
 *
 * §10.8 wrote two routes: trade up, or offer with a promise. Deferred
 * agreements are gone, and the second route with them. What replaced the
 * promise — a bridging fee one bracket up — is not a route past THIS listing:
 * a listing beyond the reach is by definition more than one bracket above the
 * best item, and no fee bridges two brackets. So the insert says the one true
 * thing, which is that the line moves with the shelf.
 */
export function WhereYouStand({
  listingValue,
  highestItem,
  reach,
}: {
  /** This listing's value. Its bracket is above `reach`, or the insert would not be drawn. */
  listingValue: number;
  /**
   * The viewer's highest AVAILABLE item — the one §10.8's paragraph names — or
   * null for a viewer with nothing posted. See the header note on the variant.
   */
  highestItem: { title: string; valueLeaves: number } | null;
  /** The reach BRACKET. */
  reach: Bracket;
}) {
  const listingBracket = bracketOf(listingValue);
  const yours = highestItem === null ? null : bracketOf(highestItem.valueLeaves);
  const above = listingBracket - reach;

  // Round 2 (john, 3 Dec 2026): a taped yellow note with worried Chiggy, a
  // short heading and two lines, the bracket ruler B1 to the top with a
  // legend, and "Trade up to it" as a small card with a sticker icon. The
  // ruler replaces the bar whose two labels ran together ("Bracket 6Bracket 10").
  return (
    <View style={s.wrap}>
      <View style={s.note}>
        <View style={s.tape} />
        <View style={s.top}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.heading}>{highestItem === null ? copy.reach.emptyHeading : copy.reach.noteHeading(above)}</Text>
            <Text style={s.body}>
              {highestItem === null
                ? copy.reach.emptyBody(reach, listingBracket)
                : copy.reach.noteBody(highestItem.title, yours!, reach, listingBracket)}
            </Text>
          </View>
          <Image source={MASCOT.worry} contentFit="contain" style={s.chiggy} accessible={false} />
        </View>

        <View style={s.ruler} accessible accessibilityLabel={`Brackets 1 to ${BRACKET_COUNT}. ${yours ? `Yours: ${yours}. ` : ""}You can reach up to ${reach}. This listing: ${listingBracket}.`}>
          {Array.from({ length: BRACKET_COUNT }, (_, i) => i + 1).map((b) => {
            const mine = b === yours;
            const reachable = b <= reach;
            const listing = b === listingBracket;
            return (
              <View key={b} style={[s.cell, mine ? s.cellMine : reachable ? s.cellReach : listing ? s.cellListing : s.cellOff]}>
                <Text style={[s.cellText, !mine && !reachable && !listing && { color: "#a59f90" }]}>{`B${b}`}</Text>
              </View>
            );
          })}
        </View>
        <View style={s.legend}>
          {yours !== null ? <Legend swatch={s.cellMine} label={copy.reach.legendMine} /> : null}
          <Legend swatch={s.cellReach} label={copy.reach.legendReach} />
          <Legend swatch={s.cellListing} label={copy.reach.legendListing} />
        </View>
      </View>

      <View style={s.route}>
        <View style={s.sticker}>
          {highestItem === null ? <PlusIcon size={18} stroke={2.2} color={rd.green} /> : <ArrowsIcon size={18} stroke={2.2} color={rd.green} />}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.routeTitle}>{highestItem === null ? copy.reach.routePost : copy.reach.routeTradeUp}</Text>
          <Text style={s.routeSub}>{highestItem === null ? copy.reach.routePostSub : copy.reach.routeTradeUpSub}</Text>
        </View>
      </View>
    </View>
  );
}

function Legend({ swatch, label }: { swatch: object; label: string }) {
  return (
    <View style={s.legendItem}>
      <View style={[s.swatch, swatch]} />
      <Text style={s.legendText}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 6, gap: 14 },
  note: { backgroundColor: NOTE, borderRadius: 4, paddingVertical: 12, paddingHorizontal: 12, shadowColor: "#503c14", shadowOpacity: 0.14, shadowRadius: 5, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  tape: { position: "absolute", top: -8, left: "50%", marginLeft: -28, width: 56, height: 16, backgroundColor: "rgba(240,190,40,0.85)", transform: [{ rotate: "-3deg" }], zIndex: 2 },
  top: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  heading: { fontFamily: rf.display, fontSize: 16, color: rd.ink },
  body: { fontFamily: rf.regular, fontSize: 13, lineHeight: 18.5, color: "#3a3d36", marginTop: 3 },
  chiggy: { width: 56, height: 60 },
  ruler: { flexDirection: "row", gap: 3, marginTop: 10 },
  cell: { flex: 1, height: 24, borderRadius: 4, alignItems: "center", justifyContent: "center" },
  cellMine: { backgroundColor: rd.yellow },
  cellReach: { backgroundColor: "#cdeccf" },
  cellListing: { backgroundColor: rd.white, borderWidth: 2, borderColor: rd.green },
  cellOff: { backgroundColor: "#ece6d8" },
  cellText: { fontFamily: rf.bold, fontSize: 9.5, color: rd.ink },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 7 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  legendText: { fontFamily: rf.regular, fontSize: 11, color: "#5a5f55" },
  route: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: rd.white, borderRadius: 12, padding: 10, shadowColor: "#503c14", shadowOpacity: 0.08, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  sticker: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#d8efd9", alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: rd.white },
  routeTitle: { fontFamily: rf.bold, fontSize: 13.5, color: rd.ink },
  routeSub: { fontFamily: rf.regular, fontSize: 12, lineHeight: 16.5, color: rd.muted, marginTop: 1 },
});

/**
 * The insert's own precondition, in one place.
 *
 * A component that decided this internally and returned null would still cost a
 * hook order and a render on every item detail; a predicate lets the screen skip
 * it. It also states the one thing that makes the insert MEANINGLESS even when
 * the listing is out of reach: an unvalued listing has no distance.
 *
 * THIS IS THE GRID'S OWN TEST, `isOutOfReach`, and must stay that way. It used
 * to also require `highestItemValue > 0`, on the reasoning that a viewer with
 * no valued item has no "highest" to name — true, but the grid never had that
 * condition, so a viewer with an empty shelf saw greyed tiles whose detail
 * screens explained nothing. The insert now has an empty-shelf variant; the
 * two halves of §7 agree on WHEN, and the component decides HOW.
 */
export function shouldShowWhereYouStand(
  listingValue: number | null,
  reach: Bracket | null,
): boolean {
  return listingValue !== null && reach !== null && isOutOfReach(listingValue, reach);
}

/** The bracket distance the tile states, reused where a screen wants it. */
export function reachDistance(listingValue: number, reach: Bracket): number {
  return bracketsBeyondReach(listingValue, reach);
}
