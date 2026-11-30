import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError } from "../src/api/client";
import { useHubs } from "../src/api/hubs";
import { useItem, useUpdateItem } from "../src/api/item";
import { Splash } from "../src/components/Splash";
import { Tappable } from "../src/components/Tappable";
import { OfferScreenHost } from "../src/components/offer/chrome";
import { Gutter, TradesBackTitle } from "../src/components/trades/chrome";
import { TradesErrorPanel, TradesSkeleton } from "../src/components/trades/states";
import { offerColor, offerType, textStyle } from "../src/theme/offer-tokens";
import { rules } from "../src/theme/post-tokens";
import { rd, rf } from "../src/theme/redesign";
import { PostBack, RdPostFooter, RdPrimary } from "../src/components/post/rd-post";
import { RdHubsPicker } from "../src/components/post/RdStepHubs";

/**
 * The Safe-Zone hubs on a listing you already posted.
 *
 * ══ WHY THIS IS A SCREEN AND NOT A WIZARD STEP ══════════════════════════════
 *
 * Until this existed, nothing on the phone could change a posted listing's
 * hubs. `EditListingSheet` edits the three text fields on purpose (see its
 * header), and the post wizard has no edit mode — `?itemId=` was a header
 * label over an empty form whose only exit created a second listing. So the
 * meetup screen's "Add a hub to my listing" pointed at a promise nothing could
 * keep.
 *
 * The server side has always been fine: PATCH /api/items/[id] with `hubIds`
 * alone replaces the association set and touches nothing else — no
 * re-valuation, no photo-hash rewrite. This screen sends exactly that.
 *
 * ══ REACHED FROM TWO PLACES ═════════════════════════════════════════════════
 *
 *   /edit-hubs?itemId=…                 the listing menu, on your own card.
 *   /edit-hubs?itemId=…&suggest=a,b     the meetup screen, when your listing and
 *                                       the other one share no hub. `suggest` is
 *                                       what THEIR listing names; adding one of
 *                                       those is what makes a hub shared, and it
 *                                       is what earns the Safe-Zone reward — so
 *                                       those sort first, under their own label.
 *
 * ══ A HUB THAT CLOSED AFTER THE LISTING NAMED IT ════════════════════════════
 *
 * `useHubs()` is active hubs only. A listing can still name a hub that has since
 * closed — the association survives deactivation deliberately, so the listing
 * is not silently stripped of a meetup point. Those are drawn here too, from
 * the listing's own hubs, marked closed, so that the owner can see and uncheck
 * them. Leaving one checked is fine: the server keeps an inactive hub the
 * listing already had and only refuses a NEWLY chosen one.
 */
export default function EditHubsScreen() {
  const router = useRouter();
  const { itemId, suggest } = useLocalSearchParams<{ itemId?: string; suggest?: string }>();

  const item = useItem(itemId);
  const all = useHubs();
  const update = useUpdateItem(itemId ?? null);

  const [chosen, setChosen] = useState<string[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  // Seeded from the listing once, keyed on its id rather than the object — a
  // background refetch hands this a new object with identical contents, and
  // reseeding on that would drop whatever the owner had just ticked.
  const loadedId = item.data?.item.id ?? null;
  useEffect(() => {
    if (!loadedId) return;
    setChosen((item.data?.item.safeZones ?? []).map((h) => h.id));
  }, [loadedId]);

  const suggested = useMemo(
    () => new Set((suggest ?? "").split(",").filter((s) => s.length > 0)),
    [suggest],
  );

  /*
   * The rows: every active hub, plus any closed hub the listing already names.
   * Suggested ones first, then the rest alphabetical (the server's order),
   * closed ones last — a stable sort keeps each group's order.
   */
  const closedButNamed = useMemo(() => {
    const seen = new Set((all.data?.hubs ?? []).map((h) => h.id));
    return (item.data?.item.safeZones ?? []).filter((h) => !seen.has(h.id));
  }, [all.data, item.data]);
  const insets = useSafeAreaInsets();

  const apiError = item.error instanceof ApiError ? item.error : null;
  if (apiError?.code === "UNAUTHENTICATED") return <Splash waitingOn="Signing you back in" />;

  const title = "Where you can meet";

  if (item.isPending || all.isPending || chosen === null) {
    return (
      <OfferScreenHost imeInset={0}>
        <TradesBackTitle title={title} onBack={() => router.back()} />
        {item.isError || all.isError ? (
          <TradesErrorPanel
            onRetry={() => {
              void item.refetch();
              void all.refetch();
            }}
          />
        ) : (
          <TradesSkeleton />
        )}
      </OfferScreenHost>
    );
  }

  // Not the owner's listing. The server would refuse the PATCH with a 403
  // anyway; saying so here rather than after five taps is the courtesy.
  if (!item.data?.viewer.isOwner) {
    return (
      <OfferScreenHost imeInset={0}>
        <TradesBackTitle title={title} onBack={() => router.back()} />
        <Gutter style={{ paddingTop: 18 }}>
          <Text style={[textStyle(offerType.body), { color: offerColor.inkSecondary }]}>
            Only the listing's owner can change where it can be met.
          </Text>
        </Gutter>
      </OfferScreenHost>
    );
  }

  const original = (item.data.item.safeZones ?? []).map((h) => h.id);
  const dirty =
    chosen.length !== original.length || chosen.some((id) => !original.includes(id));
  const hasSuggested = (all.data?.hubs ?? []).some((h) => suggested.has(h.id) && h.isActive);

  const toggle = (id: string) => {
    setFailure(null);
    setChosen((cur) => {
      const now = cur ?? [];
      if (now.includes(id)) return now.filter((h) => h !== id);
      // The cap is the server's (`resolveHubIds` refuses a sixth), expressed
      // before it bites: the row is disabled below, and this is the backstop.
      if (now.length >= rules.maxHubs) return now;
      return [...now, id];
    });
  };

  const save = () => {
    setFailure(null);
    update.mutate(
      { hubIds: chosen.slice(0, rules.maxHubs) },
      {
        onSuccess: () => router.back(),
        onError: (e) =>
          setFailure(e instanceof ApiError ? e.message : "We could not save that just now."),
      },
    );
  };

  return (
    <View style={[es.root, { paddingTop: insets.top }]}>
      <View style={es.head}>
        <Tappable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back" style={es.headBtn}>
          <PostBack />
        </Tappable>
        <Text style={es.headTitle} numberOfLines={1}>{title}</Text>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 12 }}>
        <RdHubsPicker
          hubIds={chosen}
          onToggle={toggle}
          title={item.data.item.title}
          sub={`Pick up to ${rules.maxHubs} Safe Hubs. Traders choose one of them when they arrange to meet, and meeting at a hub you both offer earns the safe hub reward.`}
          extraHubs={closedButNamed}
          suggested={hasSuggested ? suggested : undefined}
        />
      </ScrollView>
      <RdPostFooter safeBottom={insets.bottom}>
        {failure ? <Text style={es.failure}>{failure}</Text> : null}
        <RdPrimary
          label={update.isPending ? "Saving…" : "Save changes"}
          onPress={save}
          disabled={!dirty || update.isPending}
        />
      </RdPostFooter>
    </View>
  );
}

const es = StyleSheet.create({
  root: { flex: 1, backgroundColor: rd.white },
  head: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, height: 56, borderBottomWidth: 1, borderBottomColor: rd.lineSoft },
  headBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  headTitle: { flex: 1, fontFamily: rf.bold, fontSize: 17, color: rd.ink },
  failure: { fontFamily: rf.regular, fontSize: 13, color: rd.red, marginBottom: 8, textAlign: "center" },
});
