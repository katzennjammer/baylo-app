import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";

import { useHubs } from "../../api/hubs";
import { CATEGORY_LABELS, conditionLabel } from "../../api/post";
import type { ActingOrg } from "../../api/organizations";
import { useProfileMe } from "../../api/profile";
import { bracketLabel, bracketOf } from "../../lib/brackets";
import { leadPhoto } from "../../post/photos";
import { effectiveValue, photoProblem, unitLabel, usePost } from "../../post/state";
import { rd, rf } from "../../theme/redesign";
import { RdFace, RdPremiumTag } from "../profile/RdProfile";
import { shortPlace } from "../profile/profile-data";
import { Tappable } from "../Tappable";
import { rdPost } from "./rd-post";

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
  const lead = leadPhoto(state.photos);
  const value = effectiveValue(state);
  const hubNames = state.hubIds.map((id) => hubsQuery.data?.hubs.find((h) => h.id === id)?.name).filter(Boolean) as string[];
  const firstHubCity = state.hubIds.map((id) => hubsQuery.data?.hubs.find((h) => h.id === id)?.city).find(Boolean);
  const place = shortPlace(user?.location) ?? firstHubCity ?? null;
  const name = actingShop?.name ?? user?.name ?? "You";
  const problems = state.photos.filter((p) => photoProblem(p) !== null).length;
  const bracket = value !== null ? bracketLabel(bracketOf(value)) : null;
  const strip = [bracket, state.isPerishable ? `${state.tradeWithinHours}-hour window` : null, hubNames.length ? `${hubNames.length} Safe ${hubNames.length === 1 ? "Hub" : "Hubs"}` : null].filter(Boolean).join(" · ");
  const body = (state.description ?? "").trim() || state.title.trim();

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
      <View style={s.card}>
        <View style={s.head}>
          <RdFace uri={actingShop ? actingShop.logoUrl : user?.avatar} name={name} size={40} bg={actingShop ? "#f4efe4" : "#cfe3c8"} letters={actingShop ? 2 : 1} fontSize={16} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={s.nameRow}>
              <Text style={s.name} numberOfLines={1}>{name}</Text>
              {premium ? <RdPremiumTag small /> : null}
            </View>
            <Text style={rdPost.small} numberOfLines={1}>{["Just now", place].filter(Boolean).join(" · ")}</Text>
          </View>
          <Text style={s.more}>···</Text>
        </View>
        {body ? <Text style={s.body}>{body}</Text> : null}
        {lead ? <Image source={{ uri: lead.localUri }} contentFit="cover" style={s.photo} /> : <View style={[s.photo, { backgroundColor: rd.control }]} />}
        <View style={s.strip}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.stripTitle} numberOfLines={1}>{state.title || "Your listing"}</Text>
            {strip ? <Text style={rdPost.small} numberOfLines={1}>{strip}</Text> : null}
          </View>
          <View style={s.offer}><Text style={s.offerText}>Send offer</Text></View>
        </View>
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
  card: { marginHorizontal: 12, borderWidth: 1, borderColor: rd.line, borderRadius: 14, overflow: "hidden", backgroundColor: rd.white },
  head: { flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 10, paddingHorizontal: 14, paddingBottom: 4 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  name: { flexShrink: 1, fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  more: { width: 36, textAlign: "center", fontFamily: rf.bold, fontSize: 20, color: rd.muted },
  body: { paddingHorizontal: 14, paddingBottom: 8, fontFamily: rf.regular, fontSize: 15, lineHeight: 21, color: rd.ink },
  photo: { width: "100%", height: 170 },
  strip: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, paddingHorizontal: 14, backgroundColor: "#f6f7f4" },
  stripTitle: { fontFamily: rf.bold, fontSize: 14.5, color: rd.ink },
  offer: { backgroundColor: rd.green, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 12 },
  offerText: { fontFamily: rf.bold, fontSize: 13.5, color: rd.white },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: rd.lineSoft },
  rowLabel: { width: 96, fontFamily: rf.regular, fontSize: 13.5, color: rd.muted },
  rowValue: { flex: 1, fontFamily: rf.semi, fontSize: 14, color: rd.ink },
  edit: { fontFamily: rf.bold, fontSize: 13.5, color: rd.green },
});
