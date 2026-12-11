import { createContext, useContext, useEffect, useState } from "react";
import { AppState, Linking, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useBlockedUsers } from "../src/api/account";
import { ApiError, resendVerificationSignedIn } from "../src/api/client";
import { getApiBase } from "../src/api/config";
import { fetchIdVerification, type IdVerificationStatus } from "../src/api/id-verification";
import { useActingShop, useOrganizations, type ActingOrg } from "../src/api/organizations";
import { getActingOrgId } from "../src/api/org-context";
import { useProfileMe, usePublicProfile } from "../src/api/profile";
import type { ViewerReputation } from "../src/api/types";
import { useSession } from "../src/auth/session";
import { showDialog } from "../src/components/dialog";
import { RdBack, RdPin, RdSearch } from "../src/components/market/glyphs";
import { HowTradingWorks } from "../src/components/market/HowTradingWorks";
import { RdChevron, RdIdCard, RdPadlock, RdPerson, RdShop, RdStarLine } from "../src/components/profile/glyphs";
import { Tappable } from "../src/components/Tappable";
import { goBack } from "../src/lib/go-back";
import { openPremium } from "../src/lib/premium";
import { resetReachExplainerSeen } from "../src/lib/reach-flag";
import { TRADING_POLICY_PATH } from "../src/lib/trade-rules";
import { Notifications, notificationsAvailable } from "../src/notifications/notifications-safe";
import { rd, rf } from "../src/theme/redesign";
import { startTour } from "../src/tutorial/store";
import { PAPER } from "../src/components/paper-kit";

/**
 * SETTINGS AND PRIVACY (board 9, phase 5).
 *
 * A search pill, then the board's groups: Account, Trading, Preferences, and
 * a last card with the trading policy and Log out. Rows the board has no
 * room for (help, the tour, the legal pages, the version, deleting the
 * account) follow in one "More" group, so nothing the old screen offered is
 * lost. Search filters every row by its words.
 */
export default function SettingsScreen() {
  const [query, setQuery] = useState("");
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session, signOut } = useSession();
  const [explainerOpen, setExplainerOpen] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const [resending, setResending] = useState(false);
  const push = usePushPermission();

  const idVerification = useQuery({
    queryKey: ["id-verification"],
    queryFn: fetchIdVerification,
    staleTime: 60_000,
  });
  const blocked = useBlockedUsers();

  const { data: profile, refetch: refetchProfile } = useProfileMe();
  const organizationsQuery = useOrganizations();
  const organizations = organizationsQuery.data?.data.organizations ?? [];
  const myShop =
    organizations.find((organization) => organization.id === getActingOrgId()) ??
    organizations[0] ??
    null;

  // While acting as a shop, Premium is the SHOP's subscription.
  const actingShop = useActingShop();
  const shopProfile = usePublicProfile(actingShop?.orgUserId);
  const shopPremium = shopProfile.data ? (shopProfile.data.user.premium ? "Active" : "Not subscribed") : undefined;
  function openShop(shop: ActingOrg) {
    router.push({
      pathname: "/edit-org",
      params: { id: shop.id, userId: shop.orgUserId ?? profile?.user.id ?? session?.user.id ?? "" },
    });
  }

  const email = profile?.user.email ?? session?.user.email ?? "";
  const version = Constants.expoConfig?.version ?? "unknown";
  const idDone = idVerification.data?.verified || idVerification.data?.status === "approved";
  const blockedCount = blocked.data?.length;

  async function resendVerification() {
    if (resending) return;
    setResending(true);
    try {
      const result = await resendVerificationSignedIn();
      if (result.alreadyVerified) {
        void refetchProfile();
        showDialog("Already verified", "Your email address is already verified.");
      } else {
        showDialog("Email sent", `We sent a verification link to ${email}. Open it on this phone to finish.`);
      }
    } catch (e) {
      showDialog(
        "Could not send the email",
        e instanceof ApiError && e.status < 500 ? e.message : "Check your connection and try again.",
        [{ text: "Got it" }],
        { pose: "worry" },
      );
    } finally {
      setResending(false);
    }
  }

  async function signOutAndLeave() {
    await signOut();
    if (router.canDismiss()) router.dismissAll();
    router.replace("/(auth)/login");
  }

  // The tour is drawn over the tabs and points at Home, and this screen is a
  // root route on top of them: leave first, land on Home, then start it.
  function replayTutorial() {
    if (router.canDismiss()) router.dismissAll();
    router.navigate("/(app)");
    startTour();
  }

  function confirmSignOut() {
    showDialog(
      "Log out?",
      "This device will forget your sign-in, and the session is ended on the server too.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Log out", style: "destructive", onPress: () => void signOutAndLeave() },
      ],
    );
  }

  const q = query.trim().toLowerCase();

  return (
    <View style={styles.screen}>
      <View style={[styles.head, { paddingTop: insets.top + 8 }]}>
        <Tappable onPress={() => goBack(router)} accessibilityRole="button" accessibilityLabel="Back" style={styles.back}>
          <RdBack size={22} color={rd.ink} />
        </Tappable>
        <Text style={styles.h1} accessibilityRole="header">Settings and privacy</Text>
      </View>

      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled">
        <View style={styles.search}>
          <RdSearch size={18} color={rd.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search settings"
            placeholderTextColor={rd.muted}
            style={styles.searchInput}
            accessibilityLabel="Search settings"
            returnKeyType="search"
          />
        </View>

        <SettingsQuery.Provider value={q}>
          <Group title="Account">
            <Row
              glyph={<RdPerson size={18} color={rd.green} />}
              label="Personal details"
              sub="Name, photo, bio, city"
              onPress={() => router.push(actingShop ? { pathname: "/edit-org", params: { id: actingShop.id, userId: actingShop.orgUserId ?? "" } } : "/edit-profile")}
            />
            <Row
              glyph={<RdPadlock size={18} color={rd.green} />}
              label="Password and sign-in"
              sub={profile?.user.hasPassword === false ? "Google, devices signed in" : "Password, devices signed in"}
              onPress={() => router.push("/change-password")}
            />
            {profile && !profile.user.isVerified ? (
              <Row
                glyph={<RdPadlock size={18} color={rd.green} />}
                label="Verify your email"
                sub={resending ? "Sending…" : "Not verified yet. Tap to send the link again"}
                onPress={() => void resendVerification()}
              />
            ) : null}
            {actingShop ? null : (
              <Row
                glyph={<RdIdCard size={18} color={rd.green} />}
                label="ID verification"
                sub={idDone ? "Verified" : idStatusLine(idVerification.data?.status, idVerification.data?.verified)}
                strongSub={!!idDone}
                onPress={() => router.push("/verify-id")}
              />
            )}
          </Group>

          <Group title="Trading">
            <Row
              glyph={<RdStarLine size={18} color="#8a6a10" />}
              gold
              label="Premium"
              sub={actingShop ? shopPremium ?? "See what Premium includes" : premiumLine(profile?.reputation)}
              onPress={() => openPremium(router)}
            />
            {myShop ? (
              <Row
                glyph={<RdShop size={18} color="#8a6a10" />}
                gold
                label={organizations.length > 1 ? "My shops" : "My shop"}
                sub={organizations.length > 1 ? organizations.map((o) => o.name).join(", ") : `${myShop.name} · ${organizationStatusLine(myShop).toLowerCase()}`}
                onPress={() => openShop(myShop)}
              />
            ) : organizationsQuery.isSuccess ? (
              <Row
                glyph={<RdShop size={18} color="#8a6a10" />}
                gold
                label="Register your shop"
                sub="For MSMEs: trade as a shop or co-op"
                onPress={() => router.push("/register-shop")}
              />
            ) : null}
            <Row
              glyph={<RdPin size={18} color="#8a6a10" />}
              gold
              label="Location and hubs"
              sub={profile?.user.location?.trim() || "Add your city"}
              onPress={() => router.push("/edit-profile")}
            />
          </Group>

          <Group title="Preferences">
            <Row
              label="Push notifications"
              value={push === null ? undefined : push ? "On" : "Off"}
              sub={notificationsAvailable ? "Turned on and off in your phone's settings" : "Not available in Expo Go"}
              onPress={() => void Linking.openSettings().catch(() => {})}
            />
            <Row label="Blocked accounts" value={blockedCount === undefined ? undefined : String(blockedCount)} onPress={() => router.push("/blocked-users")} />
          </Group>

          <Group>
            <Row label="Trading policy and terms" onPress={() => openPage(TRADING_POLICY_PATH)} />
            <Row label="Log out" danger onPress={confirmSignOut} />
          </Group>

          <Group title="More">
            <Row label="How trading works" sub="Brackets, bridging fees, your tier" onPress={() => setExplainerOpen(true)} />
            <Row label="Your activity" sub="Listings you liked" onPress={() => router.push("/activity")} />
            <Row label="Help" sub="Common questions and how to reach us" onPress={() => openPage(HELP_PATH)} />
            <Row label="Replay the tour" sub="Take the quick tour with Chiggy again" onPress={replayTutorial} />
            <Row label="Terms of service" onPress={() => openPage(TERMS_PATH)} />
            <Row label="Privacy policy" onPress={() => openPage(PRIVACY_PATH)} />
            <Row label="Version" value={version} />
            <Row label="Delete account" danger onPress={() => router.push("/delete-account")} />
          </Group>

          {__DEV__ ? (
            <Group title="Developer">
              <Row
                label="Reset “How trading works” seen flag"
                sub={resetDone ? "Reset. It opens again on the next Market visit." : "Shows the first-run sheet again on the Market"}
                onPress={() => {
                  resetReachExplainerSeen();
                  setResetDone(true);
                }}
              />
            </Group>
          ) : null}
        </SettingsQuery.Provider>
      </ScrollView>

      {explainerOpen ? <HowTradingWorks reachablePhoto={null} fadedPhoto={null} onGotIt={() => setExplainerOpen(false)} /> : null}
    </View>
  );
}

/** Whether this phone lets Baylo send pushes. Re-read when the app comes back. */
function usePushPermission(): boolean | null {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    if (!notificationsAvailable) {
      setOn(false);
      return;
    }
    const read = () => void Notifications.getPermissionsAsync().then((p) => setOn(p.status === "granted")).catch(() => setOn(null));
    read();
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") read(); });
    return () => sub.remove();
  }, []);
  return on;
}

const HELP_PATH = "/policy/help";
const TERMS_PATH = "/policy/terms";
const PRIVACY_PATH = "/policy/privacy";

function openPage(path: string) {
  void Linking.openURL(`${getApiBase()}${path}`).catch(() => {});
}

const SettingsQuery = createContext("");
const matches = (q: string, ...text: (string | null | undefined)[]) =>
  !q || text.some((t) => t?.toLowerCase().includes(q));

/** One white card of rows, with the small uppercase title above it. */
function Group({ title, children }: { title?: string; children: React.ReactNode }) {
  const q = useContext(SettingsQuery);
  const rows = (Array.isArray(children) ? children : [children]).flat().filter(Boolean) as React.ReactElement<RowProps>[];
  const shown = rows.filter((r) => matches(q, r.props.label, r.props.sub, r.props.value));
  if (shown.length === 0) return null;
  return (
    <View style={styles.group}>
      {title && !q ? <Text style={styles.groupTitle}>{title}</Text> : null}
      <View style={styles.card}>
        {shown.map((r, i) => <Row key={r.props.label} {...r.props} last={i === shown.length - 1} />)}
      </View>
    </View>
  );
}

type RowProps = {
  glyph?: React.ReactNode;
  gold?: boolean;
  label: string;
  sub?: string;
  strongSub?: boolean;
  value?: string;
  danger?: boolean;
  last?: boolean;
  onPress?: () => void;
};

function Row({ glyph, gold, label, sub, strongSub, value, danger, last, onPress }: RowProps) {
  const body = (
    <>
      {glyph ? <View style={[styles.rowIcon, gold && { backgroundColor: "#fdf3cf" }]}>{glyph}</View> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.rowLabel, danger && styles.danger]}>{label}</Text>
        {sub ? <Text style={[styles.rowSub, strongSub && styles.rowSubStrong]}>{sub}</Text> : null}
      </View>
      {value ? <Text style={styles.rowValue}>{value}</Text> : null}
      {onPress && !danger && glyph ? <RdChevron size={16} color="#8a8f85" /> : null}
    </>
  );
  if (!onPress) return <View style={[styles.row, !last && styles.rowLine]} accessible accessibilityLabel={`${label}${value ? `, ${value}` : ""}`}>{body}</View>;
  return (
    <Tappable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={sub} style={[styles.row, !last && styles.rowLine]}>
      {body}
    </Tappable>
  );
}

/** The Verify-your-ID row's second line, from the same state verify-id renders. */
function idStatusLine(status: IdVerificationStatus | undefined, verified: boolean | undefined): string {
  if (verified || status === "approved") return "Verified";
  switch (status) {
    case "pending":
      return "Submitted, waiting for review";
    case "rejected":
      return "Not approved. Tap to see why and try again";
    case "exhausted":
      return "Not approved. Try again in a few days";
    default:
      return "Needed to post items";
  }
}

function organizationStatusLine(organization: ActingOrg): string {
  switch (organization.verificationStatus ?? (organization.verified ? "VERIFIED" : "PENDING")) {
    case "PENDING":
      return "Under review";
    case "VERIFIED":
      return "Verified";
    case "REJECTED":
      return "Rejected";
  }
}


/** The Premium row's second line: the server's own verdict, never inferred. */
function premiumLine(rep: ViewerReputation | undefined): string {
  if (!rep) return "See what Premium includes";
  if (rep.vip) return "VIP active";
  if (rep.premium) return rep.premiumLifetime ? "Active (lifetime)" : "Active";
  return "Not active. See what it includes";
}


const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PAPER },
  head: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingBottom: 8, backgroundColor: rd.white, borderBottomWidth: 1, borderBottomColor: rd.line },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  h1: { flex: 1, fontFamily: rf.bold, fontSize: 19, color: rd.ink },
  body: { paddingTop: 12, paddingHorizontal: 12, gap: 14 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 999, paddingHorizontal: 14, minHeight: 44, borderWidth: 2, borderStyle: "dashed", borderColor: "#e0d3b8", backgroundColor: "#fffdf6" },
  searchInput: { flex: 1, minWidth: 0, fontFamily: rf.regular, fontSize: 15, color: rd.ink, paddingVertical: 10 },
  group: { gap: 6 },
  groupTitle: { marginHorizontal: 6, fontFamily: rf.bold, fontSize: 13, letterSpacing: 0.5, textTransform: "uppercase", color: rd.muted },
  card: { backgroundColor: rd.white, borderRadius: 14, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14, minHeight: 48 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: rd.lineSoft },
  rowIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: rd.lineSoft, alignItems: "center", justifyContent: "center" },
  rowLabel: { fontFamily: rf.semi, fontSize: 15, color: rd.ink },
  rowSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  rowSubStrong: { fontFamily: rf.semi, color: rd.ink },
  rowValue: { fontFamily: rf.regular, fontSize: 14, color: rd.muted },
  danger: { fontFamily: rf.bold, color: "#a32d16" },
});
