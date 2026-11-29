import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTradeHistory } from "../src/api/trades";
import type { ActiveTrade } from "../src/api/types";
import { MascotEmptyState } from "../src/components/MascotEmptyState";
import { Tappable } from "../src/components/Tappable";
import { DealRow, dealSides, shortTitle } from "../src/components/trades/DealRow";
import { RdScreenHead } from "../src/components/trades/RdScreenHead";
import { firstName, tradeHref } from "../src/components/trades/present";
import { TradesErrorPanel, TradesSkeleton } from "../src/components/trades/states";
import { rd, rf } from "../src/theme/redesign";

/**
 * Board C5: finished trades. Completed and called off, each a row with both
 * photos, who and where, and your rating or a Rate button.
 */
export default function TradesHistoryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const history = useTradeHistory();
  const [tab, setTab] = useState<"done" | "off">("done");

  const { done, off } = useMemo(() => {
    const all = [...(history.data?.trades ?? [])].sort(
      (a, b) => Date.parse(b.codesMatchedAt ?? b.updatedAt) - Date.parse(a.codesMatchedAt ?? a.updatedAt),
    );
    return {
      done: all.filter((t) => t.status === "COMPLETED"),
      off: all.filter((t) => t.status === "REJECTED" || t.status === "CANCELLED"),
    };
  }, [history.data]);

  const head = (
    <RdScreenHead
      title="Finished trades"
      sub={history.data ? `${done.length} completed · ${off.length} called off` : null}
      onBack={() => router.back()}
    />
  );

  if (history.isPending && !history.data) {
    return (
      <View style={s.screen}>
        {head}
        <TradesSkeleton />
      </View>
    );
  }

  const rows = tab === "done" ? done : off;

  return (
    <View style={s.screen}>
      {head}
      <View style={s.chips}>
        <Chip label={`Completed · ${done.length}`} on={tab === "done"} onPress={() => setTab("done")} />
        <Chip label={`Called off · ${off.length}`} on={tab === "off"} onPress={() => setTab("off")} />
      </View>
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 24, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={history.isRefetching} onRefresh={() => void history.refetch()} tintColor={rd.green} />}
      >
        {history.isError ? <TradesErrorPanel onRetry={() => void history.refetch()} /> : null}
        {rows.map((t) => (
          <HistoryRow key={t.id} trade={t} onOpen={(href) => router.push(href as never)} />
        ))}
        {rows.length === 0 && !history.isError ? (
          <View style={{ paddingTop: 48 }}>
            <MascotEmptyState
              pose={tab === "done" ? "box" : "leaf"}
              size={110}
              title={tab === "done" ? "No finished trades yet" : "Nothing called off"}
              message={tab === "done" ? "Trades you complete show up here with your rating." : "Trades that were declined or cancelled show up here."}
            />
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function HistoryRow({ trade, onOpen }: { trade: ActiveTrade; onOpen: (href: string) => void }) {
  const { give, get } = dealSides(trade);
  const partner = firstName(trade.counterparty.name);
  const at = new Date(trade.codesMatchedAt ?? trade.updatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const hub = trade.safeZoneHub?.name ?? trade.meetup?.hub.name ?? null;
  const completed = trade.status === "COMPLETED";
  const sub = completed
    ? ["With " + partner, at, hub ? shortTitle(hub) : null].filter(Boolean).join(" · ")
    : `With ${partner} · ${trade.status === "REJECTED" ? "declined" : "called off"} ${at}`;
  const rate = () => onOpen(`/rate-trade?id=${encodeURIComponent(trade.id)}`);

  return (
    <DealRow
      give={give?.image}
      get={get?.image}
      title={`${shortTitle(give?.title ?? "Your item")} for ${shortTitle(get?.title ?? "their item")}`}
      sub={sub}
      done={4}
      ended={!completed}
      right={
        !completed ? null : trade.myReview ? (
          <Text style={s.stars}>{`★ ${trade.myReview.rating}`}</Text>
        ) : (
          <Tappable onPress={rate} accessibilityRole="button" accessibilityLabel={`Rate ${partner}`} style={s.rate} pressedStyle={{ opacity: 0.85 }}>
            <Text style={s.rateText}>Rate</Text>
          </Tappable>
        )
      }
      onPress={() => onOpen(completed && !trade.myReview ? `/rate-trade?id=${encodeURIComponent(trade.id)}` : tradeHref(trade.id))}
    />
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Tappable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={[s.chip, on && s.chipOn]}>
      <Text style={[s.chipText, on && { color: rd.white }]}>{label}</Text>
    </Tappable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: rd.white },
  chips: { flexDirection: "row", gap: 8, paddingVertical: 10, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: rd.line },
  chip: { borderWidth: 1, borderColor: rd.chipLine, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 12 },
  chipOn: { backgroundColor: rd.ink, borderColor: rd.ink },
  chipText: { fontFamily: rf.semi, fontSize: 13.5, color: rd.ink },
  stars: { fontFamily: rf.bold, fontSize: 12.5, color: "#b8860b" },
  rate: { backgroundColor: rd.green, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 10 },
  rateText: { fontFamily: rf.bold, fontSize: 12.5, color: rd.white },
});
