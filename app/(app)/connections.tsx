import { useLocalSearchParams, useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { usePublicProfile } from "../../src/api/profile";
import { ConnectionsView, type ConnectionKind } from "../../src/components/profile/ConnectionsView";
import { RdScreenHead } from "../../src/components/trades/RdScreenHead";
import { goBack } from "../../src/lib/go-back";
import { rd } from "../../src/theme/redesign";
import { PAPER } from "../../src/components/paper-kit";

/**
 * Followers and following, its own page (board A8; design 2/3, john, 30 Nov
 * 2026: tapping followers or following on a profile opens this, not a list
 * inside the profile). The person's name on top, then ConnectionsView.
 */
export default function ConnectionsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { userId, kind: rawKind } = useLocalSearchParams<{ userId?: string; kind?: string }>();
  const kind: ConnectionKind = rawKind === "following" ? "following" : "followers";
  const profile = usePublicProfile(userId);
  const title = profile.data?.user.name ?? (kind === "following" ? "Following" : "Followers");
  return (
    <View style={s.screen}>
      <RdScreenHead title={title} onBack={() => goBack(router)} />
      <ConnectionsView userId={userId} kind={kind} onKind={(next) => router.setParams({ kind: next })} bottomPad={insets.bottom + 24} />
    </View>
  );
}

const s = StyleSheet.create({ screen: { flex: 1, backgroundColor: PAPER } });
