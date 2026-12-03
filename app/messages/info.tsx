import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError } from "../../src/api/client";
import { useBlockUser, useReport } from "../../src/api/item";
import { useChatSettings, useThread, useUpdateChatSettings } from "../../src/api/messages";
import { usePublicProfile } from "../../src/api/profile";
import { useActiveTrades, useTradeHistory } from "../../src/api/trades";
import { showDialog } from "../../src/components/dialog";
import { RdBack } from "../../src/components/market/glyphs";
import { rd, rf } from "../../src/theme/redesign";
import { ReportSheet } from "../../src/components/ReportSheet";
import { Tappable } from "../../src/components/Tappable";
import { offerHref, tradeHref } from "../../src/components/trades/present";
import { getActingOrgId } from "../../src/api/org-context";
import { sizedImage } from "../../src/media/image-url";
import { StarText } from "../../src/components/StarText";
import { PremiumName } from "../../src/components/PremiumName";
import { PAPER, PaperDots } from "../../src/components/paper-kit";

/**
 * Chat info -- the i button in a chat (4 Nov 2026 design). Messenger's info
 * screen without groups: who this is with their trust facts, three round
 * shortcuts (Profile, Search, Mute), the trades with this person -- what
 * Baylo adds over a plain chat -- the photos sent in the chat, and Report /
 * Block / Delete chat.
 */
export default function ChatInfoScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { partner, partnerName, partnerAvatar } = useLocalSearchParams<{ partner?: string; partnerName?: string; partnerAvatar?: string }>();
  const profile = usePublicProfile(partner);
  const thread = useThread(partner ?? null);
  const active = useActiveTrades();
  const history = useTradeHistory(true);
  const settings = useChatSettings(partner);
  const update = useUpdateChatSettings(partner);
  const block = useBlockUser();
  const report = useReport();
  const [reportOpen, setReportOpen] = useState(false);
  const actingAsShop = !!getActingOrgId();

  const p = profile.data;
  const name = p?.user.org?.name ?? p?.user.name ?? partnerName ?? "Conversation";
  const first = name.split(/\s+/)[0] || name;
  const avatar = p?.user.org?.logoUrl ?? p?.user.avatar ?? (partnerAvatar || null);
  const facts = [
    p?.user.org ? (p.user.org.verified ? "Verified shop" : "Shop") : p?.user.trustTier ? p.user.trustTier.charAt(0) + p.user.trustTier.slice(1).toLowerCase() : null,
    p && p.counts.reviews > 0 ? `★ ${p.user.rating.toFixed(1)}` : null,
    p?.user.location ?? null,
  ].filter(Boolean).join(" · ");

  // Every trade and offer with this person, newest first: live ones first.
  const trades = useMemo(() => {
    const rows: { id: string; title: string; sub: string; image: string | null; giveImage: string | null; href: string; done: boolean; at: number; steps: number; ended: boolean }[] = [];
    const add = (data: typeof active.data, done: boolean) => {
      for (const t of data?.trades ?? []) {
        if (t.counterparty.id !== partner) continue;
        const give = t.direction === "sent" ? t.offeredItem : t.requestedItem;
        const get = t.direction === "sent" ? t.requestedItem : t.offeredItem;
        rows.push({
          id: `t-${t.id}`,
          title: `${short(give?.title ?? "Your item")} for ${short(get?.title ?? "their item")}`,
          sub: t.status === "COMPLETED" ? `Completed · ${shortDay(t.updatedAt ?? t.createdAt)}` : tradeStatus(t.status, first),
          image: get?.image ?? null,
          giveImage: give?.image ?? null,
          // Offer, Accepted, Meetup set, Swapped: how many are done.
          steps: t.status === "COMPLETED" ? 4 : t.status === "PENDING" ? 0 : t.meetup?.agreedAt ? 3 : 2,
          ended: t.status === "CANCELLED" || t.status === "REJECTED",
          href: tradeHref(t.id),
          done,
          at: Date.parse(t.updatedAt ?? t.createdAt),
        });
      }
      for (const o of data?.offers ?? []) {
        if (o.counterparty.id !== partner) continue;
        const mine = o.direction === "sent";
        rows.push({
          id: `o-${o.id}`,
          title: `${short(o.offeredItems[0]?.title ?? (mine ? "Your item" : "Their item"))} for ${short(o.post.title)}`,
          sub: o.status === "PENDING" ? (mine ? `Offer waiting on ${first}` : "Offer waiting on you") : `${capital(o.status)} · ${shortDay(o.createdAt)}`,
          image: mine ? o.post.image ?? null : o.offeredItems[0]?.image ?? null,
          giveImage: mine ? o.offeredItems[0]?.image ?? null : o.post.image ?? null,
          steps: 0,
          ended: o.status !== "PENDING" && o.status !== "ACCEPTED",
          href: offerHref(o.id),
          done: o.status !== "PENDING",
          at: Date.parse(o.createdAt),
        });
      }
    };
    add(active.data, false);
    add(history.data, true);
    const seen = new Set<string>();
    return rows
      .filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)))
      .sort((a, b) => Number(a.done) - Number(b.done) || b.at - a.at);
  }, [active.data, history.data, partner, first]);

  // The photos sent in this chat, newest first.
  const photos = useMemo(() => {
    const out: string[] = [];
    for (const m of [...(thread.data?.messages ?? [])].reverse()) {
      try {
        const parsed = JSON.parse(m.content) as { type?: string; url?: string; imageUrl?: string };
        const url = parsed.type === "image" ? parsed.url ?? parsed.imageUrl : undefined;
        if (url) out.push(url);
      } catch {
        // plain text
      }
    }
    return out;
  }, [thread.data]);
  const [allPhotos, setAllPhotos] = useState(false);
  // Measured, not "24%": a percentage width on expo-image inside a wrapping
  // row can lay out at zero on Android, which left the section with a title
  // and no photos.
  const [gridWidth, setGridWidth] = useState(0);
  const tile = gridWidth > 0 ? Math.floor((gridWidth - 3 * 4) / 4) : 0;

  const muted = settings.data?.muted ?? false;
  const backToChat = (extra?: Record<string, string>) =>
    router.replace({ pathname: "/messages/thread", params: { partner: partner ?? "", partnerName: name, partnerAvatar: avatar ?? "", ...extra } });

  const confirmBlock = () =>
    showDialog(`Block ${name}?`, "You will not see each other's listings and neither of you can message the other. Trades already in progress are not cancelled.", [
      { text: "Cancel", style: "cancel" },
      { text: "Block", style: "destructive", onPress: () => block.mutate(partner!, {
        onSuccess: () => router.dismissTo("/messages"),
        onError: (error) => showDialog(
          "Could not block",
          error instanceof ApiError && error.status < 500 ? error.message : "Check your connection and try again.",
          [{ text: "Got it" }],
          { pose: "worry" },
        ),
      }) },
    ]);
  const confirmDelete = () =>
    showDialog("Delete this chat?", `It is removed for you only. ${first} keeps their copy, and new messages will still arrive.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () =>
          update.mutate(
            { clear: true },
            {
              onSuccess: () => router.dismissTo("/messages"),
              onError: (e) => showDialog("Could not delete the chat", e instanceof Error ? e.message : "Try again."),
            },
          ),
      },
    ]);

  return (
    <View style={[s.screen, { paddingTop: insets.top }]}>
      <PaperDots />
      {/* Board 8 (3 Dec 2026): a plain bar, then the person centred. */}
      <View style={s.top}>
        <Tappable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back" style={s.back}>
          <RdBack size={20} color={rd.ink} />
        </Tappable>
        <Text style={s.topTitle} accessibilityRole="header">Chat info</Text>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        <Tappable
          onPress={() => router.push({ pathname: "/view-profile", params: { id: partner ?? "" } })}
          accessibilityRole="button"
          accessibilityLabel={`View ${name}'s profile`}
          style={s.who}
        >
          <View style={s.avatarRing}>
            {avatar ? (
              <Image source={{ uri: sizedImage(avatar, "thumb") }} contentFit="cover" style={s.avatar} />
            ) : (
              <View style={[s.avatar, s.avatarFallback]}>
                <Text style={s.initials}>{initials(name).charAt(0)}</Text>
              </View>
            )}
          </View>
          <PremiumName premium={p?.user.premium === true} style={s.name} rowStyle={{ justifyContent: "center" }}>{name}</PremiumName>
          {facts ? <StarText style={s.facts} numberOfLines={1}>{facts}</StarText> : null}
        </Tappable>
        <View style={s.shortcuts}>
          <Shortcut label="Profile" onPress={() => router.push({ pathname: "/view-profile", params: { id: partner ?? "" } })}>
            <Ionicons name="person-outline" size={20} color={rd.ink} />
          </Shortcut>
          <Shortcut
            label={muted ? "Muted" : "Mute"}
            lit={muted}
            onPress={() =>
              update.mutate({ muted: !muted }, { onError: (e) => showDialog("Could not change that", e instanceof ApiError || e instanceof Error ? e.message : "Try again.") })
            }
          >
            <Ionicons name={muted ? "notifications-off" : "notifications-outline"} size={20} color={muted ? rd.white : rd.ink} />
          </Shortcut>
          <Shortcut label="Search" onPress={() => backToChat({ search: "1" })}>
            <Ionicons name="search" size={20} color={rd.ink} />
          </Shortcut>
        </View>

        {/* What Baylo adds over a plain chat: the trades with this person, as stub cards. */}
        {trades.length > 0 ? (
          <>
            <Text style={s.section}>Trades with {first}</Text>
            <View style={{ gap: 10, paddingHorizontal: 16 }}>
              {trades.map((t) => {
                const stub = t.ended
                  ? { top: "ENDED", big: shortDay(new Date(t.at).toISOString()), bg: "#9a9384" }
                  : t.done
                    ? { top: "DONE", big: shortDay(new Date(t.at).toISOString()), bg: "#7a6a4a" }
                    : { top: "NOW", big: `${t.steps}/4`, bg: "#24603a" };
                return (
                  <Tappable
                    key={t.id}
                    onPress={() => router.push(t.href as never)}
                    accessibilityRole="button"
                    accessibilityLabel={`${t.title}. ${t.sub}`}
                    style={s.deal}
                    pressedStyle={{ opacity: 0.85 }}
                  >
                    <View style={[s.stub, { backgroundColor: stub.bg }]}>
                      <Text style={s.stubTop}>{stub.top}</Text>
                      <Text style={s.stubBig} numberOfLines={1} adjustsFontSizeToFit>{stub.big}</Text>
                    </View>
                    <View style={s.perf} />
                    <View style={s.thumb}>
                      {t.image ? <Image source={{ uri: sizedImage(t.image, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
                    </View>
                    <View style={{ flex: 1, minWidth: 0, paddingVertical: 12, paddingRight: 12 }}>
                      <Text style={s.dealTitle} numberOfLines={2}>{t.title}</Text>
                      <Text style={s.dealSub} numberOfLines={1}>{t.sub}</Text>
                    </View>
                  </Tappable>
                );
              })}
            </View>
          </>
        ) : null}

        {photos.length > 0 ? (
          <View style={{ gap: 8, paddingHorizontal: 16, marginTop: 16 }}>
            <View style={s.sectionRow}>
              <Text style={[s.section, { paddingHorizontal: 0 }]}>Photos</Text>
              {photos.length > 4 ? (
                <Tappable onPress={() => setAllPhotos((v) => !v)} accessibilityRole="button">
                  <Text style={s.seeAll}>{allPhotos ? "Show less" : "See all"}</Text>
                </Tappable>
              ) : null}
            </View>
            <View style={s.photos} onLayout={(e) => setGridWidth(e.nativeEvent.layout.width)}>
              {tile > 0
                ? (allPhotos ? photos : photos.slice(0, 4)).map((url, i) => (
                    <View key={`${url}-${i}`} style={[s.polaroid, { transform: [{ rotate: TILTS[i % TILTS.length]! }] }]}>
                      <Image source={{ uri: sizedImage(url, "thumb") }} contentFit="cover" style={[s.photo, { width: tile - 8, height: tile - 8 }]} />
                    </View>
                  ))
                : null}
            </View>
          </View>
        ) : null}

        <View style={s.actions}>
        {!actingAsShop ? (
          <ActionRow icon="flag-outline" title={`Report ${first}`} sub="A moderator reviews every report" onPress={() => setReportOpen(true)} />
        ) : null}
        {!actingAsShop ? (
          <ActionRow icon="ban-outline" title={`Block ${first}`} sub="You won't see each other's listings or messages" onPress={confirmBlock} />
        ) : null}
        <ActionRow icon="trash-outline" title="Delete this chat" sub="Only removes it for you" last onPress={confirmDelete} />
        </View>
      </ScrollView>

      {reportOpen && partner ? (
        <ReportSheet
          target="user"
          targetName={name}
          busy={report.isPending}
          onPick={(category) =>
            report.mutate(
              { targetType: "user", targetId: partner, category },
              {
                onSuccess: () => {
                  setReportOpen(false);
                  showDialog("Thanks — that is with a moderator", "They review every report and will let you know the outcome.");
                },
                onError: (error) => {
                  setReportOpen(false);
                  showDialog("Could not send that report", error instanceof Error ? error.message : "Something went wrong. Please try again.");
                },
              },
            )
          }
          onClose={() => setReportOpen(false)}
        />
      ) : null}
    </View>
  );
}

const TILTS = ["-2deg", "1.5deg", "-1deg", "2deg"];
const short = (t: string) => t.split(/[,(]/)[0]!.trim();

function Shortcut({ label, lit = false, onPress, children }: { label: string; lit?: boolean; onPress: () => void; children: React.ReactNode }) {
  return (
    <Tappable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={s.shortcut} pressedStyle={{ opacity: 0.85 }}>
      <View style={[s.shortcutCircle, lit && { backgroundColor: rd.green }]}>{children}</View>
      <Text style={s.shortcutText}>{label}</Text>
    </Tappable>
  );
}

function ActionRow({
  icon,
  title,
  sub,
  last = false,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  title: string;
  sub: string;
  last?: boolean;
  onPress: () => void;
}) {
  return (
    <Tappable onPress={onPress} accessibilityRole="button" style={[s.actionRow, last && { borderBottomWidth: 0 }]} pressedStyle={{ backgroundColor: rd.lineSoft }}>
      <Ionicons name={icon} size={20} color={rd.red} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.actionText}>{title}</Text>
        <Text style={s.actionSub}>{sub}</Text>
      </View>
    </Tappable>
  );
}

function tradeStatus(status: string, first: string): string {
  switch (status) {
    case "PENDING":
      return `Waiting for ${first}`;
    case "ACCEPTED":
      return "Trade on · arrange the meetup";
    case "COMPLETED":
      return "Completed";
    case "CANCELLED":
      return "Cancelled";
    default:
      return capital(status);
  }
}

function capital(raw: string): string {
  const lower = raw.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function shortDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", Date.now() - d.getTime() < 6 * 86_400_000 ? { weekday: "short" } : { month: "short", day: "numeric" });
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
}

const shadow = { shadowColor: "#503c14", shadowOpacity: 0.08, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 2 } as const;

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PAPER },
  top: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, paddingHorizontal: 14 },
  back: { width: 40, height: 40, borderRadius: 20, backgroundColor: rd.white, alignItems: "center", justifyContent: "center", ...shadow },
  topTitle: { fontFamily: rf.bold, fontSize: 18, color: rd.ink },
  who: { alignItems: "center", gap: 4, paddingTop: 12, paddingHorizontal: 24 },
  avatarRing: { width: 92, height: 92, borderRadius: 46, borderWidth: 4, borderColor: rd.white, overflow: "hidden", marginBottom: 6, ...shadow },
  avatar: { width: 84, height: 84, borderRadius: 42 },
  avatarFallback: { backgroundColor: "#d8efd9", alignItems: "center", justifyContent: "center" },
  initials: { fontFamily: rf.display, fontSize: 32, color: rd.green },
  name: { fontFamily: rf.display, fontSize: 21, color: rd.ink, textAlign: "center" },
  facts: { fontFamily: rf.semi, fontSize: 12.5, color: rd.green, textAlign: "center" },
  shortcuts: { flexDirection: "row", justifyContent: "center", gap: 22, paddingVertical: 14 },
  shortcut: { alignItems: "center", gap: 5 },
  shortcutCircle: { width: 48, height: 48, borderRadius: 24, backgroundColor: rd.white, alignItems: "center", justifyContent: "center", ...shadow },
  shortcutText: { fontFamily: rf.medium, fontSize: 12.5, color: rd.ink2 },
  section: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8, fontFamily: rf.display, fontSize: 19, color: rd.ink },
  sectionRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  seeAll: { fontFamily: rf.bold, fontSize: 13.5, color: rd.green },
  deal: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 10, overflow: "hidden", backgroundColor: "#fffaf0", borderWidth: 1, borderColor: "#eee3cc", ...shadow },
  stub: { width: 66, alignSelf: "stretch", alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  stubTop: { fontFamily: rf.bold, fontSize: 10, letterSpacing: 1, color: "rgba(255,255,255,0.85)" },
  stubBig: { fontFamily: rf.display, fontSize: 18, color: rd.white },
  perf: { alignSelf: "stretch", width: 0, borderLeftWidth: 2, borderStyle: "dashed", borderColor: "#e0d3b8", marginLeft: -10 },
  thumb: { width: 40, height: 40, borderRadius: 4, overflow: "hidden", backgroundColor: rd.field },
  dealTitle: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  dealSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.ink2 },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  polaroid: { backgroundColor: rd.white, padding: 4, ...shadow },
  photo: { backgroundColor: rd.field },
  actions: { marginTop: 18, marginHorizontal: 16, backgroundColor: rd.white, borderRadius: 12, ...shadow },
  actionRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: "#f1ebdd" },
  actionText: { fontFamily: rf.bold, fontSize: 15, color: rd.red },
  actionSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.ink2 },
});
