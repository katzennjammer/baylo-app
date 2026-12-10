import { StyleSheet, Text, View } from "react-native";

import { useHubs } from "../../api/hubs";
import { CATEGORY_LABELS, conditionLabel } from "../../api/post";
import type { ActingOrg } from "../../api/organizations";
import { useProfileMe } from "../../api/profile";
import { bracketLabel, bracketOf } from "../../lib/brackets";
import { effectiveValue, photoProblem, photoWroteDescription, unitLabel, usePost } from "../../post/state";
import { previewDescription } from "../../post/auto-description";
import { rd, rf } from "../../theme/redesign";
import { shortPlace } from "../profile/profile-data";
import type { Item } from "../../api/types";
import { FeedCard } from "../home/FeedCard";
import { Tappable } from "../Tappable";

/** The points a first listing earns, when the server's task list says. */
export function useFirstListingReward(): number | null {
  const me = useProfileMe();
  const d = me.data;
  if (!d || d.counts.listed + d.counts.owned + d.counts.completedTrades > 0) return null;
  return d.tasks?.items.find((t) => /LIST/i.test(t.task))?.reward ?? null;
}

/**
 * Board 18, Post: review and preview. The listing as others will see it in
 * the feed, then each answer with an Edit that goes back to its step.
 */
export function RdStepReview({ actingShop }: { actingShop?: ActingOrg }) {
  const { state, dispatch } = usePost();
  const me = useProfileMe();
  const hubsQuery = useHubs();
  const user = me.data?.user;
  const premium = !actingShop && (me.data?.reputation?.premium === true || me.data?.reputation?.vip === true);
  const value = effectiveValue(state);
  const hubNames = state.hubIds.map((id) => hubsQuery.data?.hubs.find((h) => h.id === id)?.name).filter(Boolean) as string[];
  const firstHubCity = state.hubIds.map((id) => hubsQuery.data?.hubs.find((h) => h.id === id)?.city).find(Boolean);
  const place = shortPlace(user?.location) ?? firstHubCity ?? null;
  const name = actingShop?.name ?? user?.name ?? "You";
  const problems = state.photos.filter((p) => photoProblem(p) !== null).length;
  const bracket = value !== null ? bracketLabel(bracketOf(value)) : null;
  // What the listing page will show: a standard listing's blank or short
  // description is written out by the server, and previewed here the same way.
  const body = state.isPerishable
    ? (state.description ?? "").trim() || state.title.trim()
    : previewDescription({
        title: state.title,
        description: state.description ?? "",
        category: state.category,
        condition: state.condition,
        valueLeaves: value,
        included: state.included ?? [],
        wanted: state.wanted,
        fromPhoto: photoWroteDescription(state),
      });

  const previewItem: Item = {
    id: "preview",
    title: state.title.trim() || "Your listing",
    description: body,
    images: state.photos.map((p) => p.localUri),
    category: state.category ?? "OTHER",
    categoryLabel: state.category ? CATEGORY_LABELS[state.category] : "No category",
    condition: state.condition,
    conditionLabel: state.isPerishable ? (state.quantity ? `${state.quantity} ${unitLabel(state.quantityUnit)}` : "Perishable") : conditionLabel(state.condition),
    valueLeaves: value,
    suggestedLeaves: null,
    valuationSource: null,
    status: "AVAILABLE",
    hiddenByModerator: false,
    valueRejectionReason: null,
    wanted: null,
    perishable: state.isPerishable
      ? {
          quantity: state.quantity ? Number(state.quantity) : null,
          quantityUnit: state.quantityUnit,
          tradeWithinHours: state.tradeWithinHours,
          expiresAt: new Date(Date.now() + state.tradeWithinHours * 3_600_000).toISOString(),
          expired: false,
        }
      : null,
    lookingFor: state.returnCategories,
    lookingForLabels: state.returnCategories.map((c) => CATEGORY_LABELS[c]),
    pickup: null,
    owner: {
      id: user?.id ?? "me",
      name,
      avatar: actingShop ? actingShop.logoUrl : user?.avatar ?? null,
      location: place,
      rating: me.data?.reputation?.rating ?? user?.rating ?? 0,
      totalTrades: user?.totalTrades ?? 0,
      lifetimeLeaves: user?.lifetimeLeaves ?? 0,
      rank: user?.rank.label ?? "",
      trustTier: actingShop ? null : me.data?.reputation?.tier ?? null,
      featuredAchievement: null,
      premium,
      org: actingShop ? { id: actingShop.id, name: actingShop.name, logoUrl: actingShop.logoUrl, businessCategory: "", verified: actingShop.verified } : null,
    },
    stats: { likes: 0, liked: false, comments: 0 },
    safeZones: (hubsQuery.data?.hubs ?? []).filter((h) => state.hubIds.includes(h.id)),
    createdAt: new Date().toISOString(),
  };

  const rows: { label: string; value: string; step: number }[] = [
    { label: "Photos", value: `${state.photos.length} ${state.photos.length === 1 ? "photo" : "photos"}${problems ? ` · ${problems} need${problems === 1 ? "s" : ""} a look` : ""}`, step: 0 },
    {
      label: "Category",
      value: [state.category ? CATEGORY_LABELS[state.category] : "Not chosen", state.isPerishable ? (state.quantity ? `${state.quantity} ${unitLabel(state.quantityUnit)}` : "Perishable") : conditionLabel(state.condition)].join(" · "),
      step: 1,
    },
    { label: "Value", value: value !== null ? `${value.toLocaleString("en-US")} points · ${bracket}` : "Not set", step: 2 },
    { label: "Looking for", value: state.returnCategories.length ? state.returnCategories.map((c) => CATEGORY_LABELS[c]).join(", ") : "Open to anything", step: 2 },
    { label: "Safe Hubs", value: hubNames.length ? hubNames.join(", ") : "None, agree a place in chat", step: 3 },
  ];

  return (
    <View style={{ paddingBottom: 24 }}>
      <Text style={s.eyebrow}>PREVIEW · HOW OTHERS WILL SEE IT</Text>
      {/* The listing exactly as the Home feed draws it (john, 30 Nov 2026):
          the same card, fed a listing built from the answers so far. Nothing
          on it is tappable here. */}
      <View pointerEvents="none" style={s.card}>
        <FeedCard item={previewItem} />
      </View>

      <View style={{ paddingHorizontal: 16, paddingTop: 6 }}>
        {rows.map((r) => (
          <Tappable key={r.label} onPress={() => dispatch({ type: "goto", step: r.step })} accessibilityRole="button" accessibilityLabel={`Edit ${r.label}`} style={s.row}>
            <Text style={s.rowLabel}>{r.label}</Text>
            <Text style={[s.rowValue, r.label === "Photos" && problems ? { color: rd.red } : null]} numberOfLines={2}>{r.value}</Text>
            <Text style={s.edit}>Edit</Text>
          </Tappable>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  eyebrow: { paddingTop: 12, paddingHorizontal: 16, paddingBottom: 6, fontFamily: rf.bold, fontSize: 13, letterSpacing: 0.4, color: rd.muted },
  card: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: rd.line, backgroundColor: rd.white },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: rd.lineSoft },
  rowLabel: { width: 96, fontFamily: rf.regular, fontSize: 13.5, color: rd.muted },
  rowValue: { flex: 1, fontFamily: rf.semi, fontSize: 14, color: rd.ink },
  edit: { fontFamily: rf.bold, fontSize: 13.5, color: rd.green },
});
