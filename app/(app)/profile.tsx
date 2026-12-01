import { useCallback, useState } from "react";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { fetchAchievements } from "../../src/api/achievements";
import { likedCountLabel, useLikedItems } from "../../src/api/liked";
import { getActingOrgId } from "../../src/api/org-context";
import { switchToOrganization, useOrganizations, type ActingOrg } from "../../src/api/organizations";
import { useProfileMe } from "../../src/api/profile";
import { useFollowRequests } from "../../src/api/follow-requests";
import { useNewFollowers } from "../../src/api/notifications";
import { CommunityIcon } from "../../src/components/icons";
import { useDockScroll, useDockSpace } from "../../src/lib/dock";
import { useQuests } from "../../src/api/quests";
import { useSession } from "../../src/auth/session";
import { showDialog } from "../../src/components/dialog";
import { RdChevron, RdGear, RdLogout, RdStarLine, RdSwap, RdTarget, RdTrophy } from "../../src/components/profile/glyphs";
import { RdFace, RdPremiumTag } from "../../src/components/profile/RdProfile";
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
 * You at the top (opens your profile), a row to switch into each of your
 * shops, six shortcut tiles that fill the screen, then Settings, the tour
 * and Log out at the bottom. It replaced the old account dropdown that sat
 * on the profile.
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
  const earned = catalogue.data?.achievements.filter((a) => a.unlocked).length ?? profile?.achievementCount ?? null;
  const total = catalogue.data?.achievements.length ?? null;
  const premium = hasPremiumAccess(profile?.reputation);
  const completed = profile?.counts.completedTrades ?? null;
  const savedCount = liked.isPending ? null : likedCountLabel(liked.items, !!liked.hasNextPage);

  const tiles: { key: string; title: string; sub: string; glyph: React.ReactNode; onPress: () => void }[] = [
    {
      key: "quests",
      title: "Quests",
      sub: questsLeft === null ? "Daily points" : questsLeft === 0 ? "All done today" : `${questsLeft} left today`,
      glyph: <RdTarget size={26} color={rd.green} />,
      onPress: () => router.push("/(app)/quests"),
    },
    {
      key: "premium",
      title: "Premium",
      sub: premium ? "Active · brackets 7 and up" : "Brackets 7 and up",
      glyph: <RdStarLine size={26} color="#b8901c" />,
      onPress: () => openPremium(router),
    },
    {
      key: "saved",
      title: "Saved",
      sub: savedCount === null ? "Listings you liked" : `${savedCount} ${savedCount === "1" ? "listing" : "listings"}`,
      glyph: <RdBookmark size={26} color="#7a3fb0" w={2} />,
      onPress: () => router.push("/activity"),
    },
    {
      key: "achievements",
      title: "Achievements",
      sub: earned === null ? "Your badges" : total ? `${earned} of ${total} earned` : `${earned} earned`,
      glyph: <RdTrophy size={26} color="#c0581c" />,
      onPress: () => router.push("/achievements"),
    },
    {
      key: "hubs",
      title: "Safe Hubs",
      sub: "Meetup places near you",
      glyph: <RdPin size={26} color="#1d5fa8" w={2} />,
      onPress: () => router.push("/hub-map"),
    },
    {
      key: "history",
      title: "Trade history",
      sub: completed === null ? "Finished trades" : `${completed} completed`,
      glyph: <RdSwap size={26} color={rd.green} />,
      onPress: () => router.push("/trades-history"),
    },
  ];

  return (
    <ScrollView
      style={s.screen}
      contentContainerStyle={[s.content, { paddingBottom: 12 + dockSpace }]}
      onScroll={onDockScroll}
      scrollEventThrottle={16}
    >

      {/* you, or the shop you are acting as */}
      <Tappable onPress={() => router.push("/(app)/me")} accessibilityRole="button" accessibilityLabel={acting ? `See ${acting.name}` : "See your profile"} style={[s.card, s.you]}>
        {acting ? (
          <ShopMark shop={acting} size={48} />
        ) : (
          <RdFace uri={profile?.user.avatar ?? user?.image ?? null} name={name} size={48} bg="#cfe3c8" ink={rd.green} fontSize={20} />
        )}
        <View style={s.youText}>
          <View style={s.youNameRow}>
            <Text style={s.youName} numberOfLines={1}>{acting ? acting.name : name}</Text>
            {!acting && premium ? <RdPremiumTag small /> : null}
          </View>
          <Text style={s.youSub} numberOfLines={1}>
            {acting
              ? `See your shop${acting.leaves !== undefined ? ` · ${acting.leaves.toLocaleString()} points` : ""}`
              : `See your profile${profile ? ` · ${profile.user.leaves.toLocaleString()} points` : ""}`}
          </Text>
        </View>
        <RdChevron size={20} color={rd.muted} />
      </Tappable>

      {/* People (30 Nov 2026): follow requests and connections. Its tab left
          the top row with the floating dock, so it is reached from here. */}
      {!acting ? (
        <Tappable
          onPress={() => router.push("/(app)/people")}
          accessibilityRole="button"
          accessibilityLabel={peopleCount > 0 ? `People, ${peopleCount} new` : "People"}
          style={[s.card, s.you]}
        >
          <View style={s.peopleIcon}>
            <CommunityIcon size={22} color={rd.green} stroke={2} />
          </View>
          <View style={s.youText}>
            <Text style={s.switchTitle}>People</Text>
            <Text style={s.switchSub} numberOfLines={1}>
              {[
                newFollowers > 0 ? `${newFollowers} new ${newFollowers === 1 ? "follower" : "followers"}` : null,
                requestCount > 0 ? `${requestCount} follow ${requestCount === 1 ? "request" : "requests"}` : null,
                profile ? `${profile.counts.followers} ${profile.counts.followers === 1 ? "follower" : "followers"}` : null,
                profile ? `${profile.counts.following} following` : null,
              ]
                .filter(Boolean)
                .join(" · ") || "Followers, following and requests"}
            </Text>
          </View>
          {peopleCount > 0 ? (
            <View style={s.countPill}>
              <Text style={s.countText}>{peopleCount > 99 ? "99+" : peopleCount}</Text>
            </View>
          ) : null}
          <RdChevron size={18} color={rd.muted} />
        </Tappable>
      ) : null}

      {/* switch identity */}
      {acting ? (
        <SwitchRow
          mark={<RdFace uri={profile?.user.avatar ?? user?.image ?? null} name={name} size={36} bg="#cfe3c8" ink={rd.green} fontSize={15} />}
          title={`Switch to ${name}`}
          sub={`Your personal profile${profile ? ` · ${profile.user.leaves.toLocaleString()} points` : ""}`}
          busy={switching === "me"}
          disabled={switching !== null}
          onPress={() => void switchTo(null)}
        />
      ) : null}
      {shops.filter((o) => o.id !== acting?.id).map((shop) => (
        <SwitchRow
          key={shop.id}
          mark={<ShopMark shop={shop} size={36} square />}
          title={`Switch to ${shop.name}`}
          sub={`Your shop${shop.leaves !== undefined ? ` · ${shop.leaves.toLocaleString()} points` : ""}${shop.verified ? "" : shop.verificationStatus === "PENDING" ? " · in review" : ""}`}
          busy={switching === shop.id}
          disabled={switching !== null}
          onPress={() => void switchTo(shop.id)}
        />
      ))}

      {/* shortcuts */}
      <View style={s.grid}>
        {tiles.map((t) => (
          <Tappable key={t.key} onPress={t.onPress} accessibilityRole="button" accessibilityLabel={`${t.title}, ${t.sub}`} style={[s.card, s.tile]}>
            {t.glyph}
            <Text style={s.tileTitle}>{t.title}</Text>
            <Text style={s.tileSub} numberOfLines={1}>{t.sub}</Text>
          </Tappable>
        ))}
      </View>

      {/* settings, help, log out */}
      <View style={[s.card, s.list]}>
        <Tappable onPress={() => router.push("/settings")} accessibilityRole="button" style={[s.row, s.rowLine]}>
          <View style={s.rowIcon}><RdGear size={18} color={rd.ink} /></View>
          <Text style={s.rowText}>Settings and privacy</Text>
          <RdChevron size={18} color={rd.muted} />
        </Tappable>
        <Tappable onPress={replayTour} accessibilityRole="button" style={[s.row, s.rowLine, s.rowChiggy]}>
          <Image source={MASCOT.waveWebp} contentFit="contain" style={s.chiggy} accessibilityLabel="Chiggy waving" />
          <Text style={s.rowText}>Help and tour with Chiggy</Text>
          <RdChevron size={18} color={rd.muted} />
        </Tappable>
        <Tappable onPress={confirmLogOut} accessibilityRole="button" style={s.row}>
          <View style={[s.rowIcon, { backgroundColor: "#fbe9e4" }]}><RdLogout size={18} color="#a32d16" /></View>
          <Text style={[s.rowText, s.logOut]}>Log out</Text>
        </Tappable>
      </View>
    </ScrollView>
  );
}

function SwitchRow({ mark, title, sub, busy, disabled, onPress }: { mark: React.ReactNode; title: string; sub: string; busy: boolean; disabled: boolean; onPress: () => void }) {
  return (
    <Tappable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled, busy }} style={[s.card, s.switch]}>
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

const shadow = { shadowColor: "#12140f", shadowOpacity: 0.08, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 };

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: rd.lineSoft },
  content: { flexGrow: 1, paddingTop: 10, paddingHorizontal: 12, paddingBottom: 12, gap: 8 },
  peopleIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: "#e7f3e9", alignItems: "center", justifyContent: "center" },
  countPill: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: rd.red, alignItems: "center", justifyContent: "center" },
  countText: { fontFamily: rf.bold, fontSize: 11, color: rd.white },
  card: { backgroundColor: rd.white, borderRadius: 14, ...shadow },
  you: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 12 },
  youText: { flex: 1, minWidth: 0, gap: 2 },
  youNameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  youName: { flexShrink: 1, fontFamily: rf.bold, fontSize: 16, color: rd.ink },
  youSub: { fontFamily: rf.regular, fontSize: 13, color: rd.muted },
  switch: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 12 },
  switchTitle: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  switchSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  grid: { flexGrow: 1, flexDirection: "row", flexWrap: "wrap", gap: 8, alignContent: "stretch" },
  tile: { width: "48.8%", flexGrow: 1, minHeight: 96, padding: 12, gap: 6, alignItems: "flex-start" },
  tileTitle: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  tileSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  list: { overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 11, paddingHorizontal: 14 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: rd.lineSoft },
  rowChiggy: { paddingVertical: 6, paddingLeft: 8 },
  rowIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: rd.control, alignItems: "center", justifyContent: "center" },
  chiggy: { width: 46, height: 46 },
  rowText: { flex: 1, fontFamily: rf.semi, fontSize: 15, color: rd.ink },
  logOut: { fontFamily: rf.bold, color: "#a32d16" },
});
