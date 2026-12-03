import { useCallback, useState } from "react";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { fetchAchievements } from "../../src/api/achievements";
import { likedCountLabel, useLikedItems } from "../../src/api/liked";
import { getActingOrgId } from "../../src/api/org-context";
import { switchToOrganization, useOrganizations, type ActingOrg } from "../../src/api/organizations";
import { useProfileMe, usePublicProfile } from "../../src/api/profile";
import { useFollowRequests } from "../../src/api/follow-requests";
import { useNewFollowers } from "../../src/api/notifications";
import { CommunityIcon } from "../../src/components/icons";
import { useDockScroll, useDockSpace } from "../../src/lib/dock";
import { useQuests } from "../../src/api/quests";
import { useSession } from "../../src/auth/session";
import { showDialog } from "../../src/components/dialog";
import { RdChevron, RdGear, RdLogout, RdStarLine, RdSwap, RdTarget, RdTrophy } from "../../src/components/profile/glyphs";
import { RdFace, RdPremiumTag } from "../../src/components/profile/RdProfile";
import { tierLabel } from "../../src/components/profile/profile-data";
import { Gingham, Sparkle } from "../../src/components/home/Scrapbook";
import { MINT, PAPER, PaperDots, Ticket } from "../../src/components/paper-kit";
import { RdBookmark, RdPin } from "../../src/components/market/glyphs";
import { Tappable } from "../../src/components/Tappable";
import { useRefetchOnFocus } from "../../src/lib/refetch-on-focus";
import { hasPremiumAccess, openPremium } from "../../src/lib/premium";
import { MASCOT } from "../../src/media/mascots";
import { rd, rf } from "../../src/theme/redesign";
import { startTour } from "../../src/tutorial/store";

/**
 * THE MENU TAB (board 6, phase 5): the three-line tab, like Facebook's.
 *
 * You at the top (opens your profile), a way to switch into each of your
 * shops, the shortcuts, then Settings, the tour and Log out at the bottom.
 * It replaced the old account dropdown that sat on the profile.
 */
export default function MenuScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const { session, signOut } = useSession();
  const { data: profile, refetch } = useProfileMe();
  useRefetchOnFocus(refetch);
  const quests = useQuests();
  const liked = useLikedItems();
  const catalogue = useQuery({ queryKey: ["achievements"], queryFn: fetchAchievements, staleTime: 30_000 });
  const { data: orgsData } = useOrganizations();
  const [, setTick] = useState(0);
  const [switching, setSwitching] = useState<string | null>(null);

  const user = session?.user;
  const name = profile?.user.name ?? user?.name ?? "You";
  const shops = (orgsData?.data.organizations ?? []).filter((o) => !!o.orgUserId);
  const actingId = getActingOrgId();
  const acting = actingId ? shops.find((o) => o.id === actingId) : undefined;
  // Round 3 (john, 3 Dec 2026): in shop mode every number is the shop's.
  // /profile/me is always the person, so the shop's own counts come from
  // its public profile (its backing account).
  const shopProfile = usePublicProfile(acting?.orgUserId).data ?? null;
  const requests = useFollowRequests();
  const requestCount = requests.data?.length ?? 0;
  const newFollowers = useNewFollowers().count;
  const peopleCount = requestCount + newFollowers;
  const dockSpace = useDockSpace();
  const onDockScroll = useDockScroll();

  // A switch drops every cache: each list was fetched as somebody (see me.tsx).
  const switchTo = useCallback(async (organizationId: string | null) => {
    setSwitching(organizationId ?? "me");
    try {
      if (organizationId !== getActingOrgId()) {
        await switchToOrganization(organizationId);
        await qc.invalidateQueries();
      }
      setTick((t) => t + 1);
    } finally {
      setSwitching(null);
    }
  }, [qc]);

  const confirmLogOut = () => {
    showDialog(
      "Log out?",
      "This device will forget your sign-in, and the session is ended on the server too.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Log out", style: "destructive", onPress: () => void signOut() },
      ],
    );
  };

  const replayTour = () => {
    router.navigate("/(app)");
    startTour();
  };

  const questsLeft = quests.data ? quests.data.quests.filter((q) => !q.completed).length : null;
  const earned = acting
    ? shopProfile?.counts.achievements ?? null
    : catalogue.data?.achievements.filter((a) => a.unlocked).length ?? profile?.achievementCount ?? null;
  const total = acting ? null : catalogue.data?.achievements.length ?? null;
  const premium = hasPremiumAccess(profile?.reputation);
  const completed = acting ? shopProfile?.counts.completedTrades ?? null : profile?.counts.completedTrades ?? null;
  const savedCount = liked.isPending ? null : likedCountLabel(liked.items, !!liked.hasNextPage);

  const tiles: { key: string; title: string; sub: string; glyph: React.ReactNode; bg: string; badge?: number; onPress: () => void }[] = [
    {
      key: "quests",
      title: "Quests",
      sub: questsLeft === null ? "Daily points" : questsLeft === 0 ? "All done today" : `${questsLeft} left today`,
      glyph: <RdTarget size={19} color={rd.green} />,
      bg: "#d8efd9",
      badge: questsLeft ?? 0,
      onPress: () => router.push("/(app)/quests"),
    },
    {
      key: "people",
      title: "People",
      sub: [
        newFollowers > 0 ? `${newFollowers} new ${newFollowers === 1 ? "follower" : "followers"}` : null,
        requestCount > 0 ? `${requestCount} follow ${requestCount === 1 ? "request" : "requests"}` : null,
        profile && peopleCount === 0 ? `${profile.counts.followers} ${profile.counts.followers === 1 ? "follower" : "followers"} · ${profile.counts.following} following` : null,
      ].filter(Boolean).join(" · ") || "Followers, following and requests",
      glyph: <CommunityIcon size={19} color="#1d6fd6" stroke={2} />,
      bg: "#dbe7fb",
      badge: peopleCount,
      onPress: () => router.push("/(app)/people"),
    },
    {
      key: "premium",
      title: "Premium",
      sub: premium ? "Active · brackets 7 and up" : "Brackets 7 and up",
      glyph: <RdStarLine size={19} color="#7a5a00" />,
      bg: "#fdf0c4",
      onPress: () => openPremium(router),
    },
    {
      key: "saved",
      title: "Saved",
      sub: savedCount === null ? "Listings you liked" : `${savedCount} ${savedCount === "1" ? "listing" : "listings"}`,
      glyph: <RdBookmark size={19} color="#7a3fb0" w={2} />,
      bg: "#efe3f8",
      onPress: () => router.push("/activity"),
    },
    {
      key: "achievements",
      title: "Achievements",
      sub: earned === null ? "Your badges" : total ? `${earned} of ${total} earned` : `${earned} earned`,
      glyph: <RdTrophy size={19} color="#b0501d" />,
      bg: "#fde2d4",
      onPress: () => router.push("/achievements"),
    },
    {
      key: "hubs",
      title: "Safe Hubs",
      sub: "Meetup places near you",
      glyph: <RdPin size={19} color="#1d4fa0" w={2} />,
      bg: "#dbe7fb",
      onPress: () => router.push("/hub-map"),
    },
    {
      key: "history",
      title: "Trade history",
      sub: completed === null ? "Finished trades" : `${completed} completed`,
      glyph: <RdSwap size={19} color={rd.green} />,
      bg: "#d8efd9",
      onPress: () => router.push("/trades-history"),
    },
  ]
    // People, Premium and Saved are the person's own (their follow requests,
    // their subscription, their likes), so a shop leaves them out.
    .filter((t) => !acting || (t.key !== "people" && t.key !== "premium" && t.key !== "saved"));

  // The band's three counts, the shop's own in shop mode.
  const counts: [string, string][] = acting
    ? [
        ...(acting.leaves !== undefined ? [[acting.leaves.toLocaleString(), "points"] as [string, string]] : []),
        ...(shopProfile
          ? [
              [String(shopProfile.counts.completedTrades), shopProfile.counts.completedTrades === 1 ? "trade" : "trades"] as [string, string],
              [String(shopProfile.counts.followers), shopProfile.counts.followers === 1 ? "follower" : "followers"] as [string, string],
            ]
          : []),
      ]
    : profile
      ? [
          [profile.user.leaves.toLocaleString(), "points"],
          [String(profile.counts.completedTrades), profile.counts.completedTrades === 1 ? "trade" : "trades"],
          [String(profile.counts.followers), profile.counts.followers === 1 ? "follower" : "followers"],
        ]
      : [];
  const tier = tierLabel(profile?.reputation.tier);
  const others = shops.filter((o) => o.id !== acting?.id);
  // One switch fits beside See profile as a ticket; more than one become rows.
  const oneSwitch = acting ? "me" : others.length === 1 ? others[0] : null;

  // Round 2, version B (john, 3 Dec 2026): a green gingham band like Home,
  // tickets for your profile and your shop, the shortcuts as one taped white
  // card, and Settings and Help as two small cards.
  return (
    <View style={s.screen}>
      <PaperDots />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[s.content, { paddingBottom: 12 + dockSpace }]}
        onScroll={onDockScroll}
        scrollEventThrottle={16}
      >
        <View style={s.band}>
          <Gingham />
          <Sparkle size={16} style={{ position: "absolute", right: 22, top: 10 }} />
          <Sparkle size={11} style={{ position: "absolute", right: 30, top: 62 }} />
          <Sparkle size={11} style={{ position: "absolute", left: 74, top: 12 }} />
          <Tappable onPress={() => router.push("/(app)/me")} accessibilityRole="button" accessibilityLabel={acting ? `See ${acting.name}` : "See your profile"} style={s.bandTop}>
            <View style={s.bandFace}>
              {acting ? (
                <ShopMark shop={acting} size={56} />
              ) : (
                <RdFace uri={profile?.user.avatar ?? user?.image ?? null} name={name} size={56} bg="#cfe3c8" ink={rd.green} fontSize={24} />
              )}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.bandName} numberOfLines={1}>{acting ? acting.name : name}</Text>
              <View style={s.bandTagRow}>
                {!acting && premium ? <RdPremiumTag small /> : null}
                <Text style={s.bandSub} numberOfLines={1}>{acting ? "Your shop" : tier ? `${tier} trader` : "Your profile"}</Text>
              </View>
            </View>
          </Tappable>
          {counts.length > 0 ? (
            <View style={s.counts}>
              {counts.map(([n, label]) => (
                <View key={label} style={s.countBox}>
                  <Text style={s.countN}>{n}</Text>
                  <Text style={s.countL}>{label}</Text>
                </View>
              ))}
            </View>
          ) : null}
          <View style={s.stitch} />
          <Svg width="100%" height={26} viewBox="0 0 360 26" preserveAspectRatio="none" style={s.wave}>
            <Path d="M0 8 C60 24 120 24 190 12 C250 0 300 2 360 14 L360 26 L0 26 Z" fill={MINT} />
            <Path d="M0 15 C60 30 120 30 190 19 C250 8 300 10 360 21 L360 26 L0 26 Z" fill={PAPER} />
          </Svg>
        </View>

        <View style={s.tickets}>
          <Ticket label={acting ? "See shop" : "See profile"} onPress={() => router.push("/(app)/me")} height={46} style={{ flex: 1 }} textStyle={s.ticketText} />
          {oneSwitch ? (
            <Ticket
              label={oneSwitch === "me" ? "Switch to you" : "Switch to shop"}
              accessibilityLabel={oneSwitch === "me" ? `Switch to ${name}` : `Switch to ${oneSwitch.name}`}
              tone="white"
              busy={switching !== null}
              onPress={() => void switchTo(oneSwitch === "me" ? null : oneSwitch.id)}
              height={46}
              style={{ flex: 1 }}
              textStyle={s.ticketText}
            />
          ) : null}
        </View>
        {!oneSwitch ? others.map((shop) => (
          <SwitchRow
            key={shop.id}
            mark={<ShopMark shop={shop} size={36} square />}
            title={`Switch to ${shop.name}`}
            sub={`Your shop${shop.leaves !== undefined ? ` · ${shop.leaves.toLocaleString()} points` : ""}${shop.verified ? "" : shop.verificationStatus === "PENDING" ? " · in review" : ""}`}
            busy={switching === shop.id}
            disabled={switching !== null}
            onPress={() => void switchTo(shop.id)}
          />
        )) : null}

        {/* shortcuts: one taped card, a row each */}
        <View style={s.list}>
          <View style={s.tape} />
          {tiles.map((t, i) => (
            <Tappable key={t.key} onPress={t.onPress} accessibilityRole="button" accessibilityLabel={`${t.title}, ${t.sub}`} style={[s.row, i < tiles.length - 1 && s.rowLine]}>
              <View style={[s.sticker, { backgroundColor: t.bg }]}>{t.glyph}</View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.rowTitle}>{t.title}</Text>
                <Text style={s.rowSub} numberOfLines={1}>{t.sub}</Text>
              </View>
              {t.badge ? (
                <View style={s.countPill}>
                  <Text style={s.countText}>{t.badge > 99 ? "99+" : t.badge}</Text>
                </View>
              ) : null}
              <RdChevron size={16} color="#a59f90" />
            </Tappable>
          ))}
        </View>

        {/* settings and help */}
        <View style={s.small}>
          <Tappable onPress={() => router.push("/settings")} accessibilityRole="button" accessibilityLabel="Settings and privacy" style={s.smallCard}>
            <RdGear size={18} color={rd.ink} />
            <Text style={s.smallText}>Settings</Text>
          </Tappable>
          <Tappable onPress={replayTour} accessibilityRole="button" accessibilityLabel="Help and tour with Chiggy" style={s.smallCard}>
            <Image source={MASCOT.waveWebp} contentFit="contain" style={s.chiggy} accessibilityIgnoresInvertColors />
            <Text style={s.smallText}>Help</Text>
          </Tappable>
        </View>
        <Tappable onPress={confirmLogOut} accessibilityRole="button" style={s.logOutRow}>
          <RdLogout size={17} color="#a32d16" />
          <Text style={s.logOut}>Log out</Text>
        </Tappable>
      </ScrollView>
    </View>
  );
}

function SwitchRow({ mark, title, sub, busy, disabled, onPress }: { mark: React.ReactNode; title: string; sub: string; busy: boolean; disabled: boolean; onPress: () => void }) {
  return (
    <Tappable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled, busy }} style={s.switch}>
      {mark}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.switchTitle} numberOfLines={1}>{title}</Text>
        <Text style={s.switchSub} numberOfLines={1}>{sub}</Text>
      </View>
      {busy ? <ActivityIndicator color={rd.green} /> : null}
    </Tappable>
  );
}

/** A shop's logo, or its first letter on the boards' pale blue. */
function ShopMark({ shop, size, square = false }: { shop: ActingOrg; size: number; square?: boolean }) {
  const radius = square ? 10 : size / 2;
  if (shop.logoUrl) {
    return <Image source={{ uri: shop.logoUrl }} contentFit="cover" style={{ width: size, height: size, borderRadius: radius, backgroundColor: rd.control }} />;
  }
  return (
    <View style={{ width: size, height: size, borderRadius: radius, backgroundColor: "#d8e7f7", alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontFamily: rf.display, fontSize: Math.round(size * 0.42), color: rd.ink }}>{shop.name.trim().charAt(0).toUpperCase()}</Text>
    </View>
  );
}

const shadow = { shadowColor: "#503c14", shadowOpacity: 0.1, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 };

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PAPER },
  content: { flexGrow: 1, paddingHorizontal: 12, gap: 10 },
  band: { marginHorizontal: -12, paddingTop: 16, paddingHorizontal: 16, paddingBottom: 40, overflow: "hidden" },
  bandTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  bandFace: { borderRadius: 32, borderWidth: 3, borderColor: rd.white },
  bandName: { fontFamily: rf.display, fontSize: 20, color: rd.white },
  bandTagRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 3 },
  bandSub: { flexShrink: 1, fontFamily: rf.regular, fontSize: 12.5, color: "rgba(255,255,255,0.9)" },
  counts: { flexDirection: "row", gap: 8, marginTop: 14 },
  countBox: { flex: 1, alignItems: "center", paddingVertical: 7, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.12)" },
  countN: { fontFamily: rf.display, fontSize: 17, color: rd.white },
  countL: { fontFamily: rf.regular, fontSize: 11, color: "rgba(255,255,255,0.85)" },
  stitch: { position: "absolute", left: 10, right: 10, bottom: 28, borderTopWidth: 2, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.45)" },
  wave: { position: "absolute", left: 0, right: 0, bottom: 0 },
  tickets: { flexDirection: "row", gap: 10, marginTop: -4 },
  ticketText: { fontSize: 14.5 },
  switch: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 12, backgroundColor: rd.white, borderRadius: 14, ...shadow },
  switchTitle: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  switchSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  list: { marginTop: 8, backgroundColor: rd.white, borderRadius: 14, paddingHorizontal: 12, ...shadow },
  tape: { position: "absolute", top: -9, left: "50%", marginLeft: -30, width: 60, height: 18, backgroundColor: "rgba(240,190,40,0.85)", transform: [{ rotate: "-3deg" }], zIndex: 2 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  rowLine: { borderBottomWidth: 1.5, borderStyle: "dashed", borderBottomColor: "#ece3cf" },
  sticker: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: rd.white, shadowColor: "#000", shadowOpacity: 0.1, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  rowTitle: { fontFamily: rf.bold, fontSize: 14.5, color: rd.ink },
  rowSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  countPill: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: rd.red, alignItems: "center", justifyContent: "center" },
  countText: { fontFamily: rf.bold, fontSize: 11, color: rd.white },
  small: { flexDirection: "row", gap: 10 },
  smallCard: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 48, borderRadius: 12, backgroundColor: rd.white, ...shadow },
  smallText: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  chiggy: { width: 30, height: 30 },
  logOutRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 10 },
  logOut: { fontFamily: rf.bold, fontSize: 14, color: "#a32d16" },
});
