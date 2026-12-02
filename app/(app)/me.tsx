import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Animated, Easing, FlatList, Pressable, RefreshControl, Share, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useProfileMe, usePublicProfile } from "../../src/api/profile";
import { useProfileReviews, type ProfileReview } from "../../src/api/reviews";
import { useRefetchOnFocus } from "../../src/lib/refetch-on-focus";
import { useSession } from "../../src/auth/session";
import type { Item, ProfileMePayload } from "../../src/api/types";
import { bracketLabel, bracketOf as bracketOfValue } from "../../src/lib/brackets";
import { color, font, motion } from "../../src/theme/tokens";
import { orgLogoUrl, switchToOrganization, useOrganizations, type ActingOrg } from "../../src/api/organizations";
import { getActingOrgId } from "../../src/api/org-context";
import { LeafIcon, StoreIcon } from "../../src/components/icons";
import { ShopAbout, StorefrontEmpty } from "../../src/components/OrgStorefrontHeader";
import { hasPremiumAccess } from "../../src/lib/premium";
import { getApiBase } from "../../src/api/config";
import { fetchAchievements } from "../../src/api/achievements";
import { Tappable } from "../../src/components/Tappable";
import { NoticeDialog } from "../../src/components/NoticeDialog";
import { MascotEmptyState } from "../../src/components/MascotEmptyState";
import { sizedImage } from "../../src/media/image-url";
import { PremiumName } from "../../src/components/PremiumName";
import { useLikedItems, likedCountLabel } from "../../src/api/liked";
import { useActiveTrades } from "../../src/api/trades";
import { businessCategoryLabel } from "../../src/lib/business-category";
import { PAPER } from "../../src/components/paper-kit";
import { rd } from "../../src/theme/redesign";
import { SheetRow, SheetRows, SheetShell } from "../../src/components/sheet-ui";
import { joinedLabel, RdProfileBar, RdProfileHeader, RdReviewRow, RdReviewStrip, RdReviewSummary, RdShelf, type RdTile } from "../../src/components/profile/RdProfile";
import { bracketTag, offersPerItem, ownTileLabel, personChips, shopChips, starCounts, tierLabel } from "../../src/components/profile/profile-data";

/**
 * YOUR PROFILE (board 8, phase 5). Opened from the Menu tab's top card.
 *
 * Same layout as someone else's profile (board 7) so the two read as one kind
 * of page: the bar, a green cover with Chiggy, your photo with its camera
 * button, your counts and chips, "Post an item" and "Edit profile", your
 * badges, and Listings / Reviews / Saved.
 *
 * While acting as one of your shops this is the shop's page (board 7b with
 * the owner's buttons). Switching between you and your shops lives on the
 * Menu now. A shop-only account still lands on its shop here, as before.
 */
type MeTab = "listings" | "reviews" | "saved";

export default function ProfileScreen() {
  const router = useRouter();
  const { session } = useSession();
  const { data: profile, refetch, isError: profileError, isRefetching: profileRefetching, isPending: profileLoading } = useProfileMe();
  const [tab, setTab] = useState<MeTab>("listings");
  const [moreOpen, setMoreOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);

  // The shelf and the counts are written by other screens; refetch on focus.
  useRefetchOnFocus(refetch);

  const user = session?.user;
  const reviewQuery = useProfileReviews(user?.id, true);
  const liked = useLikedItems(tab === "saved");
  const trades = useActiveTrades();
  const catalogue = useQuery({ queryKey: ["achievements"], queryFn: fetchAchievements, staleTime: 30_000 });

  const shareProfile = useCallback(async () => {
    const profileUrl = `${getApiBase().replace(/\/+$/, "")}/profile/${encodeURIComponent(user?.id ?? "")}`;
    await Share.share({
      message: `${profile?.user.name ?? user?.name ?? "A Baylo trader"} on Baylo\n${profileUrl}`,
      title: "Share profile",
    });
  }, [profile?.user.name, user?.id, user?.name]);

  // ── WHICH IDENTITY ───────────────────────────────────────────────────────
  // getActingOrgId() is read per render, not mirrored into state: it is the
  // module variable the request layer reads on every call, so it is the one
  // source of truth (the 403 handler clears it on a revoked membership).
  const qc = useQueryClient();
  const { data: orgsData, isLoading: orgsLoading } = useOrganizations();
  const [, setContextTick] = useState(0);
  const [pickingShop, setPickingShop] = useState(false);
  const actingOrgId = getActingOrgId();
  const actingOrg = actingOrgId ? orgsData?.data.organizations.find((o) => o.id === actingOrgId) : undefined;

  // Somebody who has never listed, offered or traded as themselves and owns a
  // shop gets the shop here (hasPersonalActivity, decided by the server). Not
  // permanent: the first personal listing brings the personal profile back.
  const shops = (orgsData?.data.organizations ?? []).filter((o) => !!o.orgUserId);
  const shopOnly = profile?.hasPersonalActivity === false && shops.length > 0;
  const actingShop = actingOrg?.orgUserId ? actingOrg : undefined;
  const shownShop = actingShop ?? (shops.length === 1 ? shops[0] : undefined);

  // Showing a shop also ACTS AS it, so Post lists on the shop. Every cache was
  // fetched as somebody, so a switch drops them all (see register-shop.tsx).
  const selectShop = useCallback(async (organizationId: string | null) => {
    setPickingShop(false);
    if (organizationId !== getActingOrgId()) {
      await switchToOrganization(organizationId);
      await qc.invalidateQueries();
    }
    setContextTick((t) => t + 1);
  }, [qc]);

  // One shop and no context yet (a fresh sign-in clears it): adopt the shop,
  // once per mount, so a deliberate "Switch to myself" is not undone.
  const adoptShopId = shopOnly && !actingShop && shops.length === 1 ? shops[0].id : null;
  const adoptedOnce = useRef(false);
  useEffect(() => {
    if (!adoptShopId || adoptedOnce.current) return;
    adoptedOnce.current = true;
    void selectShop(adoptShopId);
  }, [adoptShopId, selectShop]);

  const back = () => router.navigate("/(app)/profile");

  if (profileLoading) return <ProfileSkeleton dark={false} />;
  if (orgsLoading) {
    return <View style={[s.screen, s.centred]}><ActivityIndicator color={rd.green} /></View>;
  }
  if (shopOnly) {
    if (pickingShop || !shownShop) {
      return <ShopPicker dark={false} shops={shops} activeId={actingShop?.id ?? null} onPick={(id) => void selectShop(id)} />;
    }
    return <ShopView key={shownShop.orgUserId} orgUserId={shownShop.orgUserId!} onBack={back} onSwitchShop={shops.length > 1 ? () => setPickingShop(true) : undefined} />;
  }
  if (actingShop) {
    return <ShopView key={actingShop.orgUserId} orgUserId={actingShop.orgUserId!} onBack={back} />;
  }
  if (profileError && !profile) {
    return (
      <View style={[s.screen, s.centred]}>
        <MascotEmptyState
          pose="worry"
          title="Couldn't load your profile"
          message="Check your connection and try again."
          action={{ label: "Try again", onPress: () => void refetch() }}
        />
      </View>
    );
  }

  // ── THE SHELF ────────────────────────────────────────────────────────────
  // Live and waiting first, then what was traded, then expired food.
  const items = profile?.items ?? [];
  const isHistory = (i: Item) => i.status === "TRADED" || i.status === "OWNED";
  const isExpired = (i: Item) => i.status === "EXPIRED";
  const live = items.filter((i) => !isHistory(i) && !isExpired(i));
  const shelf = [...live, ...items.filter(isHistory), ...items.filter(isExpired)];
  const offers = offersPerItem(trades.data?.offers);
  const openOwn = (item: Item) => router.push({
    pathname: item.status === "AVAILABLE" || item.status === "IN_TRADE" ? "/post-view" : shelfLabel(item) && item.status !== "OWNED" ? "/listing-review" : "/item",
    params: { id: item.id },
  });
  const tiles: RdTile[] = (showAll ? shelf : shelf.slice(0, 6)).map((item) => ({
    key: item.id,
    uri: item.images[0] ?? null,
    title: item.title,
    ...ownTileLabel(item, offers.get(item.id) ?? 0),
    onPress: () => openOwn(item),
  }));

  const name = profile?.user.name ?? user?.name ?? "You";
  const idVerified = profile?.idVerification?.verified ?? false;
  const earned = catalogue.data?.achievements.filter((a) => a.unlocked).length ?? profile?.achievementCount ?? 0;
  const total = catalogue.data?.achievements.length ?? null;
  const reviews = reviewQuery.reviews;
  const rows: ProfileReview[] = tab === "reviews" ? reviews : [];

  const header = (
    <>
      <RdProfileBar
        onBack={back}
        backLabel="Back to Menu"
        buttons={[
          { kind: "search", label: "Search your listings", onPress: () => router.push("/my-listings") },
          { kind: "settings", label: "Settings", onPress: () => router.push("/settings") },
          { kind: "share", label: "Share your profile", onPress: () => void shareProfile() },
        ]}
      />
      <RdProfileHeader
        cover={{ uri: profile?.user.coverUrl ?? null, bg: rd.green, chiggy: true, onEdit: () => router.push("/edit-profile") }}
        avatar={{ uri: profile?.user.avatar ?? user?.image ?? null, name, bg: "#cfe3c8", ink: rd.green, onEdit: () => router.push("/edit-profile") }}
        name={name}
        verified={idVerified}
        premium={hasPremiumAccess(profile?.reputation)}
        stats={{
          trades: profile?.counts.completedTrades ?? 0,
          rating: profile?.user.rating ?? null,
          followers: profile?.counts.followers ?? 0,
          onFollowers: () => user?.id && router.push({ pathname: "/connections", params: { userId: user.id, kind: "followers" } }),
          following: profile?.counts.following ?? 0,
          onFollowing: () => user?.id && router.push({ pathname: "/connections", params: { userId: user.id, kind: "following" } }),
        }}
        ribbon={tierLabel(profile?.reputation.tier ?? null)}
        since={profile?.user.createdAt ? joinedLabel(profile.user.createdAt) : null}
        bio={profile?.user.bio?.trim() || null}
        chips={personChips({ idVerified, tier: profile?.reputation.tier ?? null, location: profile?.user.location ?? null })}
        actions={{
          left: { label: "Post an item", filled: true, onPress: () => router.push("/post-item") },
          right: { label: "Edit profile", onPress: () => router.push("/edit-profile") },
          moreLabel: "More: share, your activity",
          onMore: () => setMoreOpen(true),
        }}
        badges={{
          title: "Your badges",
          titleMeta: total ? `${earned} of ${total} earned` : `${earned} earned`,
          action: "Edit",
          list: profile?.displayedAchievements ?? [],
          onPress: () => router.push("/achievements"),
        }}
        tabs={{
          items: [{ key: "listings", label: "Listings" }, { key: "reviews", label: "Reviews" }, { key: "saved", label: "Saved" }],
          active: tab,
          onChange: (k) => setTab(k as MeTab),
        }}
      />
      {tab === "listings" ? (
        <>
          <RdShelf
            title={`Your listings · ${live.filter((i) => !isExpired(i)).length}`}
            action="Manage"
            onAction={() => router.push("/my-listings")}
            tiles={tiles}
            empty={<MascotEmptyState pose="box" size={96} title="Your listings show here" message="Post something you don't use any more." action={{ label: "Post an item", onPress: () => router.push("/post-item") }} />}
          />
          {shelf.length > 6 ? (
            <Tappable onPress={() => setShowAll((v) => !v)} accessibilityRole="button" style={s.moreTiles}>
              <Text style={s.moreTilesText}>{showAll ? "See less" : `See all ${shelf.length}`}</Text>
            </Tappable>
          ) : null}
          <RdReviewStrip
            rating={profile?.user.rating ?? null}
            total={profile?.counts.reviews ?? reviews.length}
            reviews={reviews}
            onSeeAll={() => router.push({ pathname: "/profile-reviews", params: { id: user?.id ?? "", name } })}
            onReviewer={(id) => router.push({ pathname: "/user", params: { id } })}
            tagCounts={profile?.counts.reviewTags}
          />
        </>
      ) : tab === "reviews" ? (
        reviews.length > 0 ? <RdReviewSummary average={profile?.user.rating ?? 0} total={profile?.counts.reviews ?? reviews.length} counts={starCounts(reviews, profile?.counts.stars)} tags={profile?.counts.reviewTags} /> : null
      ) : (
        <RdShelf
          title={`Saved · ${likedCountLabel(liked.items, !!liked.hasNextPage)}`}
          tiles={liked.items.map((item) => ({ key: item.id, uri: item.images[0] ?? null, title: item.title, label: bracketTag(item.valueLeaves), onPress: () => router.push({ pathname: "/item", params: { id: item.id } }) }))}
          empty={liked.isPending ? <ActivityIndicator color={rd.green} style={s.footer} /> : <MascotEmptyState pose="search" size={96} title="Nothing saved yet" message="Tap the heart on a listing to keep it here." />}
        />
      )}
    </>
  );

  return (
    <View style={s.screenWhite}>
      <FlatList<ProfileReview>
        style={s.screenWhite}
        data={rows}
        keyExtractor={(r) => r.id}
        ListHeaderComponent={header}
        renderItem={({ item: r }) => (
          <RdReviewRow review={r} onReviewer={() => router.push({ pathname: "/user", params: { id: r.reviewer.id } })} onItem={r.item ? () => router.push({ pathname: "/item", params: { id: r.item!.id } }) : undefined} />
        )}
        onEndReached={() => {
          if (tab === "reviews" && reviewQuery.hasNextPage && !reviewQuery.isFetchingNextPage) void reviewQuery.fetchNextPage();
          if (tab === "saved" && liked.hasNextPage && !liked.isFetchingNextPage) void liked.fetchNextPage();
        }}
        onEndReachedThreshold={0.6}
        refreshControl={<RefreshControl refreshing={tab === "reviews" ? reviewQuery.isRefetching : tab === "saved" ? liked.isRefetching : profileRefetching} onRefresh={() => { if (tab === "reviews") void reviewQuery.refetch(); else if (tab === "saved") void liked.refetch(); else { void refetch(); void reviewQuery.refetch(); } }} tintColor={rd.green} />}
        ListEmptyComponent={tab === "reviews"
          ? reviewQuery.isLoadingError
            ? <ReviewLoadError dark={false} onRetry={() => void reviewQuery.refetch()} />
            : reviewQuery.isPending ? <ActivityIndicator color={rd.green} style={s.footer} />
            : <MascotEmptyState pose="search" size={96} title="No reviews yet" message="Reviews appear here after your first completed trade." />
          : null}
        ListFooterComponent={<View style={{ height: 32 }}>{tab === "reviews" && reviewQuery.isFetchingNextPage ? <ActivityIndicator color={rd.green} /> : null}</View>}
      />
      {moreOpen ? (
        <SheetShell title="Your profile" onClose={() => setMoreOpen(false)}>
          <SheetRows>
            <SheetRow label="Share your profile" onPress={() => { setMoreOpen(false); void shareProfile(); }} />
            <SheetRow label="Your activity" onPress={() => { setMoreOpen(false); router.push("/activity"); }} />
            <SheetRow label="Followers and following" onPress={() => { setMoreOpen(false); if (user?.id) router.push({ pathname: "/connections", params: { userId: user.id, kind: "followers" } }); }} />
          </SheetRows>
        </SheetShell>
      ) : null}
    </View>
  );
}

export function ProfileSkeleton({ dark }: { dark: boolean }) {
  const pulse = useRef(new Animated.Value(1)).current;
  const [reduceMotion, setReduceMotion] = useState(true);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active) setReduceMotion(enabled);
    });
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      pulse.setValue(1);
      return;
    }

    pulse.setValue(0);
    const half = motion.skeletonPulseMs / 2;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: half,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: half,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduceMotion]);

  const opacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [motion.skeletonFrom, motion.skeletonTo],
  });

  return (
    <View
      style={[s.screen, { backgroundColor: dark ? darkColors.surface : color.surface }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={s.skeletonHeader}>
        <SkeletonBlock opacity={opacity} style={s.skeletonAvatar} />
        <View style={s.skeletonStats}>
          {[0, 1, 2].map((index) => (
            <View key={index} style={s.skeletonStat}>
              <SkeletonBlock opacity={opacity} style={s.skeletonStatValue} />
              <SkeletonBlock opacity={opacity} style={s.skeletonStatLabel} soft />
            </View>
          ))}
        </View>
        <SkeletonBlock opacity={opacity} style={s.skeletonName} />
        <View style={s.skeletonActions}>
          <SkeletonBlock opacity={opacity} style={s.skeletonButton} />
          <SkeletonBlock opacity={opacity} style={s.skeletonButton} />
        </View>
      </View>
      <View style={s.skeletonTabs}>
        <SkeletonBlock opacity={opacity} style={s.skeletonTab} />
        <SkeletonBlock opacity={opacity} style={s.skeletonTab} />
      </View>
      {[0, 1].map((row) => (
        <View key={row} style={s.gridRow}>
          {[0, 1, 2].map((column) => (
            <SkeletonBlock key={column} opacity={opacity} style={s.skeletonTile} />
          ))}
        </View>
      ))}
    </View>
  );
}

function SkeletonBlock({
  opacity,
  style,
  soft = false,
}: {
  opacity: Animated.AnimatedInterpolation<number>;
  style: ViewStyle;
  soft?: boolean;
}) {
  return <Animated.View style={[s.skeletonBlock, style, { backgroundColor: soft ? color.skeletonSoft : color.skeleton, opacity }]} />;
}

/**
 * "You're acting as <shop>". On a personal profile it is the way into the
 * storefront; on a shop-only account's storefront it switches between shops.
 */
function ShopPicker({ dark, shops, activeId, onPick }: { dark: boolean; shops: ActingOrg[]; activeId: string | null; onPick: (organizationId: string) => void }) {
  const palette = dark ? darkColors : lightColors;
  return (
    <View style={s.screen}>
      <Text style={[s.pickerTitle, { color: palette.ink }]}>Your shops</Text>
      <Text style={[s.pickerSub, { color: palette.muted }]}>Choose the shop to open. New listings and offers are made as the shop you choose.</Text>
      {shops.map((shop) => {
        const logo = orgLogoUrl(shop.logoUrl);
        const active = shop.id === activeId;
        return (
          <Pressable key={shop.id} onPress={() => onPick(shop.id)} style={[s.shopCard, { backgroundColor: palette.control }]} accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={`Open ${shop.name}`}>
            {logo ? <Image source={{ uri: sizedImage(logo, "thumb") }} contentFit="cover" style={s.shopLogo} /> : <View style={[s.shopLogo, s.shopLogoFallback]}><StoreIcon size={20} stroke={1.6} color={color.forest} /></View>}
            <View style={s.shopText}>
              <Text style={[s.shopName, { color: palette.ink }]} numberOfLines={1}>{shop.name}</Text>
              <Text style={[s.shopEyebrow, { color: palette.muted }]}>{"Owner"}{active ? " · Acting as" : ""}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={palette.muted} />
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * The storefront, as the Profile tab of a shop-only account.
 *
 * The same pieces the public /user screen draws for an organisation, minus the
 * back row, because here it is a tab rather than a pushed screen. A member
 * never sees Follow or Message (OrgStorefrontHeader swaps them for Edit and
 * Share), so those two handlers are inert.
 */
/**
 * YOUR SHOP'S PAGE (board 7b with the owner's buttons): what visitors see,
 * with "Post an item" and "Edit shop" where they have Follow and Message.
 */
function ShopView({ orgUserId, onBack, onSwitchShop }: { orgUserId: string; onBack: () => void; onSwitchShop?: () => void }) {
  const router = useRouter();
  const [tab, setTab] = useState<"listings" | "reviews" | "about">("listings");
  const [showAll, setShowAll] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const { data, isPending, isError, refetch, isRefetching } = usePublicProfile(orgUserId);
  const reviewQuery = useProfileReviews(orgUserId, true);
  const trades = useActiveTrades();
  useRefetchOnFocus(refetch);

  if (isPending) return <View style={[s.screenWhite, s.centred]}><ActivityIndicator color={rd.green} /></View>;
  const org = data?.user.org;
  if (isError || !data || !org) {
    return (
      <View style={[s.screenWhite, s.centred]}>
        <MascotEmptyState pose="worry" title="Your shop could not be loaded" message="Check your connection and try again." action={{ label: "Try again", onPress: () => void refetch() }} />
      </View>
    );
  }

  const shareShop = () => void Share.share({ message: `${org.name} on Baylo\n${getApiBase().replace(/\/+$/, "")}/profile/${encodeURIComponent(data.user.id)}`, title: "Share shop" });
  const editShop = () => router.push({ pathname: "/edit-org", params: { id: org.id, userId: data.user.id } });
  const canPost = getActingOrgId() === org.id;
  const offers = offersPerItem(trades.data?.offers);
  const live = data.items.filter((i) => i.status !== "TRADED" && i.status !== "OWNED" && i.status !== "EXPIRED");
  const shelf = [...live, ...data.items.filter((i) => !live.includes(i))];
  const tiles: RdTile[] = (showAll ? shelf : shelf.slice(0, 6)).map((item) => ({
    key: item.id,
    uri: item.images[0] ?? null,
    title: item.title,
    ...ownTileLabel(item, offers.get(item.id) ?? 0),
    onPress: () => router.push({ pathname: item.status === "AVAILABLE" || item.status === "IN_TRADE" ? "/post-view" : shelfLabel(item) ? "/listing-review" : "/item", params: { id: item.id } }),
  }));
  const reviews = reviewQuery.reviews;
  const rows: ProfileReview[] = tab === "reviews" ? reviews : [];
  const description = org.description?.trim();

  const header = (
    <>
      <RdProfileBar
        onBack={onBack}
        backLabel="Back to Menu"
        buttons={[
          { kind: "search", label: "Search your listings", onPress: () => router.push("/my-listings") },
          { kind: "settings", label: "Settings", onPress: () => router.push("/settings") },
          { kind: "share", label: "Share your shop", onPress: shareShop },
        ]}
      />
      <RdProfileHeader
        cover={{ uri: org.bannerUrl ?? null, bg: "#2d3a2f", onEdit: editShop }}
        avatar={{ uri: org.logoUrl, name: org.name, bg: "#f4efe4", ink: "#2d3a2f", letters: 2, onEdit: editShop }}
        name={org.name}
        verified={org.verified}
        premium={data.user.premium === true}
        stats={{
          trades: org.completedTrades ?? data.counts.completedTrades,
          rating: data.user.rating,
          followers: data.counts.followers,
          onFollowers: () => router.push({ pathname: "/connections", params: { userId: data.user.id, kind: "followers" } }),
          following: data.counts.following,
          onFollowing: () => router.push({ pathname: "/connections", params: { userId: data.user.id, kind: "following" } }),
        }}
        since={joinedLabel(data.user.createdAt)}
        verifiedNote="This shop is verified"
        bio={`Business · ${description || businessCategoryLabel(org.businessCategory)}`}
        chips={shopChips(org, data.user.location)}
        actions={{
          left: canPost ? { label: "Post an item", filled: true, onPress: () => router.push("/post-item") } : { label: "Share shop", onPress: shareShop },
          right: { label: "Edit shop", filled: !canPost, onPress: editShop },
          moreLabel: "More: share, switch shop",
          onMore: () => setMoreOpen(true),
        }}
        tabs={{
          items: [{ key: "listings", label: "Listings" }, { key: "reviews", label: "Reviews" }, { key: "about", label: "About" }],
          active: tab,
          onChange: (k) => setTab(k as typeof tab),
        }}
      />
      {tab === "listings" ? (
        <>
          <RdShelf
            title={`Your listings · ${live.length}`}
            action="Manage"
            onAction={() => router.push("/my-listings")}
            tiles={tiles}
            empty={<StorefrontEmpty dark={false} title="No listings yet" body={canPost ? "Tap Post an item to add your first one." : "Listings posted as this shop appear here."} pose="box" />}
          />
          {shelf.length > 6 ? (
            <Tappable onPress={() => setShowAll((v) => !v)} accessibilityRole="button" style={s.moreTiles}>
              <Text style={s.moreTilesText}>{showAll ? "See less" : `See all ${shelf.length}`}</Text>
            </Tappable>
          ) : null}
          <RdReviewStrip
            rating={data.user.rating}
            total={data.counts.reviews}
            reviews={reviews}
            onSeeAll={() => router.push({ pathname: "/profile-reviews", params: { id: data.user.id, name: org.name } })}
            onReviewer={(id) => router.push({ pathname: "/user", params: { id } })}
            tagCounts={data.counts.reviewTags}
          />
        </>
      ) : tab === "reviews" ? (
        reviews.length > 0 ? <RdReviewSummary average={data.user.rating} total={data.counts.reviews} counts={starCounts(reviews, data.counts.stars)} tags={data.counts.reviewTags} /> : null
      ) : (
        <ShopAbout dark={false} org={org} location={data.user.location} completedTrades={org.completedTrades ?? data.counts.completedTrades} />
      )}
    </>
  );

  return (
    <View style={s.screenWhite}>
      <FlatList<ProfileReview>
        style={s.screenWhite}
        data={rows}
        keyExtractor={(r) => r.id}
        ListHeaderComponent={header}
        renderItem={({ item: r }) => <RdReviewRow review={r} onReviewer={() => router.push({ pathname: "/user", params: { id: r.reviewer.id } })} />}
        onEndReached={() => { if (tab === "reviews" && reviewQuery.hasNextPage && !reviewQuery.isFetchingNextPage) void reviewQuery.fetchNextPage(); }}
        onEndReachedThreshold={0.6}
        refreshControl={<RefreshControl refreshing={tab === "reviews" ? reviewQuery.isRefetching : isRefetching} onRefresh={() => { void refetch(); void reviewQuery.refetch(); }} tintColor={rd.green} />}
        ListEmptyComponent={tab === "reviews"
          ? reviewQuery.isLoadingError
            ? <ReviewLoadError dark={false} onRetry={() => void reviewQuery.refetch()} />
            : <StorefrontEmpty dark={false} title="No reviews yet" body="Reviews appear here after your first completed trade." pose="search" />
          : null}
        ListFooterComponent={<View style={{ height: 32 }} />}
      />
      {moreOpen ? (
        <SheetShell title={org.name} onClose={() => setMoreOpen(false)}>
          <SheetRows>
            <SheetRow label="Share your shop" onPress={() => { setMoreOpen(false); shareShop(); }} />
            {onSwitchShop ? <SheetRow label="Switch shop" onPress={() => { setMoreOpen(false); onSwitchShop(); }} /> : null}
          </SheetRows>
        </SheetShell>
      ) : null}
    </View>
  );
}

type DisplayedAchievements = ProfileMePayload["displayedAchievements"];

export type ShelfTab = "posts" | "traded" | "reviews" | "about";

/** Your own profile passes `counts.traded` and gets a third tab, Traded. */
export function ProfileTabs({ dark, active, onChange, counts, about = false }: { dark: boolean; active: ShelfTab; onChange: (tab: ShelfTab) => void; counts?: { posts: number; reviews: number; traded?: number }; /** A shop's "About" tab. */ about?: boolean }) {
  const palette = dark ? darkColors : lightColors;
  // Words with counts (4 Nov 2026): "Listings 5   Reviews 2", underlined.
  const tab = (key: ShelfTab, label: string, count: number | undefined) => {
    const on = active === key;
    return (
      <Pressable onPress={() => onChange(key)} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: on }} style={[s.tab, { borderBottomColor: on ? palette.ink : "transparent" }]}>
        <Text style={[s.tabText, { color: on ? palette.ink : palette.secondary, fontFamily: on ? font.sansBold : font.sansMedium }]}>
          {label}
          {count !== undefined ? <Text style={[s.tabCount, { color: palette.muted }]}>{`  ${count}`}</Text> : null}
        </Text>
      </Pressable>
    );
  };
  return (
    <View style={[s.tabs, { borderBottomColor: palette.border }]}>
      {tab("posts", "Listings", counts?.posts)}
      {counts?.traded !== undefined ? tab("traded", "Traded", counts.traded) : null}
      {tab("reviews", "Reviews", counts?.reviews)}
      {about ? tab("about", "About", undefined) : null}
    </View>
  );
}

/**
 * `hideTier` is for an organisation's storefront. Orgs do not climb the trust
 * ladder, so the server's trustTier is null for one, and the fallback below
 * would label a sari-sari store "New Trader".
 */
export function ReviewSummary({ dark, summary, hideTier = false, loadError = false, onRetry }: { dark: boolean; summary: { averageRating: number; totalReviews: number; trustTier: string | null } | null; hideTier?: boolean; loadError?: boolean; onRetry?: () => void }) {
  const palette = dark ? darkColors : lightColors;
  if (loadError) return <ReviewLoadError dark={dark} onRetry={onRetry} />;
  if (!summary) return <View style={s.summaryLoading}><ActivityIndicator color={palette.green} /></View>;
  const tier = summary.trustTier ?? "New Trader";
  return (
    <View style={[s.summary, { backgroundColor: palette.control }]}>
      <Text style={[s.summaryValue, { color: palette.ink }]}>{summary.averageRating > 0 ? summary.averageRating.toFixed(1) : "–"}</Text>
      <View style={s.summaryText}>
        <RatingStars dark={dark} rating={Math.round(summary.averageRating)} size={16} />
        <Text style={[s.summaryLabel, { color: palette.secondary }]}>
          {summary.totalReviews} {summary.totalReviews === 1 ? "review" : "reviews"}
          {hideTier ? "" : ` · ${tier.toLowerCase().replace(/^./, (c) => c.toUpperCase())}`}
        </Text>
      </View>
    </View>
  );
}

export function ReviewLoadError({ dark, onRetry }: { dark: boolean; onRetry?: () => void }) {
  const palette = dark ? darkColors : lightColors;
  return (
    <View style={{ alignItems: "center", paddingHorizontal: 20, paddingVertical: 16, gap: 8 }}>
      <Text style={[s.empty, { color: palette.secondary }]}>Could not load reviews.</Text>
      {onRetry ? (
        <Pressable onPress={onRetry} accessibilityRole="button">
          <Text style={[s.shopLink, { color: palette.green }]}>Try again</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function ReviewRow({ dark, review, onReviewer, onItem }: { dark: boolean; review: import("../../src/api/reviews").ProfileReview; onReviewer: () => void; onItem: () => void }) {
  const palette = dark ? darkColors : lightColors;
  const date = new Date(review.createdAt);
  const when = Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("en-PH", { day: "numeric", month: "short", year: "numeric" });
  return (
    <View style={[s.reviewRow, { borderColor: palette.divider, backgroundColor: palette.surface }]}>
      <Pressable onPress={onReviewer} style={s.reviewIdentity} accessibilityRole="button" accessibilityLabel={`View ${review.reviewer.name}'s profile`}>
        <ReviewAvatar uri={review.reviewer.avatar} name={review.reviewer.name} dark={dark} />
        <View style={s.reviewIdentityText}>
          <PremiumName premium={review.reviewer.premium} style={[s.reviewName, { color: palette.ink }]}>{review.reviewer.name}</PremiumName>
          <View style={s.reviewMetaRow}>
            <RatingStars dark={dark} rating={review.rating} />
            {when ? <Text style={[s.reviewDate, { color: palette.muted }]}>{when}</Text> : null}
          </View>
        </View>
      </Pressable>
      {review.comment ? <Text style={[s.reviewComment, { color: palette.ink }]}>{review.comment}</Text> : null}
      {review.item ? <Pressable onPress={onItem} style={[s.reviewItem, { backgroundColor: palette.control }]} accessibilityRole="button" accessibilityLabel={`Open ${review.item.title}`}>
        {review.item.image ? <Image source={{ uri: sizedImage(review.item.image, "thumb") }} contentFit="cover" style={s.reviewItemImage} /> : <View style={[s.reviewItemImage, s.noImage]}><Ionicons name="image-outline" size={16} color={palette.muted} /></View>}
        <View style={s.reviewItemText}>
          <Text style={[s.reviewItemMeta, { color: palette.muted }]}>Traded</Text>
          <Text style={[s.reviewItemTitle, { color: palette.ink }]} numberOfLines={1}>{review.item.title}</Text>
        </View>
        <Text style={[s.reviewItemMeta, { color: palette.secondary, marginRight: 10 }]}>{review.item.bracket === null ? "Unvalued" : bracketLabel(review.item.bracket)}</Text>
      </Pressable> : null}
    </View>
  );
}

function ReviewAvatar({ uri, name, dark }: { uri: string | null; name: string; dark: boolean }) {
  const palette = dark ? darkColors : lightColors;
  return uri
    ? <Image source={{ uri: sizedImage(uri, "thumb") }} contentFit="cover" style={s.reviewAvatar} />
    : <View style={[s.reviewAvatar, s.reviewAvatarFallback, { backgroundColor: palette.control }]}><Text style={[s.reviewAvatarText, { color: palette.green }]}>{name.trim().charAt(0).toUpperCase() || "?"}</Text></View>;
}

function RatingStars({ dark, rating, size = 13 }: { dark: boolean; rating: number; size?: number }) {
  const palette = dark ? darkColors : lightColors;
  return <View style={s.stars}>{[1, 2, 3, 4, 5].map((star) => <Ionicons key={star} name="star" size={size} color={star <= rating ? "#e2a400" : palette.divider} />)}</View>;
}


/**
 * A tile the owner has a decision on says so. Until 18 Sep 2026 a listing
 * hidden by a moderator looked like every other tile here and answered
 * "Item not found" when tapped; one parked for a value review was not on the
 * shelf at all. The label is the whole difference, and tapping a labelled tile
 * opens the review screen (what happened, what to do) rather than the item.
 */
export function shelfLabel(item: Item): string | null {
  if (item.hiddenByModerator) return "Hidden by a moderator";
  if (item.status === "PENDING_REVIEW") return "Waiting for review";
  if (item.status === "VALUE_REJECTED") return "Value not approved";
  if (item.status === "IN_TRADE") return "In trade";
  if (item.status === "EXPIRED") return "Expired";
  if (item.status === "TRADED") return "Traded away";
  if (item.status === "OWNED") return "Got in a trade";
  return null;
}

/** One shelf tile. (The owner's Boost pill and Featured pill went with Featured boosts in schema v2.) */
/**
 * `own` (default true: your own shelf) decides the value line. The exact Leaf
 * figure is the OWNER's; everyone else sees the bracket only, the same rule
 * GridTile and the item page follow. Someone else's profile and your Liked
 * list pass `own={false}` (7 Nov 2026: they showed "200 · Bracket 2").
 */
export function ProfileTile({ dark, item, onPress, footer, own = true }: { dark: boolean; item: Item; onPress: () => void; footer?: React.ReactNode; own?: boolean }) {
  const palette = dark ? darkColors : lightColors;
  const label = shelfLabel(item);
  const inTrade = item.status === "IN_TRADE";
  const bracket = item.valueLeaves !== null ? bracketLabel(bracketOfValue(item.valueLeaves)) : null;
  return <Pressable onPress={onPress} style={s.tile} accessibilityRole="button" accessibilityLabel={label ? `${item.title} — ${label}` : `Open ${item.title}`}>
    <View style={[s.tilePhoto, { backgroundColor: palette.control }, inTrade && s.dimmed]}>
      {item.images[0] ? <Image source={{ uri: sizedImage(item.images[0], "card") }} contentFit="cover" style={s.tileImage} /> : <View style={s.noImage}><Ionicons name="image-outline" size={24} color={palette.muted} /></View>}
      {label ? <View style={s.statusPill}><Text style={s.statusText} numberOfLines={1}>{label}</Text></View> : null}
    </View>
    <Text style={[s.tileTitle, { color: palette.ink }]} numberOfLines={1}>{item.title}</Text>
    {item.valueLeaves !== null ? (
      <View style={s.tileValueRow} accessibilityLabel={own ? `${item.valueLeaves} Leaves, ${bracket}` : `${bracket}`}>
        <LeafIcon size={13} stroke={2} color={palette.green} />
        {own ? (
          <Text style={[s.tileValue, { color: palette.ink }]} numberOfLines={1}>
            {item.valueLeaves}
            <Text style={{ color: palette.secondary }}>{`  ·  ${bracket}`}</Text>
          </Text>
        ) : (
          <Text style={[s.tileValue, { color: palette.ink }]} numberOfLines={1}>{bracket}</Text>
        )}
      </View>
    ) : null}
    {footer}
  </Pressable>;
}

/** The server's achievement `icon` keys, drawn with Ionicons. Unknown keys get a trophy. */
const badgeIcons: Record<string, keyof typeof Ionicons.glyphMap> = {
  check: "shield-checkmark-outline",
  id: "id-card-outline",
  list: "list-outline",
  swap: "swap-horizontal-outline",
};

/**
 * The highlights row.
 *
 * ── ONLY THE PICKED BADGES APPEAR ────────────────────────────────
 *
 * The user picks up to four badges on the achievements screen, and the row
 * renders exactly those -- one pick shows one badge, four show four. There are
 * no empty placeholder slots. `displayedAchievements` is already only the
 * selected rows, in order (see profile/me), so there is nothing to filter here;
 * the slice(0, 4) is a belt-and-braces cap matching the server's.
 *
 * A badge with `imageUrl` shows its art inside the circle; without one it falls
 * back to the Ionicon for its `icon` key. The dashed "More" is a NAVIGATION
 * button that opens the achievements screen, shown only while the user still
 * has room on the shelf, so a full shelf is not cluttered with an invitation to
 * add more.
 *
 * ── TAPPING AN EARNED BADGE ──────────────────────────────────────
 *
 * `displayedAchievements` only carries id/name/icon/imageUrl -- enough to draw
 * the circle, not to explain it. Rather than widen that payload, a tap reuses
 * the SAME ["achievements"] query the Achievements screen runs, so the popup
 * is instant from cache for anyone who opened that screen this session, and
 * costs one request on tap (never on load) for anyone who has not.
 *
 * That list is the whole catalogue, so a badge on SOMEONE ELSE's profile
 * (user.tsx, `own={false}`) resolves too. Its `unlockedAt` is the VIEWER's,
 * though, so the "Earned" date is only shown on your own profile.
 */
const SHELF_CAP = 4;

export function Badges({ dark, achievements, showMore = true, own = true, onMore }: { dark: boolean; achievements: DisplayedAchievements; showMore?: boolean; own?: boolean; onMore: () => void }) {
  const palette = dark ? darkColors : lightColors;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const detail = useQuery({
    queryKey: ["achievements"],
    queryFn: fetchAchievements,
    staleTime: 30_000,
    enabled: selectedId !== null,
  });
  const selected = detail.data?.achievements.find((a) => a.id === selectedId) ?? null;
  // Until the catalogue answers, the popup still opens with what the circle
  // already knows, so a tap is never met with nothing.
  const tapped = achievements.find((a) => a.id === selectedId) ?? null;
  const dialogBadge = selected ?? tapped;
  const dialogBody = selected
    ? own && selected.unlockedAt
      ? `${selected.description}\n\nEarned ${new Date(selected.unlockedAt).toLocaleDateString()}`
      : selected.description
    : detail.isError
      ? "Could not load this badge's details."
      : "Loading…";
  const shown = achievements.slice(0, SHELF_CAP);
  const hasRoom = showMore && shown.length < SHELF_CAP;
  const data: { key: string; icon: keyof typeof Ionicons.glyphMap; imageUrl: string | null; label: string; more?: boolean }[] = [
    ...shown.map((a) => ({ key: a.id, icon: badgeIcons[a.icon] ?? "trophy-outline", imageUrl: a.imageUrl, label: a.name })),
    ...(hasRoom ? [{ key: "more", icon: "add-outline" as const, imageUrl: null, label: "More", more: true }] : []),
  ];
  return (
    <View style={s.badges}>
      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        data={data}
        keyExtractor={(item) => item.key}
        contentContainerStyle={s.badgesContent}
        renderItem={({ item }) => (
          <Pressable
            onPress={item.more ? onMore : () => setSelectedId(item.key)}
            accessibilityRole="button"
            accessibilityLabel={item.more ? "More achievements" : `${item.label}, view details`}
            style={s.badgeItem}
          >
            <View style={[s.badgeCircle, { backgroundColor: palette.surface, borderColor: item.more ? palette.muted : palette.green }, item.more && s.moreBadge]}>
              {item.more ? (
                <Ionicons name={item.icon} size={24} color={palette.muted} />
              ) : (
                <View style={[s.badgeInner, { backgroundColor: palette.surface }]}>
                  {item.imageUrl ? <Image source={{ uri: sizedImage(item.imageUrl, "thumb") }} contentFit="cover" style={s.badgeArt} /> : <Ionicons name={item.icon} size={24} color={palette.green} />}
                </View>
              )}
            </View>
            <Text style={[s.badgeLabel, { color: palette.muted }]} numberOfLines={2} ellipsizeMode="tail">{shortBadgeLabel(item.label)}</Text>
          </Pressable>
        )}
      />
      {dialogBadge ? (
        <NoticeDialog
          visible
          title={dialogBadge.name}
          body={dialogBody}
          icon={
            dialogBadge.imageUrl ? (
              <Image source={{ uri: sizedImage(dialogBadge.imageUrl, "thumb") }} contentFit="cover" style={s.badgeDialogArt} />
            ) : (
              <Ionicons name={badgeIcons[dialogBadge.icon] ?? "trophy-outline"} size={24} color={color.green} />
            )
          }
          // The badge itself is the hero, never the duck (owner's call, 4 Nov
          // 2026). The celebrate pose stays only for its entrance bounce.
          hero={
            dialogBadge.imageUrl ? (
              <Image source={{ uri: sizedImage(dialogBadge.imageUrl, "card") }} contentFit="cover" style={StyleSheet.absoluteFill} />
            ) : undefined
          }
          pose={own && !!selected?.unlockedAt ? "celebrate" : undefined}
          onDismiss={() => setSelectedId(null)}
        />
      ) : null}
    </View>
  );
}

function shortBadgeLabel(label: string): string {
  return label.replace(/^Trusted Trader$/, "Trusted").replace(/^First Offer$/, "First offer");
}

/** The same fallback-to-initial avatar FeedCard uses, at the size this screen wants. */
export function Avatar({ uri, name }: { uri: string | null; name: string }) {
  if (uri) {
    return (
      <Image
        source={{ uri: sizedImage(uri, "thumb") }}
        contentFit="cover"
        style={s.avatar}
      />
    );
  }
  return (
    <View style={s.avatarFallback}>
      <Text style={s.avatarText}>
        {name.trim().charAt(0).toUpperCase() || "?"}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  screenWhite: { flex: 1, backgroundColor: PAPER },
  moreTiles: { alignSelf: "center", paddingVertical: 10, paddingHorizontal: 16, marginTop: 4 },
  moreTilesText: { fontFamily: font.sansSemi, fontSize: 14, color: rd.green },
  skeletonHeader: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },
  skeletonAvatar: { width: 76, height: 76, borderRadius: 38 },
  skeletonStats: { position: "absolute", left: 112, right: 12, top: 20, flexDirection: "row", justifyContent: "space-evenly" },
  skeletonStat: { alignItems: "center" },
  skeletonStatValue: { width: 28, height: 18, borderRadius: 4 },
  skeletonStatLabel: { width: 42, height: 10, borderRadius: 4, marginTop: 6 },
  skeletonName: { width: 140, height: 16, borderRadius: 4, marginTop: 10 },
  skeletonActions: { flexDirection: "row", gap: 8, marginTop: 8 },
  skeletonButton: { flex: 1, height: 44, borderRadius: 8 },
  skeletonTabs: { height: 45, flexDirection: "row", alignItems: "center", borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: color.divider },
  skeletonTab: { flex: 1, height: 20, marginHorizontal: 48, borderRadius: 4 },
  skeletonTile: { flexGrow: 1, flexBasis: 0, minWidth: 0, aspectRatio: 1 },
  skeletonBlock: { backgroundColor: color.skeleton },
  header: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },
  centred: { alignItems: "center", justifyContent: "center" },
  retry: { alignSelf: "center", minHeight: 44, justifyContent: "center", paddingHorizontal: 16 },
  pickerTitle: { fontFamily: font.sansSemi, fontSize: 18, marginHorizontal: 16, marginTop: 16 },
  pickerSub: { fontFamily: font.sans, fontSize: 13, lineHeight: 18, marginHorizontal: 16, marginTop: 4, marginBottom: 4 },
  shopCard: { flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 16, marginTop: 8, padding: 10, borderRadius: 10, minHeight: 56 },
  shopLogo: { width: 36, height: 36, borderRadius: 8 },
  shopLogoFallback: { alignItems: "center", justifyContent: "center", backgroundColor: color.greenWash },
  shopText: { flex: 1, minWidth: 0 },
  shopEyebrow: { fontFamily: font.sans, fontSize: 11 },
  switchCard: { marginHorizontal: 16, marginTop: 10, marginBottom: 4, padding: 14, borderRadius: 18, gap: 12 },
  switchHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  switchLogo: { width: 46, height: 46, borderRadius: 13 },
  switchLogoFallback: { alignItems: "center", justifyContent: "center" },
  switchText: { flex: 1, minWidth: 0, gap: 2 },
  switchEyebrow: { fontFamily: font.sans, fontSize: 12 },
  switchName: { fontFamily: font.displaySemi, fontSize: 17 },
  switchChip: { height: 24, paddingHorizontal: 10, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  switchChipText: { fontFamily: font.sansSemi, fontSize: 11 },
  switchNote: { fontFamily: font.sans, fontSize: 13, lineHeight: 18 },
  switchButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, height: 46, borderRadius: 23 },
  switchButtonText: { fontFamily: font.sansSemi, fontSize: 15 },
  shopName: { fontFamily: font.sansSemi, fontSize: 14, marginTop: 1 },
  shopLink: { fontFamily: font.sansSemi, fontSize: 13 },
  identityRow: { flexDirection: "row", alignItems: "center" },
  avatar: { width: 76, height: 76, borderRadius: 38 },
  badgeHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: -4 },
  badgeHeadText: { fontSize: 13, fontWeight: "600" },
  badgeEdit: { fontSize: 14, fontWeight: "600", color: color.forest },
  finish: { borderRadius: 16, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 6 },
  finishHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingBottom: 4 },
  finishTitle: { fontSize: 15, fontWeight: "700" },
  finishCount: { fontSize: 13, fontWeight: "600", color: color.forest },
  finishRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  finishMark: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: color.dashed, alignItems: "center", justifyContent: "center" },
  finishMarkDone: { backgroundColor: color.forest, borderColor: color.forest },
  finishLabel: { fontSize: 14, fontWeight: "500" },
  finishSub: { fontSize: 12, color: color.inkSecondary },
  avatarFallback: { width: 76, height: 76, borderRadius: 38, alignItems: "center", justifyContent: "center", backgroundColor: color.green },
  avatarText: { color: color.onGreen, fontFamily: font.sansBold, fontSize: 26 },
  stats: { flex: 1, flexDirection: "row", justifyContent: "space-evenly", marginLeft: 20 },
  stat: { alignItems: "center", minWidth: 58 },
  statValue: { fontFamily: font.sansSemi, fontSize: 18 },
  statLabel: { fontFamily: font.sans, fontSize: 12, marginTop: 4 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 8 },
  name: { fontFamily: font.sansSemi, fontSize: 15, maxWidth: "75%" },
  tier: { alignSelf: "flex-start", borderRadius: 4, paddingVertical: 2, paddingHorizontal: 6, marginTop: 6 },
  tierText: { fontFamily: font.sansSemi, fontSize: 11 },
  bio: { fontFamily: font.sans, fontSize: 14, lineHeight: 20, marginTop: 6 },
  actions: { flexDirection: "row", gap: 8, marginTop: 8 },
  actionButton: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 8 },
  actionText: { fontFamily: font.sansSemi, fontSize: 14 },
  badges: { marginTop: 8, marginHorizontal: -16 },
  badgesContent: { paddingHorizontal: 16, gap: 18 },
  badgeItem: { width: 76, alignItems: "center" },
  badgeCircle: { width: 64, height: 64, borderRadius: 32, borderWidth: 2, padding: 3, alignItems: "center", justifyContent: "center" },
  badgeInner: { width: "100%", height: "100%", borderRadius: 28, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  badgeArt: { width: "100%", height: "100%" },
  badgeDialogArt: { width: "100%", height: "100%", borderRadius: 24 },
  moreBadge: { borderStyle: "dashed", borderWidth: 1, padding: 0 },
  badgeLabel: { width: 76, fontFamily: font.sans, fontSize: 11, lineHeight: 14, marginTop: 4, textAlign: "center" },
  tabs: { marginTop: 14, paddingHorizontal: 20, flexDirection: "row", gap: 22, borderBottomWidth: 1 },
  tab: { height: 42, justifyContent: "center", borderBottomWidth: 2, marginBottom: -1 },
  tabText: { fontSize: 15 },
  tabCount: { fontFamily: font.sansSemi, fontSize: 15 },
  tabUnderline: { position: "absolute", bottom: -StyleSheet.hairlineWidth, width: 24, height: 2 },
  summary: { flexDirection: "row", alignItems: "center", gap: 14, marginHorizontal: 16, marginTop: 14, marginBottom: 6, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 16 },
  summaryLoading: { height: 64, alignItems: "center", justifyContent: "center" },
  summaryValue: { fontFamily: font.displayBold, fontSize: 34, lineHeight: 38 },
  summaryLabel: { fontFamily: font.sans, fontSize: 13 },
  summaryText: { flex: 1, minWidth: 0, gap: 4 },
  reviewRow: { marginHorizontal: 16, marginTop: 10, padding: 14, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth },
  reviewIdentity: { flexDirection: "row", alignItems: "center" },
  reviewAvatar: { width: 36, height: 36, borderRadius: 18 },
  reviewAvatarFallback: { alignItems: "center", justifyContent: "center" },
  reviewAvatarText: { fontFamily: font.sansBold, fontSize: 15 },
  reviewMetaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 3 },
  reviewIdentityText: { flex: 1, minWidth: 0, marginLeft: 10 },
  reviewName: { fontFamily: font.sansSemi, fontSize: 14 },
  stars: { flexDirection: "row", gap: 2, marginTop: 3 },
  reviewDate: { fontFamily: font.sans, fontSize: 12 },
  reviewComment: { fontFamily: font.sans, fontSize: 14, lineHeight: 20, marginTop: 10 },
  reviewItem: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12, borderRadius: 12, overflow: "hidden" },
  reviewItemImage: { width: 44, height: 44 },
  reviewItemText: { flex: 1, minWidth: 0 },
  reviewItemTitle: { fontFamily: font.sansSemi, fontSize: 13 },
  reviewItemMeta: { fontFamily: font.sans, fontSize: 11 },
  footer: { paddingVertical: 18 },
  gridRow: { width: "100%", flexDirection: "row", gap: 12, paddingHorizontal: 20, marginTop: 12 },
  tile: { flexGrow: 0, flexBasis: "48%", width: "48%", minWidth: 0, gap: 6 },
  tilePhoto: { aspectRatio: 1, borderRadius: 14, overflow: "hidden" },
  tileTitle: { fontFamily: font.sansSemi, fontSize: 14 },
  relist: { alignSelf: "flex-start", marginTop: 2, height: 32, paddingHorizontal: 16, borderRadius: 16, backgroundColor: color.green, justifyContent: "center" },
  relistText: { fontFamily: font.sansBold, fontSize: 13, color: color.onGreen },
  tileValueRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: -2 },
  tileValue: { flexShrink: 1, fontFamily: font.sansSemi, fontSize: 12 },
  tileContent: { flex: 1 },
  tileImage: { width: "100%", height: "100%" },
  noImage: { flex: 1, alignItems: "center", justifyContent: "center" },
  dimmed: { opacity: 0.55 },
  statusPill: { position: "absolute", top: 6, left: 6, maxWidth: "88%", backgroundColor: "rgba(0,0,0,0.62)", borderRadius: 4, paddingHorizontal: 6, paddingVertical: 3 },
  statusText: { color: "#FFFFFF", fontFamily: font.sansSemi, fontSize: 11 },
  leavesPill: { position: "absolute", bottom: 6, left: 6, flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: "rgba(0,0,0,0.6)", borderRadius: 10, paddingHorizontal: 6, paddingVertical: 3 },
  leavesText: { color: "#FFFFFF", fontFamily: font.sansSemi, fontSize: 10 },
  empty: { color: color.inkMuted, fontFamily: font.sans, fontSize: 14, textAlign: "center", paddingVertical: 48 },
});

const lightColors = { surface: color.surface, control: color.control, ink: color.ink, secondary: color.inkSecondary, muted: color.inkMuted, divider: color.divider, border: color.controlLine, green: color.green };
const darkColors = { surface: "#171A17", control: "#252A25", ink: "#F4F5F0", secondary: "#B6BDB3", muted: "#929B91", divider: "#343A34", border: "#596159", green: "#72D681" };
