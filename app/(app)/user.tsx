import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, Share, StyleSheet, TextInput, View } from "react-native";
import { useColorScheme } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";

import { followButtonLabel, useFollow, usePublicProfile, useUnfollow } from "../../src/api/profile";
import { ApiError } from "../../src/api/client";
import { useBlockUser, useReport } from "../../src/api/item";
import { useSession } from "../../src/auth/session";
import { useProfileReviews, type ProfileReview } from "../../src/api/reviews";
import { ProfileSkeleton, ReviewLoadError, type ShelfTab } from "./me";
import { BlockIcon, FlagIcon } from "../../src/components/icons";
import { MascotEmptyState } from "../../src/components/MascotEmptyState";
import { ShopAbout, StorefrontEmpty, useStorefrontKeyboard } from "../../src/components/OrgStorefrontHeader";
import { getApiBase } from "../../src/api/config";
import { ReportSheet } from "../../src/components/ReportSheet";
import { SheetRow, SheetRows, SheetShell } from "../../src/components/sheet-ui";
import { showDialog } from "../../src/components/dialog";
import { businessCategoryLabel } from "../../src/lib/business-category";
import { PAPER } from "../../src/components/paper-kit";
import { rd, rf } from "../../src/theme/redesign";
import { RdClose, RdSearch } from "../../src/components/market/glyphs";
import { Tappable } from "../../src/components/Tappable";
import { joinedLabel, RdPersonAbout, RdProfileBar, RdProfileHeader, RdReviewRow, RdReviewStrip, RdReviewSummary, RdShelf, type RdTile } from "../../src/components/profile/RdProfile";
import { bracketTag, personChips, shopChips, starCounts, tierLabel } from "../../src/components/profile/profile-data";
import { color, dark as darkTokens, font, icon, space } from "../../src/theme/tokens";


export default function UserProfileScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { session } = useSession();
  const isOwnProfile = !!id && id === session?.user.id;
  const { data, isPending, isError, error, refetch, isRefetching } = usePublicProfile(isOwnProfile ? undefined : id);
  const follow = useFollow();
  const unfollow = useUnfollow();
  const block = useBlockUser();
  const report = useReport();
  const dark = useColorScheme() === "dark";
  const palette = dark ? darkColors : lightColors;
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<ShelfTab>("posts");
  const [actionsOpen, setActionsOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  /** "Search this profile" (design gap, 30 Nov 2026): null = bar closed. */
  const [query, setQuery] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [acted, setActed] = useState<"reported" | null>(null);
  const reviewQuery = useProfileReviews(isOwnProfile ? undefined : id, true);
  // The storefront's invite field needs both: see useStorefrontKeyboard.
  const list = useRef<FlatList<ProfileReview>>(null);
  const { imeInset } = useStorefrontKeyboard();

  useEffect(() => {
    if (isOwnProfile) router.replace("/(app)/me");
  }, [isOwnProfile, router]);

  const onRefresh = useCallback(() => {
    if (tab === "reviews") void reviewQuery.refetch();
    else void refetch();
  }, [refetch, reviewQuery, tab]);

  if (isOwnProfile) return null;

  if (isPending) return <View style={[s.screen, { backgroundColor: PAPER }]}><RdProfileBar onBack={() => router.back()} buttons={[]} /><ProfileSkeleton dark={false} /></View>;
  if (isError || !data) {
    const unavailable = error instanceof ApiError && (error.status === 403 || error.status === 404);
    const canRetry = isError && !unavailable;
    return (
      <View style={[s.screen, { backgroundColor: PAPER }]}>
        <RdProfileBar onBack={() => router.back()} buttons={[]} />
        <MascotEmptyState
          pose="worry"
          title={canRetry ? "Couldn't load this profile" : "Profile unavailable"}
          message={canRetry ? "Check your connection and try again." : "This trader profile is unavailable."}
          action={canRetry ? { label: "Try again", onPress: () => void refetch() } : undefined}
        />
      </View>
    );
  }

  const status = data.follow.status;
  /** Non-null exactly when this profile is an organisation. See the header block. */
  const org = data.user.org;
  const busy = follow.isPending || unfollow.isPending;

  function toggleFollow() {
    if (!data || busy || status === "PENDING") return;
    if (status === "ACCEPTED") unfollow.mutate({ userId: data.user.id });
    else follow.mutate({ userId: data.user.id });
  }

  const openMessage = () => router.push({ pathname: "/messages/thread", params: { partner: data.user.id, partnerName: data.user.name, partnerAvatar: data.user.avatar ?? "" } });
  const onBlock = () => {
    showDialog(
      `Block ${data.user.name}?`,
      "You will not see each other's listings and neither of you can message the other. " +
        "Trades already in progress are not cancelled — a block cannot undo a handover " +
        "that has already happened.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Block",
          style: "destructive",
          onPress: () =>
            block.mutate(data.user.id, {
              onSuccess: () => {
                setActionsOpen(false);
                setActed(null);
                router.back();
              },
              onError: (error) => {
                setActionsOpen(false);
                showDialog(
                  "Could not block",
                  error instanceof ApiError ? error.message : "Something went wrong.",
                );
              },
            }),
        },
      ],
    );
  };
  const onPickReportReason = (category: string) => {
    report.mutate(
      { targetType: "user", targetId: data.user.id, category },
      {
        onSuccess: () => {
          setReportOpen(false);
          setActed("reported");
          showDialog(
            "Thanks — that is with a moderator",
            "They review every report and will let you know the outcome.",
          );
        },
        onError: (error) => {
          setReportOpen(false);
          showDialog(
            error instanceof ApiError && error.code === "CONFLICT"
              ? "Already reported"
              : "Could not send that report",
            error instanceof ApiError ? error.message : "Something went wrong. Please try again.",
          );
        },
      },
    );
  };

  /*
    ONE LAYOUT FOR A PERSON AND A SHOP (boards 7 and 7b, phase 5): cover,
    big centred avatar or logo, counts, chips, Follow and Message, then pill
    tabs. A shop gets its banner and logo, its DTI chips and an About tab of
    shop facts; a person gets their badges.
  */
  const shareProfile = () => void Share.share({
    message: `${org?.name ?? data.user.name} on Baylo\n${getApiBase().replace(/\/+$/, "")}/profile/${encodeURIComponent(data.user.id)}`,
    title: org ? "Share shop" : "Share profile",
  });
  const available = data.items.filter((item) => item.status === "AVAILABLE");
  const fullShelf = org ? data.items : available.length > 0 ? available : data.items;
  // Searching looks through everything this profile has listed, not only the
  // first six, and matches the title, category and description.
  const needle = query?.trim().toLowerCase() ?? "";
  const shelf = needle
    ? data.items.filter((item) =>
        [item.title, item.categoryLabel, item.description].some((t) => t?.toLowerCase().includes(needle)),
      )
    : fullShelf;
  const tiles: RdTile[] = (showAll || needle ? shelf : shelf.slice(0, 6)).map((item) => ({
    key: item.id,
    uri: item.images[0] ?? null,
    title: item.title,
    label: item.status === "AVAILABLE" ? bracketTag(item.valueLeaves) : item.status === "IN_TRADE" ? "In a trade" : bracketTag(item.valueLeaves),
    onPress: () => router.push({ pathname: "/post-view", params: { id: item.id } }),
  }));
  const reviews = reviewQuery.reviews;
  const first = data.user.name.split(/\s+/)[0] ?? data.user.name;
  const followLabel = busy ? "Updating..." : followButtonLabel(status, data.follow.followsYou);

  const header = (
    <>
      <RdProfileBar
        onBack={() => router.back()}
        buttons={[
          { kind: "search", label: "Search this profile", onPress: () => { setTab("posts"); setQuery((q) => (q === null ? "" : null)); } },
          { kind: "more", label: "More: report, block", onPress: () => setActionsOpen(true) },
          { kind: "share", label: org ? "Share shop" : "Share profile", onPress: shareProfile },
        ]}
      />
      <RdProfileHeader
        cover={org ? { uri: org.bannerUrl ?? null, bg: "#2d3a2f" } : { uri: data?.user.coverUrl ?? null, bg: rd.green, chiggy: true }}
        avatar={org
          ? { uri: org.logoUrl, name: org.name, bg: "#f4efe4", ink: "#2d3a2f", letters: 2 }
          : { uri: data.user.avatar, name: data.user.name }}
        name={org?.name ?? data.user.name}
        verified={org ? org.verified : data.user.idVerified === true}
        verifiedNote={org ? "This shop is verified" : undefined}
        premium={data.user.premium === true}
        stats={{
          trades: org ? org.completedTrades ?? data.counts.completedTrades : data.counts.completedTrades,
          rating: data.user.rating,
          followers: data.counts.followers,
          // Their own page (john, 30 Nov 2026, design 2 and 3), not a list in here.
          onFollowers: () => router.push({ pathname: "/connections", params: { userId: data.user.id, kind: "followers" } }),
          following: data.counts.following,
          onFollowing: () => router.push({ pathname: "/connections", params: { userId: data.user.id, kind: "following" } }),
        }}
        ribbon={org ? null : tierLabel(data.user.trustTier)}
        since={joinedLabel(data.user.createdAt)}
        lastSeenAt={data.user.lastSeenAt ?? null}
        bio={org
          ? `Business · ${org.description?.trim() || businessCategoryLabel(org.businessCategory)}`
          : data.user.bio?.trim() || null}
        chips={org
          ? shopChips(org, data.user.location)
          : personChips({ idVerified: data.user.idVerified === true, tier: data.user.trustTier, location: data.user.location })}
        actions={{
          left: { label: followLabel, onPress: toggleFollow, disabled: busy || status === "PENDING" },
          right: { label: "Message", filled: true, onPress: openMessage },
          moreLabel: "Rate or report",
          onMore: () => setActionsOpen(true),
        }}
        badges={org ? null : {
          title: "Badges",
          action: data.counts.achievements !== undefined ? `${data.counts.achievements} earned` : `${data.displayedAchievements.length} on show`,
          list: data.displayedAchievements,
        }}
        tabs={{
          items: [{ key: "posts", label: "Listings" }, { key: "reviews", label: "Reviews" }, { key: "about", label: "About" }],
          active: tab,
          onChange: (k) => setTab(k as ShelfTab),
        }}
      />
      {tab === "posts" ? (
        <>
          {query !== null ? (
            <View style={s.searchBar}>
              <RdSearch size={18} color={rd.muted} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                autoFocus
                placeholder={`Search ${org?.name ?? first}'s listings`}
                placeholderTextColor="#8a8f85"
                returnKeyType="search"
                style={s.searchInput}
              />
              <Tappable onPress={() => setQuery(null)} accessibilityRole="button" accessibilityLabel="Close search" hitSlop={10}>
                <RdClose size={18} color={rd.muted} />
              </Tappable>
            </View>
          ) : null}
          <RdShelf
            title={needle ? `${shelf.length} ${shelf.length === 1 ? "match" : "matches"} for "${query?.trim()}"` : `Trading now · ${available.length}`}
            action={!needle && shelf.length > 6 ? (showAll ? "See less" : "See all") : undefined}
            onAction={() => setShowAll((v) => !v)}
            tiles={tiles}
            empty={needle
              ? <MascotEmptyState pose="search" size={96} title="No matches" message="Try another word, or close the search to see everything." />
              : org
              ? <StorefrontEmpty dark={false} title="No listings yet" body="This shop hasn't listed anything yet." pose="box" />
              : <MascotEmptyState pose="box" size={96} title="Nothing listed yet" message={`Follow ${first} to see new listings in your feed when they post.`} />}
          />
          <RdReviewStrip
            rating={data.user.rating}
            total={data.counts.reviews}
            reviews={reviews}
            onSeeAll={() => router.push({ pathname: "/profile-reviews", params: { id: data.user.id, name: org?.name ?? data.user.name } })}
            onReviewer={(rid) => router.push({ pathname: "/user", params: { id: rid } })}
            tagCounts={data.counts.reviewTags}
          />
        </>
      ) : tab === "reviews" ? (
        reviews.length > 0 ? <RdReviewSummary average={data.user.rating} total={data.counts.reviews} counts={starCounts(reviews, data.counts.stars)} tags={data.counts.reviewTags} /> : null
      ) : org ? (
        <ShopAbout dark={false} org={org} location={data.user.location} completedTrades={org.completedTrades ?? data.counts.completedTrades} />
      ) : (
        <RdPersonAbout
          bio={data.user.bio}
          rows={[
            ...(data.user.location?.trim() ? [["Lives in", data.user.location.trim()] as [string, string]] : []),
            ["On Baylo since", joinedLabel(data.user.createdAt)],
            ["Trades completed", String(data.counts.completedTrades)],
            ["Rating", data.counts.reviews > 0 ? `${data.user.rating.toFixed(1)} from ${data.counts.reviews} ${data.counts.reviews === 1 ? "review" : "reviews"}` : "No reviews yet"],
            ["Following", `${data.counts.following}`],
            ["Where trades happen", "At Safe Hubs, like every Baylo trade"],
          ]}
        />
      )}
    </>
  );

  return <>
  <FlatList<ProfileReview>
    ref={list}
    style={[s.screen, { backgroundColor: PAPER, marginBottom: imeInset }]}
    keyboardShouldPersistTaps="handled"
    data={tab === "reviews" ? reviews : []}
    keyExtractor={(r) => r.id}
    ListHeaderComponent={header}
    renderItem={({ item: r }) => <RdReviewRow review={r} onReviewer={() => router.push({ pathname: "/user", params: { id: r.reviewer.id } })} onItem={r.item ? () => router.push({ pathname: "/item", params: { id: r.item!.id } }) : undefined} />}
    onEndReached={() => { if (tab === "reviews" && reviewQuery.hasNextPage && !reviewQuery.isFetchingNextPage) void reviewQuery.fetchNextPage(); }}
    onEndReachedThreshold={0.6}
    refreshControl={<RefreshControl refreshing={tab === "reviews" ? reviewQuery.isRefetching : isRefetching} onRefresh={onRefresh} tintColor={rd.green} />}
    ListFooterComponent={<View style={{ height: insets.bottom + 32 }}>{tab === "reviews" && reviewQuery.isFetchingNextPage ? <ActivityIndicator color={rd.green} /> : null}</View>}
    ListEmptyComponent={tab !== "reviews" ? null
      : reviewQuery.isLoadingError ? <ReviewLoadError dark={false} onRetry={() => void reviewQuery.refetch()} />
      : reviewQuery.isPending ? <ActivityIndicator color={rd.green} style={{ marginTop: 24 }} />
      : <MascotEmptyState pose="search" size={96} title="No reviews yet" message="Reviews appear here after a completed trade." />}
  />
    {actionsOpen ? (
      <SheetShell
        title={data.user.name}
        onClose={() => setActionsOpen(false)}
        busy={block.isPending || report.isPending}
        colors={{ surface: palette.surface, ink: palette.ink, inkSecondary: palette.secondary, divider: palette.divider, controlLine: palette.border }}
      >
        <SheetRows>
          <SheetRow
            glyph={<FlagIcon size={icon.menuRow.size} stroke={icon.menuRow.stroke} color={palette.secondary} />}
            label={acted === "reported" ? "Reported — a moderator will review it" : "Report"}
            disabled={acted === "reported" || report.isPending}
            colors={{ ink: palette.ink, urgent: color.urgent }}
            onPress={() => {
              setActionsOpen(false);
              setReportOpen(true);
            }}
          />
          <SheetRow
            glyph={<BlockIcon size={icon.menuRow.size} stroke={icon.menuRow.stroke} color={color.urgent} />}
            label="Block"
            destructive
            disabled={block.isPending}
            colors={{ ink: palette.ink, urgent: color.urgent }}
            onPress={onBlock}
          />
        </SheetRows>
      </SheetShell>
    ) : null}
    {reportOpen ? (
      <ReportSheet
        target="user"
        targetName={data.user.name}
        busy={report.isPending}
        onPick={onPickReportReason}
        onClose={() => setReportOpen(false)}
      />
    ) : null}
  </>;
}

const s = StyleSheet.create({
  searchBar: { flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: 16, marginTop: 12, paddingHorizontal: 12, height: 42, borderRadius: 12, borderWidth: 2, borderStyle: "dashed", borderColor: "#e0d3b8", backgroundColor: "#fffdf6" },
  searchInput: { flex: 1, fontFamily: rf.regular, fontSize: 15, color: rd.ink, paddingVertical: 0 },
  badgeLine: { flexDirection: "row", alignItems: "center", gap: 8 },
  badgeLineThumb: { width: 40, height: 40, borderRadius: 10, overflow: "hidden", backgroundColor: "#DDE7EE" },
  badgeLineText: { flex: 1, fontSize: 13 },
  screen: { flex: 1 }, top: { flexDirection: "row", alignItems: "center", borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: space.screenXTight }, back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" }, backPressed: { opacity: 0.6 }, headerTitleRow: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }, headerTitle: { flexShrink: 1, textAlign: "center", fontFamily: font.displaySemi, fontSize: 18 }, headerSpacer: { width: 44 }, spinner: { marginTop: 40 }, empty: { textAlign: "center", paddingVertical: 48 }, header: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 }, identityRow: { flexDirection: "row", alignItems: "center" }, stats: { flex: 1, flexDirection: "row", justifyContent: "space-evenly", marginLeft: 20 }, stat: { alignItems: "center", minWidth: 58, minHeight: 44, justifyContent: "center" }, statValue: { fontFamily: font.sansSemi, fontSize: 18 }, statLabel: { fontFamily: font.sans, fontSize: 12, marginTop: 4 }, tier: { alignSelf: "flex-start", borderRadius: 4, paddingVertical: 2, paddingHorizontal: 6, marginTop: 6 }, tierText: { fontFamily: font.sansSemi, fontSize: 11 }, bio: { fontFamily: font.sans, fontSize: 14, lineHeight: 20, marginTop: 6 }, actions: { flexDirection: "row", gap: 8, marginTop: 8 }, actionButton: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 8, borderWidth: 1, borderColor: "transparent" }, menuButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 8, borderWidth: 1 }, followButton: { backgroundColor: color.green }, actionText: { fontFamily: font.sansSemi, fontSize: 14 }, followText: { color: color.onGreen }, disabled: { opacity: 0.55 }, chips: { gap: 18, paddingHorizontal: 20, paddingTop: 12 }, chip: { minHeight: 36, justifyContent: "center", borderBottomWidth: 2 }, chipText: { fontSize: 14 }, gridRow: { width: "100%", flexDirection: "row", gap: 12, paddingHorizontal: 20, marginTop: 12 }, footer: { paddingVertical: 18 },
});
const lightColors = { surface: color.surface, control: color.control, ink: color.ink, secondary: color.inkSecondary, muted: color.inkMuted, divider: color.divider, border: color.controlLine, green: color.green };
const darkColors = { surface: darkTokens.surface, control: darkTokens.control, ink: darkTokens.ink, secondary: darkTokens.secondary, muted: darkTokens.muted, divider: darkTokens.divider, border: darkTokens.border, green: darkTokens.green };