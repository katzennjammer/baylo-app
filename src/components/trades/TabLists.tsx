import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { meetupState } from "../../api/trades";
import type { ActiveTrade, LiveOffer } from "../../api/types";
import { MASCOT } from "../../media/mascots";
import { sizedImage } from "../../media/image-url";
import { rd, rf } from "../../theme/redesign";
import { SwapIcon } from "../icons";
import { OFFER_REPLY_DAYS } from "../offer/copy";
import { Tappable } from "../Tappable";
import * as present from "./present";

/*
 * Boards 4e, 4f and 4g (Nov 2026): the Sent, Active and Done lists of the
 * Trades tab. One row shape for all three: both photos, a title and a line,
 * then a status, steps or a rating, then up to two buttons.
 */

const short = (t: string | null | undefined) => (t ?? "").split(/[,(]/)[0]!.trim();
const lower = (t: string) => (t ? t.charAt(0).toLowerCase() + t.slice(1) : t);
const first = (name: string) => present.firstName(name);

function day(iso: string): string {
  const d = new Date(iso);
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return d.toLocaleDateString("en-US", { weekday: "short" });
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function message(router: ReturnType<typeof useRouter>, c: { id: string; name: string; avatar: string | null }) {
  router.push({ pathname: "/messages/thread", params: { partner: c.id, partnerName: c.name, partnerAvatar: c.avatar ?? "" } });
}

/* ───────────────────────── the shared row ───────────────────────── */

type Btn = { label: string; onPress: () => void; tone?: "green" | "yellow" | "grey" };

function Row({
  give,
  get,
  title,
  sub,
  right,
  children,
  buttons,
  faded = false,
  onPress,
}: {
  give: string | null | undefined;
  get: string | null | undefined;
  title: string;
  sub: string;
  right?: ReactNode;
  children?: ReactNode;
  buttons?: Btn[];
  faded?: boolean;
  onPress?: () => void;
}) {
  return (
    <View style={[s.row, faded && { opacity: 0.7 }]}>
      <Tappable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={`${title}. ${sub}`} style={s.top} pressedStyle={{ opacity: 0.8 }}>
        <Thumb uri={give} />
        <SwapIcon size={16} stroke={2} color={rd.muted} />
        <Thumb uri={get} />
        <View style={{ flex: 1, minWidth: 0, paddingLeft: 4, gap: 2 }}>
          <Text style={s.title} numberOfLines={1}>{title}</Text>
          <Text style={s.sub} numberOfLines={1}>{sub}</Text>
        </View>
        {right}
      </Tappable>
      {children}
      {buttons && buttons.length > 0 ? (
        <View style={{ flexDirection: "row", gap: 8 }}>
          {buttons.map((b) => (
            <Tappable
              key={b.label}
              onPress={b.onPress}
              accessibilityRole="button"
              style={[s.btn, { backgroundColor: b.tone === "green" ? rd.green : b.tone === "yellow" ? rd.yellow : rd.control }]}
              pressedStyle={{ opacity: 0.85 }}
            >
              <Text style={[s.btnText, b.tone === "green" && { color: rd.white }]} numberOfLines={1}>{b.label}</Text>
            </Tappable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Thumb({ uri }: { uri: string | null | undefined }) {
  return (
    <View style={s.thumb}>
      {uri ? <Image source={{ uri: sizedImage(uri, "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
    </View>
  );
}

function Status({ dot, text }: { dot: string; text: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot }} />
      <Text style={s.status}>{text}</Text>
    </View>
  );
}

function Intro({ children }: { children: ReactNode }) {
  return <Text style={s.intro}>{children}</Text>;
}

/* ───────────────────────── 4e · Sent ───────────────────────── */

/** True when a sent offer has news: it was answered while the viewer was away. */
export function sentHasNews(offers: LiveOffer[]): boolean {
  return offers.some((o) => o.direction === "sent" && o.status !== "PENDING");
}

export function SentList({
  offers,
  requests,
  onWithdrawOffer,
  onWithdrawRequest,
}: {
  offers: LiveOffer[];
  /** Swap requests you sent that are still PENDING. */
  requests: ActiveTrade[];
  onWithdrawOffer: (o: LiveOffer) => void;
  onWithdrawRequest: (t: ActiveTrade) => void;
}) {
  const router = useRouter();
  const sent = offers.filter((o) => o.direction === "sent").sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return (
    <View>
      <Intro>{`Offers you sent. Each one stays open for ${OFFER_REPLY_DAYS} days.`}</Intro>
      {sent.map((o) => {
        const p = first(o.counterparty.name);
        const give = o.offeredItems[0];
        const title = `Your ${lower(short(give?.title ?? "item"))} for ${p}'s ${lower(short(o.post.title))}`;
        const fee =
          o.offeredBracket != null && o.targetBracket != null && o.offeredBracket !== o.targetBracket
            ? ` · Bracket ${o.offeredBracket} → ${o.targetBracket}, ${o.bridgeFeePayer === "proposer" ? "bridging fee paid" : `${p} pays the fee`}`
            : "";
        if (o.status === "PENDING") {
          const left = Math.max(0, Math.ceil(OFFER_REPLY_DAYS - (Date.now() - Date.parse(o.createdAt)) / 86_400_000));
          return (
            <Row
              key={o.id}
              give={give?.image}
              get={o.post.image}
              title={title}
              sub={`Sent ${day(o.createdAt)}${fee}`}
              onPress={() => router.push(present.offerHref(o.id) as never)}
              buttons={[
                { label: "Message", onPress: () => message(router, o.counterparty) },
                { label: "Withdraw", onPress: () => onWithdrawOffer(o) },
              ]}
            >
              <Status dot={rd.gold} text={`Waiting for ${p} · ${left === 1 ? "1 day left" : `${left} days left`}`} />
            </Row>
          );
        }
        const accepted = o.status === "ACCEPTED";
        return (
          <Row
            key={o.id}
            give={give?.image}
            get={o.post.image}
            title={title}
            sub={accepted ? `${p} accepted` : `${p} didn't pick this one`}
            faded={!accepted}
            onPress={() => router.push(present.offerHref(o.id) as never)}
          >
            <Status dot={accepted ? rd.green : "#8a8f84"} text={accepted ? "Accepted · see it under Active" : "Not picked"} />
            {accepted ? null : (
              <Tappable onPress={() => router.push({ pathname: "/search", params: { q: short(o.post.title) } })} accessibilityRole="link">
                <Text style={s.link}>{`Find similar ${lower(short(o.post.title))} nearby`}</Text>
              </Tappable>
            )}
          </Row>
        );
      })}
      {requests.map((t) => {
        const p = first(t.counterparty.name);
        const give = t.offeredItem;
        return (
          <Row
            key={t.id}
            give={give?.image}
            get={t.requestedItem.image}
            title={`Your ${lower(short(give?.title ?? "item"))} for ${p}'s ${lower(short(t.requestedItem.title))}`}
            sub={`Swap request · sent ${day(t.createdAt)}`}
            onPress={() => router.push(present.tradeHref(t.id) as never)}
            buttons={[
              { label: "Message", onPress: () => message(router, t.counterparty) },
              { label: "Withdraw", onPress: () => onWithdrawRequest(t) },
            ]}
          >
            <Status dot={rd.gold} text={`Waiting for ${p}`} />
          </Row>
        );
      })}
    </View>
  );
}

/* ───────────────────────── 4f · Active ───────────────────────── */

const ACTIVE_STEPS = ["Agreed", "Meetup set", "At the hub", "Codes swapped"] as const;

export function ActiveList({ trades }: { trades: ActiveTrade[] }) {
  const router = useRouter();
  return (
    <View style={{ flexGrow: 1 }}>
      <Intro>Offers both of you accepted, until you swap codes at the hub.</Intro>
      {trades.map((t) => {
        const p = first(t.counterparty.name);
        const get = t.direction === "sent" ? t.requestedItem : t.offeredItem;
        const give = t.direction === "sent" ? t.offeredItem : t.requestedItem;
        const state = meetupState(t);
        const plan = t.meetup;
        const href = present.tradeHref(t.id);
        // How many steps are done: Agreed is always done here.
        const done = t.status === "CONFIRMING" ? 3 : state === "agreed" ? 2 : 1;
        const when = plan
          ? `${new Date(plan.at).toDateString() === new Date().toDateString() ? "Today" : new Date(plan.at).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}, ${new Date(plan.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })} · ${plan.hub.name}`
          : `Accepted ${day(t.updatedAt)} · no meetup yet`;
        const main: Btn =
          t.status === "CONFIRMING"
            ? { label: "Show code", onPress: () => router.push(href as never), tone: "yellow" }
            : state === "agreed"
              ? { label: "I'm here", onPress: () => router.push(`${href}&here=1` as never), tone: "yellow" }
              : state === "yours-to-answer"
                ? { label: "Answer", onPress: () => router.push(href as never), tone: "green" }
                : plan
                  ? { label: "Open", onPress: () => router.push(href as never), tone: "green" }
                  : { label: "Plan the meetup", onPress: () => router.push(`/trade-meetup?id=${encodeURIComponent(t.id)}` as never), tone: "green" };
        return (
          <Row
            key={t.id}
            give={give?.image}
            get={get?.image}
            title={`With ${p} · ${lower(short(get?.title ?? "trade"))}`}
            sub={plan && state !== "agreed" ? `${when} · ${state === "yours-to-answer" ? "your call" : `waiting for ${p}`}` : when}
            onPress={() => router.push(href as never)}
            buttons={[main, { label: "Message", onPress: () => message(router, t.counterparty) }]}
          >
            <View style={{ flexDirection: "row", gap: 6 }} accessible accessibilityLabel={`Step ${Math.min(done + 1, 4)} of 4: ${ACTIVE_STEPS[Math.min(done, 3)]}`}>
              {ACTIVE_STEPS.map((label, i) => {
                const on = i < done;
                const now = i === done;
                return (
                  <View key={label} style={{ flex: 1, gap: 5 }}>
                    <View style={{ height: 4, borderRadius: 2, backgroundColor: on ? rd.ink : now ? rd.gold : "#dfe4da" }} />
                    <Text style={[s.step, on || now ? { color: rd.ink, fontFamily: rf.bold } : null]} numberOfLines={1}>{label}</Text>
                  </View>
                );
              })}
            </View>
          </Row>
        );
      })}
      <View style={s.note}>
        <Image source={MASCOT.box} contentFit="contain" style={{ width: 44, height: 44 }} accessible={false} />
        <Text style={s.noteText}>Once you both enter your swap codes, the trade moves to Done and you can rate it.</Text>
      </View>
    </View>
  );
}

/* ───────────────────────── 4g · Done ───────────────────────── */

type DoneFilter = "all" | "completed" | "off";
const FILTER_LABEL: Record<DoneFilter, string> = { all: "All", completed: "Completed", off: "Called off" };

export function DoneList({ trades }: { trades: ActiveTrade[] }) {
  const router = useRouter();
  const [filter, setFilter] = useState<DoneFilter>("all");
  const sorted = [...trades].sort((a, b) => Date.parse(b.codesMatchedAt ?? b.updatedAt) - Date.parse(a.codesMatchedAt ?? a.updatedAt));
  const completed = sorted.filter((t) => t.status === "COMPLETED");
  const off = sorted.filter((t) => t.status === "REJECTED" || t.status === "CANCELLED");
  const toRate = completed.filter((t) => !t.myReview);
  const rated = completed.filter((t) => !!t.myReview);
  const show = (k: "completed" | "off") => filter === "all" || filter === k;

  const line = (t: ActiveTrade) => {
    const p = first(t.counterparty.name);
    const at = new Date(t.codesMatchedAt ?? t.updatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const hub = t.safeZoneHub?.name ?? t.meetup?.hub.name ?? null;
    return [`With ${p}`, at, hub ? short(hub) : null].filter(Boolean).join(" · ");
  };
  const deal = (t: ActiveTrade) => {
    const give = t.direction === "sent" ? t.offeredItem : t.requestedItem;
    const get = t.direction === "sent" ? t.requestedItem : t.offeredItem;
    return { give, get, title: `${short(give?.title ?? "Your item")} for ${lower(short(get?.title ?? "their item"))}` };
  };

  return (
    <View>
      <View style={s.doneHead}>
        <Text style={s.intro}>{`${completed.length} ${completed.length === 1 ? "trade" : "trades"} completed · ${off.length} called off`}</Text>
        <Tappable
          onPress={() => setFilter((f) => (f === "all" ? "completed" : f === "completed" ? "off" : "all"))}
          accessibilityRole="button"
          accessibilityLabel={`Showing ${FILTER_LABEL[filter]}. Change`}
          hitSlop={8}
        >
          <Text style={s.filter}>{`${FILTER_LABEL[filter]} ▾`}</Text>
        </Tappable>
      </View>

      {show("completed") && toRate.length > 0 ? <Text style={s.section}>Needs your rating</Text> : null}
      {show("completed")
        ? toRate.map((t) => {
            const d = deal(t);
            const rate = () => router.push(`/rate-trade?id=${encodeURIComponent(t.id)}` as never);
            return (
              <Row
                key={t.id}
                give={d.give?.image}
                get={d.get?.image}
                title={d.title}
                sub={line(t)}
                onPress={rate}
                right={
                  <View style={s.rate}>
                    <Text style={s.rateText}>Rate</Text>
                  </View>
                }
              />
            );
          })
        : null}

      {show("completed") && rated.length > 0 ? <Text style={[s.section, { paddingTop: 14 }]}>Completed</Text> : null}
      {show("completed")
        ? rated.map((t) => {
            const d = deal(t);
            const n = t.myReview!.rating;
            return (
              <Row
                key={t.id}
                give={d.give?.image}
                get={d.get?.image}
                title={d.title}
                sub={line(t)}
                onPress={() => router.push(present.tradeHref(t.id) as never)}
                right={
                  <View style={{ flexDirection: "row", gap: 1 }} accessible accessibilityLabel={`You rated ${n} out of 5`}>
                    {[1, 2, 3, 4, 5].map((i) => (
                      <Ionicons key={i} name={i <= n ? "star" : "star-outline"} size={13} color={i <= n ? rd.gold : "#c9d1c3"} />
                    ))}
                  </View>
                }
              />
            );
          })
        : null}

      {show("off") && off.length > 0 ? <Text style={[s.section, { paddingTop: 14 }]}>Called off</Text> : null}
      {show("off")
        ? off.map((t) => {
            const d = deal(t);
            const p = first(t.counterparty.name);
            const at = new Date(t.updatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" });
            return (
              <Row
                key={t.id}
                give={d.give?.image}
                get={d.get?.image}
                title={d.title}
                sub={`${t.status === "REJECTED" ? `${p} declined` : "Called off"} · ${at}`}
                faded
                onPress={() => router.push(present.tradeHref(t.id) as never)}
              />
            );
          })
        : null}

      <Tappable onPress={() => router.push("/trades-history" as never)} accessibilityRole="link" style={{ alignItems: "center", paddingTop: 10, paddingBottom: 18 }}>
        <Text style={s.link}>See all finished trades</Text>
      </Tappable>
    </View>
  );
}

const s = StyleSheet.create({
  intro: { fontFamily: rf.regular, fontSize: 13, color: rd.ink2, paddingBottom: 4 },
  row: { gap: 10, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: rd.lineSoft },
  top: { flexDirection: "row", alignItems: "center", gap: 8 },
  thumb: { width: 48, height: 48, borderRadius: 10, overflow: "hidden", backgroundColor: rd.field },
  title: { fontFamily: rf.bold, fontSize: 14.5, color: rd.ink },
  sub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  status: { fontFamily: rf.bold, fontSize: 12.5, color: rd.ink },
  btn: { flex: 1, borderRadius: 10, padding: 10, alignItems: "center" },
  btnText: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  link: { fontFamily: rf.bold, fontSize: 14, color: rd.green },
  step: { fontFamily: rf.semi, fontSize: 11.5, color: rd.muted },
  note: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 18, borderWidth: 1, borderColor: rd.line, borderRadius: 12, padding: 12 },
  noteText: { flex: 1, fontFamily: rf.regular, fontSize: 13, lineHeight: 18, color: rd.ink2 },
  doneHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  filter: { fontFamily: rf.semi, fontSize: 13, color: rd.ink2 },
  section: { fontFamily: rf.bold, fontSize: 12.5, color: rd.muted, paddingTop: 2 },
  rate: { backgroundColor: rd.green, borderRadius: 8, paddingVertical: 7, paddingHorizontal: 12 },
  rateText: { fontFamily: rf.bold, fontSize: 13, color: rd.white },
});
