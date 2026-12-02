import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { useMemo, useState } from "react";
import { Animated, ActivityIndicator, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useConversations, useSendMessage } from "../../api/messages";
import { useProfileConnections } from "../../api/profile";
import { useSession } from "../../auth/session";
import { bracketLabel, bracketOf } from "../../lib/brackets";
import { listingUrl, shareListing } from "../../lib/share";
import { sizedImage } from "../../media/image-url";
import { rd, rf } from "../../theme/redesign";
import { useKeyboardState } from "../auth-sheet";
import { showDialog } from "../dialog";
import { Tappable } from "../Tappable";
import { useDragToClose } from "../../lib/drag-to-close";

/**
 * Board 3c, "Share a listing": one sheet for both ways a listing leaves the
 * page. The listing on top, an optional note, then "Send in Messages" (your
 * chats, then mutual followers, as a sideways row with a Send button under
 * each face) and "Share outside Baylo" (Copy link, Messenger, Facebook, More).
 *
 * In Messages the listing goes as the existing `shared_post` card, and the
 * note, when there is one, follows it as a plain message. Each button turns
 * to "Sent ✓" so the same listing can go to a few people without closing.
 */

/** The board's pastel faces, picked by name so a person keeps their colour. */
const FACE = ["#e7d3f5", "#cfe3c8", "#ffe0cc", "#f4efe4", "#d6e6f5"];
const faceColor = (name: string) => FACE[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % FACE.length];
const initials = (name: string) => name.trim().slice(0, 1).toUpperCase();

type ShareItem = {
  id: string;
  title: string;
  images: string[];
  valueLeaves: number | null;
  owner: { name: string };
};

export function ShareListingSheet({ item, onClose }: { item: ShareItem; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const drag = useDragToClose(onClose);
  const { keyboardUp, imeHeight } = useKeyboardState();
  const { data, isPending } = useConversations();
  const send = useSendMessage();
  const [note, setNote] = useState("");
  const [query, setQuery] = useState<string | null>(null);
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const { session } = useSession();
  const following = useProfileConnections(session?.user.id, "following");
  const people = useMemo(() => {
    const chats = data?.conversations ?? [];
    const inChats = new Set(chats.map((c) => c.partnerId));
    const mutuals = following.users
      .filter((u) => u.followsYou && u.follow.status === "ACCEPTED" && !inChats.has(u.id))
      .map((u) => ({ id: u.id, name: u.name, avatar: u.avatar }));
    return [...chats.map((c) => ({ id: c.partnerId, name: c.partnerName, avatar: c.partnerAvatar })), ...mutuals];
  }, [data, following.users]);
  const shown = query ? people.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase())) : people;

  const card = JSON.stringify({
    type: "shared_post",
    postId: item.id,
    postItem: item.title,
    postUser: item.owner.name,
    imageUrl: item.images[0] ?? null,
    // For the B# tag on the chat card. Older cards without it show none.
    valueLeaves: item.valueLeaves ?? null,
  });

  const sendTo = (partnerId: string) => {
    setSending(partnerId);
    const text = note.trim();
    send.mutate(
      { partnerId, content: card },
      {
        onSuccess: () => {
          setSent((s) => new Set(s).add(partnerId));
          if (text) send.mutate({ partnerId, content: text });
        },
        onError: (e) => showDialog("Could not send it", e instanceof Error ? e.message : "Try again in a moment."),
        onSettled: () => setSending(null),
      },
    );
  };

  const url = listingUrl(item.id);
  const noLink = () => showDialog("No link yet", "This build has no Baylo web address set, so there is no link to share.");
  const outside = [
    {
      label: copied ? "Copied" : "Copy link",
      icon: <Ionicons name={copied ? "checkmark" : "link"} size={22} color={rd.ink} />,
      onPress: () => {
        if (!url) return noLink();
        void Clipboard.setStringAsync(url).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      },
    },
    {
      label: "Messenger",
      icon: <Ionicons name="chatbubble-ellipses-outline" size={22} color={rd.ink} />,
      onPress: () => {
        if (!url) return noLink();
        // Messenger's own share link; without the app it falls back to the
        // OS sheet, which lists Messenger when it is there.
        Linking.openURL(`fb-messenger://share/?link=${encodeURIComponent(url)}`).catch(() => void shareListing(item));
      },
    },
    {
      label: "Facebook",
      icon: <Ionicons name="logo-facebook" size={22} color={rd.ink} />,
      onPress: () => {
        if (!url) return noLink();
        void Linking.openURL(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`);
      },
    },
    {
      label: "More",
      icon: <Ionicons name="ellipsis-horizontal" size={22} color={rd.ink} />,
      onPress: () => void shareListing(item).then(({ ok }) => (ok ? undefined : noLink())),
    },
  ];

  const sub = [item.owner.name, item.valueLeaves !== null ? bracketLabel(bracketOf(item.valueLeaves)) : null].filter(Boolean).join(" · ");

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={s.scrim} onPress={onClose} accessibilityLabel="Close" />
      <Animated.View style={[s.sheet, { paddingBottom: (keyboardUp ? imeHeight : insets.bottom) + 18 }, drag.style]} accessibilityViewIsModal>
        <View style={s.grab} {...drag.panHandlers} accessibilityLabel="Drag down to close"><View style={s.handle} /></View>

        <View style={s.listing}>
          <View style={s.thumb}>
            {item.images[0] ? <Image source={{ uri: sizedImage(item.images[0], "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.title} numberOfLines={1}>{item.title}</Text>
            <Text style={s.sub} numberOfLines={1}>{sub}</Text>
          </View>
        </View>

        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder="Say something about this (optional)"
          placeholderTextColor={rd.muted}
          style={s.input}
          maxLength={500}
        />

        <View style={s.headRow}>
          <Text style={s.head}>Send in Messages</Text>
          {query === null ? (
            <Tappable onPress={() => setQuery("")} accessibilityRole="button" accessibilityLabel="Search people" style={s.search}>
              <Ionicons name="search" size={15} color={rd.muted} />
              <Text style={s.searchText}>Search</Text>
            </Tappable>
          ) : null}
        </View>
        {query !== null ? (
          <TextInput value={query} onChangeText={setQuery} placeholder="Search people" placeholderTextColor={rd.muted} style={s.input} autoFocus />
        ) : null}

        {isPending ? (
          <ActivityIndicator color={rd.green} style={{ marginVertical: 24 }} />
        ) : shown.length === 0 ? (
          <Text style={s.empty}>{query ? "No one by that name." : "Message someone first, or follow people who follow you back."}</Text>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
            {shown.map((p) => {
              const done = sent.has(p.id);
              return (
                <View key={p.id} style={s.person}>
                  {p.avatar ? (
                    <Image source={{ uri: sizedImage(p.avatar, "thumb") }} style={s.face} />
                  ) : (
                    <View style={[s.face, { backgroundColor: faceColor(p.name) }]}>
                      <Text style={s.initials}>{initials(p.name)}</Text>
                    </View>
                  )}
                  <Text style={s.name} numberOfLines={2}>{p.name}</Text>
                  <Tappable
                    onPress={() => sendTo(p.id)}
                    disabled={done || sending !== null}
                    accessibilityRole="button"
                    accessibilityLabel={done ? `Sent to ${p.name}` : `Send to ${p.name}`}
                    style={[s.send, done && s.sent]}
                  >
                    {sending === p.id ? (
                      <ActivityIndicator size="small" color={rd.white} />
                    ) : (
                      <Text style={[s.sendText, done && s.sentText]}>{done ? "Sent ✓" : "Send"}</Text>
                    )}
                  </Tappable>
                </View>
              );
            })}
          </ScrollView>
        )}

        <Text style={[s.head, s.rule]}>Share outside Baylo</Text>
        <View style={{ flexDirection: "row" }}>
          {outside.map((o) => (
            <Tappable key={o.label} onPress={o.onPress} accessibilityRole="button" accessibilityLabel={o.label} style={s.outside}>
              <View style={s.outsideIcon}>{o.icon}</View>
              <Text style={s.outsideText}>{o.label}</Text>
            </Tappable>
          ))}
        </View>
      </Animated.View>
    </Modal>
  );
}

const s = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: rd.sheetScrim },
  sheet: { backgroundColor: rd.white, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingTop: 8, paddingHorizontal: 16, gap: 12 },
  grab: { alignSelf: "stretch", alignItems: "center", paddingVertical: 10, marginVertical: -10 },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: rd.chipLine },
  listing: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: rd.line, borderRadius: 12, padding: 8 },
  thumb: { width: 48, height: 48, borderRadius: 8, overflow: "hidden", backgroundColor: rd.lineSoft },
  title: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  sub: { fontFamily: rf.regular, fontSize: 12, color: rd.muted, marginTop: 1 },
  input: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontFamily: rf.regular, fontSize: 14.5, color: rd.ink, borderWidth: 2, borderStyle: "dashed", borderColor: "#e0d3b8", backgroundColor: "#fffdf6" },
  headRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  head: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  search: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4, paddingLeft: 8 },
  searchText: { fontFamily: rf.regular, fontSize: 13, color: rd.muted },
  empty: { fontFamily: rf.regular, fontSize: 13.5, color: rd.muted, paddingVertical: 8 },
  person: { width: 70, alignItems: "center", gap: 5 },
  face: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  initials: { fontFamily: rf.bold, fontSize: 16, color: rd.ink },
  name: { fontFamily: rf.semi, fontSize: 12, color: rd.ink, textAlign: "center", lineHeight: 14.5, height: 29 },
  send: { alignSelf: "stretch", height: 30, borderRadius: 8, backgroundColor: rd.green, alignItems: "center", justifyContent: "center" },
  sent: { backgroundColor: rd.control },
  sendText: { fontFamily: rf.bold, fontSize: 12.5, color: rd.white },
  sentText: { color: rd.ink },
  rule: { borderTopWidth: 1, borderTopColor: rd.line, paddingTop: 12 },
  outside: { flex: 1, alignItems: "center", gap: 6 },
  outsideIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: rd.lineSoft, alignItems: "center", justifyContent: "center" },
  outsideText: { fontFamily: rf.semi, fontSize: 12, color: rd.ink },
});
