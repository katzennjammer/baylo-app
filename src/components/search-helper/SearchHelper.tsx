import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CONDITIONS, useBrowse, type BrowseFilters } from "../../api/browse";
import { useReach } from "../../api/offer";
import { CATEGORY_LABELS } from "../../api/post";
import type { Item } from "../../api/types";
import { useSession } from "../../auth/session";
import { bracketOf } from "../../lib/brackets";
import { businessCategoryLabel } from "../../lib/business-category";
import { bracketsBeyondReach } from "../../lib/gap";
import { useListingPlace } from "../../lib/listing-distance";
import { marketplaceWithFilters } from "../../lib/marketplace-link";
import { MASCOT } from "../../media/mascots";
import { sizedImage } from "../../media/image-url";
import {
  chipsOf,
  matchSearch,
  talkReply,
  toBrowseFilters,
  valueChipLabel,
  withoutChip,
  type HelperChip,
  type HelperFilters,
} from "../../search-helper/match";
import { addHelperTurn, clearHelperChat, updateHelperTurn, useHelperState, type HelperTurn } from "../../search-helper/store";
import { rd, rf } from "../../theme/redesign";
import { RdArrowRight, RdClose } from "../market/glyphs";
import { Tappable } from "../Tappable";

/**
 * "Need help?" — the floating helper (board 1k, redesign phase 2).
 *
 * A round white button with a green ring and Chiggy holding the magnifier,
 * "Need help?" beside it, at the bottom right of Home and Market. Tapping it
 * opens a floating chat-style panel over the page, and the button turns into
 * a dark ×.
 *
 * ── IT LOOKS LIKE A CHAT; IT IS STILL THE KEYWORD HELPER ────────────────────
 *
 * Underneath it is the same free matcher as before (src/search-helper/
 * match.ts): no model, no API credit, nothing made up. The "replies" are just
 * what it understood, as chips you can remove with ×, and the listings that
 * match, from the ordinary GET /api/v1/browse. "See all in Market" opens
 * Market with the same filters.
 *
 * It holds one question at a time (the store keeps the last one), so
 * reopening shows the last search instead of an empty panel.
 */
export function SearchHelper({
  onSeeAll,
  bottom,
}: {
  /**
   * How far up from the screen's bottom edge the button sits. Market passes
   * the floating dock's height (30 Nov 2026) so the button floats just above
   * it; omitted, it sits 22 above the edge as before.
   */
  bottom?: number;
  /**
   * What "See all" does. Market passes its own setter so the grid under the
   * panel changes in place; elsewhere it navigates to Market.
   */
  onSeeAll?: (filters: BrowseFilters) => void;
  /** Kept for older callers; the button is always the round one now. */
  collapsed?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // Just Chiggy until tapped (29 Nov 2026): the first tap shows "Need
  // help?", a second tap on either opens the chat. The label hides again
  // after a few seconds so it never sits over the feed while you scroll.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), ARMED_MS);
    return () => clearTimeout(t);
  }, [armed]);
  const openPanel = useCallback(() => {
    setArmed(false);
    setOpen(true);
  }, []);
  return (
    <>
      {/* Hidden while the panel is up: the panel draws its own × here. */}
      {!open ? (
        <View style={[s.fabWrap, bottom !== undefined && { bottom }]} pointerEvents="box-none">
          {armed ? (
            <Tappable
              onPress={openPanel}
              accessibilityRole="button"
              accessibilityLabel="Need help? Open Help me find"
              style={s.fabLabel}
              pressedStyle={{ opacity: 0.85 }}
            >
              <Text style={s.fabLabelText}>Need help?</Text>
            </Tappable>
          ) : null}
          <Tappable
            onPress={() => (armed ? openPanel() : setArmed(true))}
            onLongPress={openPanel}
            accessibilityRole="button"
            accessibilityLabel="Chiggy, help me find something"
            accessibilityHint={armed ? "Opens Help me find" : "Tap again to open Help me find"}
            style={s.fab}
            pressedStyle={{ opacity: 0.85 }}
          >
            <Image source={MASCOT.search} contentFit="contain" style={s.fabDuck} accessible={false} />
          </Tappable>
        </View>
      ) : null}
      {open ? <HelperPanel onClose={() => setOpen(false)} onSeeAll={onSeeAll} lift={bottom} /> : null}
    </>
  );
}

const ARMED_MS = 4000;

/**
 * The keyboard's height, 0 when it is down. The panel is placed from this
 * itself rather than through KeyboardAvoidingView: on Android a fixed-height
 * panel inside a shrinking view was pushed up past the top of the screen.
 */
function useKeyboardHeight(): number {
  const [h, setH] = useState(0);
  useEffect(() => {
    const showEvt = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvt = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const a = Keyboard.addListener(showEvt, (e) => setH(e.endCoordinates.height));
    const b = Keyboard.addListener(hideEvt, () => setH(0));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);
  return h;
}

const QUICK: readonly { label: string; query: string }[] = [
  { label: "From shops", query: "from shops" },
  { label: "Fresh food", query: "fresh food" },
  { label: "Like new", query: "like new" },
];

function HelperPanel({
  onClose,
  onSeeAll,
  lift,
}: {
  onClose: () => void;
  onSeeAll?: (filters: BrowseFilters) => void;
  /** See SearchHelper `bottom`. */
  lift?: number;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { session } = useSession();
  const viewerId = session?.user.id ?? null;
  const chat = useHelperState(viewerId);
  const [draft, setDraft] = useState("");
  const inputRef = useRef<TextInput>(null);
  const scroller = useRef<ScrollView>(null);

  useEffect(() => {
    if (chat.turns.length > 0) return;
    const t = setTimeout(() => inputRef.current?.focus(), 250);
    return () => clearTimeout(t);
    // Once, on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = useCallback(
    (text: string) => {
      const trimmed = text.trim().slice(0, 200);
      if (!trimmed) return;
      setDraft("");
      addHelperTurn(viewerId, trimmed, matchSearch(trimmed));
      setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 120);
    },
    [viewerId],
  );

  const setFilters = useCallback((turn: HelperTurn, filters: HelperFilters) => {
    updateHelperTurn(turn.id, { ...turn.match, filters });
  }, []);

  const seeAll = useCallback(
    (filters: HelperFilters) => {
      const browse = toBrowseFilters(filters);
      onClose();
      if (onSeeAll) onSeeAll(browse);
      else router.push(marketplaceWithFilters(browse));
    },
    [onClose, onSeeAll, router],
  );

  const openItem = useCallback(
    (item: Item) => {
      onClose();
      router.push({ pathname: "/item", params: { id: item.id } });
    },
    [onClose, router],
  );

  const turns = chat.turns;
  const keyboard = useKeyboardHeight();
  const bottom = lift ?? 22 + insets.bottom;
  // Keyboard up: sit just above it and shrink to fit under the status bar.
  // Keyboard down: sit above the × as on the board.
  //
  // Whether Android also shrinks the window for the keyboard differs by
  // device and setting, so measure: whatever the window already gave up is
  // not counted twice.
  const [box, setBox] = useState({ h: height, full: height });
  const overlap = Math.max(0, keyboard - (box.full - box.h));
  const panelBottom = keyboard > 0 ? overlap + 8 : bottom + 58 + 16;
  const panelHeight = Math.max(200, Math.min(560, box.h - insets.top - 12 - panelBottom));

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={s.scrim} onPress={onClose} accessibilityLabel="Close Help me find" />
      <View
        style={StyleSheet.absoluteFill}
        pointerEvents="box-none"
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          setBox((b) => ({ h, full: Math.max(b.full === height && b.h === height ? h : b.full, h) }));
        }}
      >
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <View
            style={[s.panel, { bottom: panelBottom, height: panelHeight }]}
            accessibilityViewIsModal
            accessibilityLabel="Help me find"
          >
            <View style={s.head}>
              <Image source={MASCOT.search} contentFit="contain" style={s.headDuck} accessibilityLabel="Chiggy" />
              <View style={{ flex: 1 }}>
                <Text style={s.headTitle}>Help me find</Text>
                <Text style={s.headSub}>Tell Chiggy what you need</Text>
              </View>
              {turns.length > 0 ? (
                <Tappable
                  onPress={() => clearHelperChat(viewerId)}
                  accessibilityRole="button"
                  accessibilityLabel="Start a new chat"
                  hitSlop={6}
                  style={s.newChat}
                  pressedStyle={{ opacity: 0.7 }}
                >
                  <Text style={s.newChatText}>New chat</Text>
                </Tappable>
              ) : null}
              <Tappable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={6} style={s.headClose}>
                <RdClose size={14} color={rd.ink} w={2.6} />
              </Tappable>
            </View>

            <ScrollView
              ref={scroller}
              style={s.body}
              contentContainerStyle={s.bodyContent}
              keyboardShouldPersistTaps="handled"
              onContentSizeChange={() => (turns.length > 0 ? scroller.current?.scrollToEnd({ animated: false }) : undefined)}
            >
              <Bot>
                <Text style={s.botText}>
                  Hi! What are you looking for? Try &quot;bike&quot; or &quot;cheap kitchen stuff&quot;.
                </Text>
              </Bot>
              {turns.map((turn) => (
                <Turn
                  key={turn.id}
                  turn={turn}
                  viewerId={viewerId}
                  onSetFilters={(filters) => setFilters(turn, filters)}
                  onOpen={openItem}
                  onSeeAll={() => seeAll(turn.match.filters)}
                />
              ))}
            </ScrollView>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.quick} style={{ flexGrow: 0 }}>
              {QUICK.map((q) => (
                <Tappable
                  key={q.label}
                  onPress={() => run(q.query)}
                  accessibilityRole="button"
                  style={s.quickChip}
                  pressedStyle={{ opacity: 0.7 }}
                >
                  <Text style={s.quickText}>{q.label}</Text>
                </Tappable>
              ))}
            </ScrollView>

            <View style={s.inputRow}>
              <TextInput
                ref={inputRef}
                value={draft}
                onChangeText={setDraft}
                onSubmitEditing={() => run(draft)}
                returnKeyType="send"
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={200}
                placeholder="Type what you need…"
                placeholderTextColor={rd.muted}
                style={s.input}
                accessibilityLabel="What are you looking for?"
              />
              <Tappable
                onPress={() => run(draft)}
                disabled={!draft.trim()}
                accessibilityRole="button"
                accessibilityLabel="Send"
                style={[s.send, !draft.trim() && { opacity: 0.5 }]}
                pressedStyle={{ opacity: 0.8 }}
              >
                <RdArrowRight size={18} color={rd.white} />
              </Tappable>
            </View>
          </View>
        </View>
      </View>

      {/* The button, now showing close. Under the keyboard it would be
          hidden anyway; the panel's own × still closes. */}
      {keyboard === 0 ? (
        <Tappable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close helper"
          style={[s.closeFab, { bottom }]}
          pressedStyle={{ opacity: 0.85 }}
        >
          <RdClose size={22} color={rd.white} w={2.6} />
        </Tappable>
      ) : null}
    </Modal>
  );
}

/** One question and Chiggy's answer, in the chat. */
function Turn({
  turn,
  viewerId,
  onSetFilters,
  onOpen,
  onSeeAll,
}: {
  turn: HelperTurn;
  viewerId: string | null;
  onSetFilters: (filters: HelperFilters) => void;
  onOpen: (item: Item) => void;
  onSeeAll: () => void;
}) {
  const match = turn.match;
  const chips = chipsOf(match.filters);
  return (
    <>
      <View style={s.me}>
        <Text style={s.meText}>{turn.text}</Text>
      </View>
      {match.talk ? (
        <Bot>
          <Text style={s.botText}>{talkReply(match.talk)}</Text>
        </Bot>
      ) : !match.understood ? (
        <Bot>
          <Text style={s.botText}>
            Hmm, I&apos;m not sure what to look for there. Try the name of a thing, like &quot;bike&quot; or &quot;rice
            cooker&quot;, or add &quot;cheap&quot;, &quot;like new&quot; or &quot;from shops&quot;. Or tap a chip below.
          </Text>
        </Bot>
      ) : chips.length === 0 ? (
        <Bot>
          <Text style={s.botText}>Nothing left to search by. Type a new search below.</Text>
        </Bot>
      ) : (
        <Bot wide>
          <Text style={s.botText}>Here&apos;s what I looked for. Tap × to drop one:</Text>
          <View style={s.chips}>
            {chips.map((chip) => (
              <Tappable
                key={chip.key}
                onPress={() => onSetFilters(withoutChip(match.filters, chip))}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${chipLabel(chip)}`}
                style={s.chip}
                pressedStyle={{ opacity: 0.8 }}
              >
                <Text style={s.chipText}>{chipLabel(chip)}</Text>
                <RdClose size={11} color={rd.white} w={3} />
              </Tappable>
            ))}
          </View>
          {match.ignored.length > 0 ? <Text style={s.note}>{`Didn't use: ${match.ignored.join(", ")}`}</Text> : null}
          {match.notes.map((n) => (
            <Text key={n} style={s.note}>
              {n}
            </Text>
          ))}
          <Results filters={match.filters} viewerId={viewerId} onOpen={onOpen} onSeeAll={onSeeAll} />
        </Bot>
      )}
    </>
  );
}

function Bot({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return <View style={[s.bot, wide && s.botWide]}>{children}</View>;
}

function chipLabel(chip: HelperChip): string {
  switch (chip.kind) {
    case "category":
      return CATEGORY_LABELS[chip.value] ?? chip.value;
    case "value":
      return valueChipLabel(chip.min, chip.max);
    case "condition":
      return CONDITIONS.find((c) => c.value === chip.value)?.label ?? chip.value;
    case "shops":
      return "From shops";
    case "shopType":
      return businessCategoryLabel(chip.value);
    case "perishable":
      return "Fresh food";
    case "q":
      return `"${chip.value}"`;
  }
}

/** How many result cards the reply shows before "See all". */
const PREVIEW_COUNT = 6;

/**
 * The reply's results: "3 you can offer on", a row of small cards, and
 * "See all 3 in Market ›". From the same query Market would run.
 */
function Results({
  filters,
  viewerId,
  onOpen,
  onSeeAll,
}: {
  filters: HelperFilters;
  viewerId: string | null;
  onOpen: (item: Item) => void;
  onSeeAll: () => void;
}) {
  const browseFilters = useMemo(() => toBrowseFilters(filters), [filters]);
  const { items, hasNextPage, isPending, isError, refetch } = useBrowse(browseFilters);
  const { gridReach } = useReach();

  if (isPending && items.length === 0) return <ActivityIndicator color={rd.green} style={{ alignSelf: "flex-start" }} />;
  if (isError && items.length === 0) {
    return (
      <Tappable onPress={() => void refetch()} accessibilityRole="button">
        <Text style={s.note}>Couldn&apos;t load results. Tap to try again.</Text>
      </Tappable>
    );
  }
  if (items.length === 0) {
    const onlyWord = filters.q !== null && chipsOf(filters).length === 1;
    return (
      <Text style={s.botText}>
        {onlyWord
          ? `No listings mention "${filters.q}" yet. Try a broader word, like "shoes" or "kitchen", or a chip below.`
          : "Nothing matches all of that yet. Tap × on a chip to widen it."}
      </Text>
    );
  }
  const beyond = (i: Item) =>
    gridReach != null && i.valueLeaves !== null && i.owner.id !== viewerId
      ? bracketsBeyondReach(i.valueLeaves, gridReach) > 0
      : false;
  const reachable = items.filter((i) => !beyond(i));
  const shown = (reachable.length > 0 ? reachable : items).slice(0, PREVIEW_COUNT);
  const total = `${items.length}${hasNextPage ? "+" : ""}`;
  const heading =
    gridReach != null && reachable.length > 0
      ? `${reachable.length}${hasNextPage ? "+" : ""} you can offer on`
      : `${total} ${items.length === 1 && !hasNextPage ? "result" : "results"}`;
  return (
    <>
      <Text style={s.resultsHead}>{heading}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {shown.map((item) => (
          <ResultCard key={item.id} item={item} onPress={onOpen} />
        ))}
      </ScrollView>
      <Tappable onPress={onSeeAll} accessibilityRole="button" hitSlop={6} style={{ alignSelf: "flex-start" }}>
        <Text style={s.seeAll}>{`See all ${total} in Market ›`}</Text>
      </Tappable>
    </>
  );
}

function ResultCard({ item, onPress }: { item: Item; onPress: (item: Item) => void }) {
  const cover = item.images[0];
  const bracket = item.valueLeaves !== null ? bracketOf(item.valueLeaves) : null;
  const area = useListingPlace(item);
  return (
    <Tappable onPress={() => onPress(item)} accessibilityRole="button" accessibilityLabel={item.title} style={s.card}>
      <View style={s.cardPhoto}>
        {cover ? <Image source={{ uri: sizedImage(cover, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
        {bracket !== null ? (
          <View style={s.cardBadge}>
            <Text style={s.cardBadgeText}>{`B${bracket}`}</Text>
          </View>
        ) : null}
      </View>
      <Text style={s.cardTitle} numberOfLines={1}>
        {item.title}
      </Text>
      {area ? (
        <Text style={s.cardMeta} numberOfLines={1}>
          {area}
        </Text>
      ) : null}
    </Tappable>
  );
}

/**
 * Bottom padding a scrolling screen adds so its last row is never under the
 * button: the 60 circle, its 22 margin, and room above it.
 */
export const SEARCH_HELPER_CLEARANCE = 60 + 22 + 16;

const s = StyleSheet.create({
  fabWrap: {
    position: "absolute",
    right: 14,
    bottom: 22,
    zIndex: 5,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  fabLabel: {
    backgroundColor: rd.white,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    elevation: 4,
    shadowColor: rd.ink,
    shadowOpacity: 0.18,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 4 },
  },
  fabLabelText: { fontFamily: rf.bold, fontSize: 13, color: rd.ink },
  fab: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: rd.white,
    borderWidth: 3,
    borderColor: rd.green,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    elevation: 6,
    shadowColor: rd.green,
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 6 },
  },
  fabDuck: { width: 50, height: 50 },
  scrim: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(18,20,15,0.12)" },
  panel: {
    position: "absolute",
    left: 12,
    right: 12,
    backgroundColor: rd.white,
    borderRadius: 22,
    overflow: "hidden",
    elevation: 12,
    shadowColor: "#000",
    shadowOpacity: 0.28,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 16 },
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: rd.lineSoft,
  },
  headDuck: { width: 40, height: 40 },
  headTitle: { fontFamily: rf.bold, fontSize: 15.5, color: rd.ink },
  headSub: { fontFamily: rf.regular, fontSize: 12, color: rd.muted },
  headClose: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: rd.field,
    alignItems: "center",
    justifyContent: "center",
  },
  body: { flex: 1, backgroundColor: rd.canvas },
  bodyContent: { paddingHorizontal: 14, paddingVertical: 12, gap: 10 },
  bot: {
    alignSelf: "flex-start",
    maxWidth: "85%",
    backgroundColor: rd.white,
    borderWidth: 1,
    borderColor: rd.line,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderBottomRightRadius: 16,
    borderBottomLeftRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  botWide: { maxWidth: "92%", paddingVertical: 10 },
  botText: { fontFamily: rf.regular, fontSize: 14, lineHeight: 19, color: rd.ink },
  me: {
    alignSelf: "flex-end",
    maxWidth: "80%",
    backgroundColor: rd.green,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  meText: { fontFamily: rf.regular, fontSize: 14, lineHeight: 19, color: rd.white },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 5 },
  newChat: { borderRadius: 999, borderWidth: 1, borderColor: rd.chipLine, paddingHorizontal: 10, paddingVertical: 5, marginRight: 8 },
  newChatText: { fontFamily: rf.semi, fontSize: 12.5, color: rd.ink },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: rd.ink,
    borderRadius: 999,
    paddingLeft: 10,
    paddingRight: 8,
    paddingVertical: 4,
  },
  chipText: { fontFamily: rf.semi, fontSize: 12.5, color: rd.white },
  note: { fontFamily: rf.regular, fontSize: 12, color: rd.muted },
  resultsHead: { fontFamily: rf.bold, fontSize: 13, color: rd.ink },
  seeAll: { fontFamily: rf.bold, fontSize: 13.5, color: rd.green },
  card: { width: 104 },
  cardPhoto: { width: 104, height: 86, borderRadius: 10, overflow: "hidden", backgroundColor: rd.control },
  cardBadge: {
    position: "absolute",
    left: 5,
    bottom: 5,
    backgroundColor: rd.scrimBadge,
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  cardBadgeText: { fontFamily: rf.bold, fontSize: 10.5, color: rd.white },
  cardTitle: { fontFamily: rf.bold, fontSize: 12, color: rd.ink, marginTop: 3 },
  cardMeta: { fontFamily: rf.regular, fontSize: 11, color: rd.muted },
  quick: { gap: 6, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 },
  quickChip: { borderWidth: 1, borderColor: rd.chipLine, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  quickText: { fontFamily: rf.semi, fontSize: 12.5, color: rd.ink },
  inputRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingTop: 6, paddingBottom: 12 },
  input: {
    flex: 1,
    backgroundColor: rd.field,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontFamily: rf.regular,
    fontSize: 14,
    color: rd.ink,
  },
  send: { width: 40, height: 40, borderRadius: 20, backgroundColor: rd.green, alignItems: "center", justifyContent: "center" },
  closeFab: {
    position: "absolute",
    right: 14,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: rd.ink,
    alignItems: "center",
    justifyContent: "center",
    elevation: 8,
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 6 },
  },
});
