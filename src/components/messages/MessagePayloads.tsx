import React, { useEffect, useState } from "react";
import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Tappable } from "../Tappable";
import type { ActiveTrade, LiveOffer } from "../../api/types";
import { meetupPlanExpired, meetupPlanPassed } from "../../api/trades";
import { serverNow } from "../../lib/server-time";
import * as copy from "../trades/copy";
import type { CardSide } from "../trades/present";
import { giveGet } from "../../lib/trade-sides";
import { ChatOfferCard } from "./ChatOfferCard";
import { Ticket } from "../paper-kit";

import { color, font, radius, textStyle, type } from "../../theme/tokens";
import { sizedImage } from "../../media/image-url";
import { MASCOT } from "../../media/mascots";
import { bracketOf } from "../../lib/brackets";
import { rd, rf } from "../../theme/redesign";
import {
  cacheMeasuredChatImageSize,
  chatImageFrame,
  getMeasuredChatImageSize,
  validChatImageDimensions,
  type ChatImageDimensions,
} from "./chat-image-sizing";

export type MessagePayload = Record<string, unknown> & {
  type?: string;
};

function asJsonObject(content: string): MessagePayload | null {
  try {
    const parsed = JSON.parse(content);
    return parsed && typeof parsed === "object" && "type" in parsed ? (parsed as MessagePayload) : null;
  } catch {
    return null;
  }
}

/**
 * Give / get for an offer card drawn from its chat payload, once the offer has
 * left the live list. The offer message is always written by the offer's
 * sender, so `mine` IS "the viewer is the sender"; giveGet() does the rest.
 */
export function offerPayloadSides(parsed: MessagePayload, mine: boolean): { give: CardSide; get: CardSide } {
  const offeredItems = Array.isArray(parsed.offeredItems) ? parsed.offeredItems : [];
  const firstOffered = offeredItems.find(
    (item: unknown): item is { title: string; imageUrl?: unknown } =>
      typeof item === "object" && !!item && "title" in item && typeof item.title === "string",
  );
  const offeredLeaves = typeof parsed.offeredLeaves === "number" ? parsed.offeredLeaves : 0;
  const postTitle = typeof parsed.postItem === "string"
    ? parsed.postItem
    : typeof parsed.postItem === "object" && parsed.postItem && "title" in parsed.postItem && typeof parsed.postItem.title === "string"
      ? parsed.postItem.title
      : copy.tradeCard.unnamed;
  const postImage = typeof parsed.postItem === "object" && parsed.postItem && "imageUrl" in parsed.postItem && typeof parsed.postItem.imageUrl === "string"
    ? parsed.postItem.imageUrl
    : null;
  const offeredSide: CardSide = firstOffered
    ? {
        image: typeof firstOffered.imageUrl === "string" ? firstOffered.imageUrl : null,
        title: offeredLeaves > 0
          ? copy.tradeCard.itemPlusLeaves(firstOffered.title, offeredLeaves)
          : offeredItems.length > 1
            ? copy.tradeCard.itemPlusMore(firstOffered.title, offeredItems.length - 1)
            : firstOffered.title,
        leaves: false,
      }
    : offeredLeaves > 0
      ? { image: null, title: copy.tradeCard.leaves(offeredLeaves), leaves: true }
      : { image: null, title: copy.tradeCard.unnamed, leaves: false };
  const postSide: CardSide = { image: postImage, title: postTitle, leaves: false };
  return giveGet(mine, { offered: offeredSide, requested: postSide });
}

/** One line for a list row: runs of whitespace (newlines included) become one space, as the server's describeMessage() does. */
function flatPreview(content: string): string {
  const flat = content.replace(/\s+/g, " ").trim();
  return flat.length > 60 ? `${flat.slice(0, 60)}…` : flat;
}

export function previewFromContent(content: string, fromMe: boolean): string {
  const parsed = asJsonObject(content);
  if (!parsed) {
    return flatPreview(content);
  }

  switch (parsed.type) {
    case "offer":
      return fromMe ? "You sent a trade offer" : "Sent a trade offer";
    case "offer_update":
      return String(parsed.status ?? "updated").toUpperCase() === "ACCEPTED" ? "Offer accepted"
        : String(parsed.status ?? "updated").toUpperCase() === "DECLINED" ? (parsed.countered === true ? "Counter-offer sent" : "Offer declined")
        : String(parsed.status ?? "updated").toUpperCase() === "WITHDRAWN" ? "Offer withdrawn" : "Offer updated";
    case "meetup_update":
      return typeof parsed.hubName === "string" && parsed.hubName ? `Meetup suggested: ${parsed.hubName}` : "Meetup suggested";
    case "trade_completed":
      return "Trade completed";
    case "shared_post":
      return `Shared: ${parsed.postItem ?? "a post"}`;
    case "story_reply":
      return typeof parsed.reaction === "string"
        ? `${parsed.reaction} ${fromMe ? "You reacted to their story" : "Reacted to your story"}`
        : `${fromMe ? "You replied to their story" : "Replied to your story"}: ${flatPreview(String(parsed.text ?? ""))}`;
    case "image":
      return "Sent an image";
    case "voice":
      return "Sent a voice message";
    default:
      return flatPreview(content);
  }
}

export function renderMessageBody({
  content,
  mine,
  onImagePress,
  onOfferPress,
  onRatePress,
  onSharedPostPress,
  offerDetails,
  tradeDetails,
  partnerName = "them",
  partnerId = null,
  offerTradeId = null,
  offerTrade = null,
  onOpenTrade,
  onImHere,
  onSuggestMeetup,
  onRescheduleMeetup,
  meetupNow = serverNow(),
  contentMax = Number.POSITIVE_INFINITY,
  screenWidth = Number.POSITIVE_INFINITY,
  onImageSizeChange,
}: {
  content: string;
  mine: boolean;
  onImagePress?: (url: string) => void;
  onOfferPress?: (offerId: string) => void;
  onRatePress?: (tradeId: string) => void;
  /** A shared listing card opens the listing. */
  onSharedPostPress?: (itemId: string) => void;
  offerDetails?: LiveOffer;
  tradeDetails?: ActiveTrade;
  /** The other person in the thread — the offer card's "from" when it is theirs. */
  partnerName?: string;
  /**
   * The other person's id: an offer_update was done by THEM when its actor is
   * this id. (The check used the trade row, which this screen never passed, so
   * every decline read "You declined the offer" -- even theirs.)
   */
  partnerId?: string | null;
  /** For an offer: the trade it became, from the thread's offer_update rows. */
  offerTradeId?: string | null;
  /** For an offer: that trade's current row, when the thread holds it (`chatTradeFor()`). */
  offerTrade?: ActiveTrade | null;
  onOpenTrade?: (tradeId: string) => void;
  /** An agreed meetup card's I'm here: the trade screen, asking "Are you at the hub?". */
  onImHere?: (tradeId: string) => void;
  /** An agreed meetup card's Suggest another: the meetup picker. */
  onSuggestMeetup?: (tradeId: string) => void;
  /** An expired meetup card's free reschedule action. */
  onRescheduleMeetup?: (tradeId: string) => void;
  /** Server-corrected clock used to update an open chat as plans expire. */
  meetupNow?: number;
  /**
   * The room inside a bubble, in px (`useBubbleContentMax()`). Media below is
   * min(its fixed width, this), so a narrow phone shrinks it rather than
   * letting it overflow. Omitted, the fixed widths apply unchanged.
   */
  contentMax?: number;
  screenWidth?: number;
  onImageSizeChange?: () => void;
}) {
  const parsed = asJsonObject(content);

  if (!parsed) {
    return <Text style={[styles.text, mine ? styles.mineText : styles.theirText]}>{content}</Text>;
  }

  switch (parsed.type) {
    case "offer": {
      const offerId = typeof parsed.offerId === "string" ? parsed.offerId : null;

      return (
        <ChatOfferCard
          mine={mine}
          partnerName={partnerName}
          status={typeof parsed.status === "string" ? parsed.status : "PENDING"}
          live={offerDetails}
          fallback={offerPayloadSides(parsed, mine)}
          message={typeof parsed.userMessage === "string" && parsed.userMessage.trim() ? parsed.userMessage : null}
          tradeId={offerTradeId}
          trade={offerTrade}
          onOpen={() => (offerId ? onOfferPress?.(offerId) : undefined)}
          onOpenTrade={(id) => onOpenTrade?.(id)}
        />
      );
    }
    case "offer_update": {
      const status = typeof parsed.status === "string" ? parsed.status : "updated";
      const tradeId = typeof parsed.tradeId === "string" ? parsed.tradeId : null;
      const actorId = typeof parsed.accepterId === "string" ? parsed.accepterId : null;
      const actorName = typeof parsed.accepterName === "string" && parsed.accepterName.trim()
        ? parsed.accepterName.trim()
        : typeof parsed.actorName === "string" && parsed.actorName.trim()
          ? parsed.actorName.trim()
          : tradeDetails?.counterparty.name ?? "They";
      const proposerName = typeof parsed.proposerName === "string" ? parsed.proposerName : "your partner";
      const completed = status === "ACCEPTED" && tradeDetails?.status === "COMPLETED";
      const byThem = !!actorId && actorId === (partnerId ?? tradeDetails?.counterparty.id);
      const label = completed
        ? "Trade completed"
        : status === "ACCEPTED"
          ? byThem ? `${actorName} accepted your offer` : `You accepted ${proposerName}'s offer`
          : status === "DECLINED" && parsed.countered === true
            ? byThem ? `${actorName} countered your offer` : "You sent a counter-offer"
          : status === "DECLINED"
            ? byThem ? `${actorName} declined your offer` : "You declined the offer"
          : status === "WITHDRAWN"
            ? byThem ? `${actorName} withdrew their offer` : "You withdrew your offer"
            : `${actorName} updated your offer`;
      // An event, not a message: a plain centred line (redesign, Nov 2026).
      return (
        <View style={styles.eventLine}>
          <Text style={styles.statusText}>{label}</Text>
          {status === "ACCEPTED" && tradeId && !completed && onOfferPress ? (
            <Tappable onPress={() => onOfferPress(tradeId)} accessibilityRole="link" accessibilityLabel="Open trade" hitSlop={8}>
              <Text style={styles.statusLink}>Open trade</Text>
            </Tappable>
          ) : null}
        </View>
      );
    }
    case "meetup_update": {
      // A new meetup suggestion (1 Dec 2026): who suggested where and when,
      // with a link to the trade where it is agreed or answered.
      const tradeId = typeof parsed.tradeId === "string" ? parsed.tradeId : null;
      const actorId = typeof parsed.actorId === "string" ? parsed.actorId : null;
      const byThem = !!actorId && actorId === partnerId;
      const name = typeof parsed.actorName === "string" && parsed.actorName.trim()
        ? parsed.actorName.trim().split(/\s+/)[0]
        : partnerName;
      const hub = typeof parsed.hubName === "string" && parsed.hubName ? parsed.hubName : "a hub";
      const when = typeof parsed.at === "string" ? meetupWhen(parsed.at) : null;
      const at = typeof parsed.at === "string" ? new Date(parsed.at) : null;
      const plan = tradeDetails?.meetup ?? null;
      const live = !!tradeDetails && (tradeDetails.status === "ACCEPTED" || tradeDetails.status === "CONFIRMING");
      // This suggestion is still the plan when the trade's plan matches it.
      const current = !!plan && typeof parsed.at === "string" && Date.parse(plan.at) === Date.parse(parsed.at) && plan.hub.name === hub;
      const expired =
        !!plan &&
        current &&
        tradeDetails?.status === "ACCEPTED" &&
        // Agreed: a day of grace for a late meetup. Unanswered: once its time
        // passes nobody can agree to it (9 Dec 2026, matching the server).
        (plan.agreedAt ? meetupPlanExpired(plan.at, meetupNow) : meetupPlanPassed(plan.at, meetupNow));
      const agreed = current && !!plan?.agreedAt && !expired;
      const title = expired
        ? "Meetup time passed"
        : agreed
          ? "Meetup agreed by both of you"
          : `${byThem ? `${name} suggested` : "You suggested"} a meetup`;
      const sub = [hub, when].filter(Boolean).join(" · ");
      // Board 14 (3 Dec 2026): a stub card, the date on a green stub, then
      // ticket buttons while this is still the plan.
      return (
        <View style={styles.meetCard}>
          <View style={[styles.meetStub, { backgroundColor: expired ? "#9a9384" : agreed ? "#24603a" : current ? "#a3601a" : "#9a9384" }]}>
            {at && !Number.isNaN(at.getTime()) ? (
              <>
                <Text style={styles.meetStubSmall}>{["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"][at.getDay()]}</Text>
                <Text style={styles.meetStubBig}>{at.getDate()}</Text>
                <Text style={styles.meetStubSmall}>{["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"][at.getMonth()]}</Text>
              </>
            ) : (
              <Text style={styles.meetStubSmall}>MEET</Text>
            )}
          </View>
          <View style={styles.meetPerf} />
          <View style={styles.meetBody}>
            <Text style={styles.meetTitle}>{title}</Text>
            <Text style={styles.meetSub}>
              {expired
                ? `${sub} · reschedule needed`
                : current || !tradeDetails
                  ? sub
                  : `${sub} · replaced by a newer plan`}
            </Text>
            {tradeId && live && current ? (
              <View style={styles.meetBtns}>
                {expired ? (
                  onRescheduleMeetup ? (
                    <Ticket label="Reschedule" tone="yellow" onPress={() => onRescheduleMeetup(tradeId)} height={38} cutFrom={MEET_BODY} style={{ width: 138 }} textStyle={{ fontSize: 14.5 }} />
                  ) : onOpenTrade ? (
                    <Ticket label="Open trade" tone="white" onPress={() => onOpenTrade(tradeId)} height={38} cutFrom={MEET_BODY} style={{ width: 138 }} textStyle={{ fontSize: 14.5 }} />
                  ) : null
                ) : agreed ? (
                  <>
                    {onImHere ? <Ticket label="I'm here" onPress={() => onImHere(tradeId)} height={38} cutFrom={MEET_BODY} style={{ width: 118 }} textStyle={{ fontSize: 14.5 }} /> : null}
                    {onSuggestMeetup ? <Ticket label="Suggest another" tone="white" onPress={() => onSuggestMeetup(tradeId)} height={38} cutFrom={MEET_BODY} style={{ width: 168 }} textStyle={{ fontSize: 14.5 }} /> : null}
                  </>
                ) : onOpenTrade ? (
                  <Ticket
                    label={byThem ? "Check it" : "Open trade"}
                    tone={byThem ? "yellow" : "white"}
                    onPress={() => onOpenTrade(tradeId)}
                    height={38}
                    cutFrom={MEET_BODY}
                    style={{ width: 138 }}
                    textStyle={{ fontSize: 14.5 }}
                    accessibilityLabel={byThem ? "Check the meetup" : "Open trade"}
                  />
                ) : null}
              </View>
            ) : tradeId && onOpenTrade ? (
              <Tappable onPress={() => onOpenTrade(tradeId)} accessibilityRole="link" hitSlop={8}>
                <Text style={styles.statusLink}>Open trade</Text>
              </Tappable>
            ) : null}
          </View>
        </View>
      );
    }
    case "trade_completed": {
      const tradeId = typeof parsed.tradeId === "string" ? parsed.tradeId : null;
      const partnerName = typeof parsed.partnerName === "string" && parsed.partnerName.trim()
        ? parsed.partnerName.trim()
        : "your partner";
      const rated = !!tradeId && tradeDetails?.myReview != null;
      const first = partnerName.split(/\s+/)[0] || partnerName;
      // A small card with Chiggy, so the rating is one tap from the chat.
      return (
        <Tappable
          onPress={!rated && tradeId && onRatePress ? () => onRatePress(tradeId) : undefined}
          disabled={rated || !tradeId || !onRatePress}
          accessibilityRole={rated ? undefined : "button"}
          accessibilityLabel={rated ? `Trade completed. You rated ${first}` : `Trade completed with ${first}. Rate ${first}`}
          style={styles.doneCard}
          pressedStyle={{ opacity: 0.85 }}
        >
          <Image source={MASCOT.celebrateTrimmed} contentFit="contain" style={{ width: 44, height: 44 }} accessible={false} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.doneTitle} numberOfLines={1}>{`Trade completed with ${first}`}</Text>
            <Text style={rated ? styles.doneSubMuted : styles.doneSub}>{rated ? `You rated ${first}` : `Rate ${first} ›`}</Text>
          </View>
        </Tappable>
      );
    }
    case "story_reply": {
      // A reply or reaction from the story viewer (H1): which story it
      // answers, as a small photo that opens the listing, then the words or
      // the emoji. Drawn bare (the thread passes kind "media").
      const imageUrl = typeof parsed.imageUrl === "string" ? parsed.imageUrl : null;
      const title = typeof parsed.title === "string" ? parsed.title : "a story";
      const itemId = typeof parsed.itemId === "string" ? parsed.itemId : null;
      const reaction = typeof parsed.reaction === "string" ? parsed.reaction : null;
      const text = typeof parsed.text === "string" ? parsed.text : "";
      const label = reaction
        ? mine ? "You reacted to their story" : "Reacted to your story"
        : mine ? "You replied to their story" : "Replied to your story";
      return (
        <View style={[styles.storyReply, { alignItems: mine ? "flex-end" : "flex-start" }]}>
          <Text style={styles.storyLabel}>{label}</Text>
          <Pressable
            onPress={itemId && onSharedPostPress ? () => onSharedPostPress(itemId) : undefined}
            disabled={!itemId || !onSharedPostPress}
            accessibilityRole={itemId ? "link" : undefined}
            accessibilityLabel={`Story: ${title}`}
            style={styles.storyThumb}
          >
            {imageUrl ? (
              <Image source={{ uri: sizedImage(imageUrl, "card") }} contentFit="cover" style={StyleSheet.absoluteFill} />
            ) : null}
            <View style={styles.storyThumbShade}>
              <Text style={styles.storyThumbTitle} numberOfLines={2}>{title}</Text>
            </View>
          </Pressable>
          {reaction ? (
            <Text style={styles.storyReaction}>{reaction}</Text>
          ) : text ? (
            <View style={[styles.storyBubble, mine ? styles.storyBubbleMine : styles.storyBubbleTheir]}>
              <Text style={[styles.text, mine ? { color: rd.white } : { color: rd.ink }]}>{text}</Text>
            </View>
          ) : null}
        </View>
      );
    }
    case "shared_post": {
      const imageUrl = typeof parsed.imageUrl === "string" ? parsed.imageUrl : undefined;
      const postItem = typeof parsed.postItem === "string" ? parsed.postItem : "Shared post";
      const postUser = typeof parsed.postUser === "string" ? parsed.postUser : "Baylo";
      // A definite width, so the photo is sized in px from it, never as a % of a content-sized card.
      const sharedWidth = Math.min(MEDIA.shared, contentMax);
      const postId = typeof parsed.postId === "string" ? parsed.postId : null;
      // Phase "phone test" (30 Nov): a clean card, no green bubble round it.
      const bracket = typeof parsed.valueLeaves === "number" ? bracketOf(parsed.valueLeaves) : null;

      return (
        <Pressable
          onPress={postId && onSharedPostPress ? () => onSharedPostPress(postId) : undefined}
          disabled={!postId || !onSharedPostPress}
          accessibilityRole={postId ? "link" : undefined}
          accessibilityLabel={postId ? `Open listing: ${postItem}` : undefined}
          style={[styles.sharedCard, { width: sharedWidth }]}
        >
          {imageUrl ? (
            <View>
              <Image
                source={{ uri: sizedImage(imageUrl, "card") }}
                style={[styles.sharedImage, { width: sharedWidth - 2 * MEDIA_BORDER }]}
                resizeMode="cover"
              />
              {bracket !== null ? (
                <View style={styles.sharedTag}>
                  <Text style={styles.sharedTagText}>{`B${bracket}`}</Text>
                </View>
              ) : null}
            </View>
          ) : null}
          <View style={styles.sharedBody}>
            <Text style={styles.sharedKicker}>LISTING</Text>
            <Text style={styles.sharedTitle} numberOfLines={2}>{postItem}</Text>
            <Text style={styles.sharedMeta} numberOfLines={1}>{postUser}</Text>
          </View>
          {postId ? (
            <View style={styles.sharedAction}>
              <Ticket
                label="View listing"
                tone="white"
                height={36}
                cutFrom={rd.white}
                onPress={onSharedPostPress ? () => onSharedPostPress(postId) : undefined}
                disabled={!onSharedPostPress}
                textStyle={{ fontSize: 13.5 }}
              />
            </View>
          ) : null}
        </Pressable>
      );
    }
    case "image": {
      const imageUrl = typeof parsed.url === "string"
        ? parsed.url
        : typeof parsed.imageUrl === "string" ? parsed.imageUrl : undefined;
      const caption = typeof parsed.caption === "string" ? parsed.caption : null;
      const payloadDimensions = validChatImageDimensions(
        typeof parsed.width === "number" ? parsed.width : parsed.imageWidth,
        typeof parsed.height === "number" ? parsed.height : parsed.imageHeight,
      );
      return imageUrl ? (
        <ChatImage
          url={imageUrl}
          dimensions={payloadDimensions}
          maxWidth={Math.min(contentMax - 2 * MEDIA_BORDER, screenWidth * 0.7)}
          caption={caption}
          mine={mine}
          onPress={onImagePress}
          onSizeChange={onImageSizeChange}
        />
      ) : (
        <View style={[styles.imageWrap, mine ? styles.mineCard : styles.theirCard]}>
          <Text style={[styles.caption, mine ? styles.mineText : styles.theirText]}>Image unavailable</Text>
          {caption ? <Text style={styles.caption}>{caption}</Text> : null}
        </View>
      );
    }
    case "voice": {
      const duration = typeof parsed.duration === "number" ? parsed.duration : 0;
      return (
        <View
          style={[
            styles.voiceCard,
            { minWidth: Math.min(MEDIA.voiceMin, contentMax), maxWidth: Math.min(MEDIA.voice, contentMax) },
            mine ? styles.mineCard : styles.theirCard,
          ]}
        >
          <Text style={[styles.voiceBadge, mine ? styles.mineText : styles.theirText]}>
            {mine ? "Voice" : "Voice"}
          </Text>
          <Text style={[styles.voiceTime, mine ? styles.mineText : styles.theirText]}>
            {formatDuration(duration)}
          </Text>
        </View>
      );
    }
    default:
      return <Text style={[styles.text, mine ? styles.mineText : styles.theirText]}>{content}</Text>;
  }
}

function ChatImage({
  url,
  dimensions,
  maxWidth,
  caption,
  mine,
  onPress,
  onSizeChange,
}: {
  url: string;
  dimensions: ChatImageDimensions | null;
  maxWidth: number;
  caption: string | null;
  mine: boolean;
  onPress?: (url: string) => void;
  onSizeChange?: () => void;
}) {
  const [measuredDimensions, setMeasuredDimensions] = useState<ChatImageDimensions | null>(
    () => dimensions ?? getMeasuredChatImageSize(url),
  );
  const [loaded, setLoaded] = useState(false);
  const knownDimensions = dimensions ?? measuredDimensions;
  const frame = chatImageFrame(knownDimensions, maxWidth);

  useEffect(() => {
    const cached = dimensions ?? getMeasuredChatImageSize(url);
    setMeasuredDimensions(cached);
    setLoaded(false);
    if (dimensions) cacheMeasuredChatImageSize(url, dimensions.width, dimensions.height);
  }, [dimensions?.height, dimensions?.width, url]);

  return (
    // No frame colour around a photo: the bubble's green (or grey) and its
    // border used to show as a dark rim where the rounded image did not quite
    // meet the rounded box. The photo is the bubble.
    <View style={[styles.imageWrap, { maxWidth: frame.width }]}>
      <Tappable
        onPress={() => onPress?.(url)}
        disabled={!onPress}
        accessibilityRole="button"
        accessibilityLabel="View image full screen"
      >
        <View style={[styles.imageFrame, { width: frame.width, height: frame.height }]}>
          {!loaded ? <View style={styles.imagePlaceholder} /> : null}
          <Image
            source={{ uri: sizedImage(url, "card") }}
            style={[styles.messageImage, { width: frame.width, height: frame.height }]}
            // The frame already has the photo's own shape, so cover fills it
            // exactly; "contain" left hairline bands from rounding.
            contentFit="cover"
            onLoad={(event) => {
              setLoaded(true);
              if (!dimensions && !measuredDimensions) {
                const measured = cacheMeasuredChatImageSize(url, event.source.width, event.source.height);
                if (measured) {
                  onSizeChange?.();
                  setMeasuredDimensions(measured);
                }
              }
            }}
            onError={(event) => console.log("[messages/thread] image load failed", { url, error: event.error })}
          />
        </View>
      </Tappable>
      {caption ? <Text style={styles.caption}>{caption}</Text> : null}
    </View>
  );
}

/** Media's own widths, in px: the CEILINGS. A narrow bubble's `contentMax` wins. */
const MEDIA = { shared: 260, imageWrap: 260, voice: 180, voiceMin: 120 } as const;
const MEDIA_BORDER = 1;

function formatDuration(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

const styles = StyleSheet.create({
  text: {
    fontFamily: font.sans,
    fontSize: 14.5,
    lineHeight: 20,
  },
  mineText: {
    color: color.surface,
  },
  theirText: {
    color: color.ink,
  },
  mineCard: {
    backgroundColor: color.forest,
    borderColor: color.forest,
  },
  theirCard: {
    backgroundColor: color.control,
    borderColor: color.divider,
  },
  meetCard: { width: 300, maxWidth: "100%", flexDirection: "row", borderRadius: 12, overflow: "hidden", backgroundColor: "#fffaf0", borderWidth: 1, borderColor: "#eee3cc", shadowColor: "#503c14", shadowOpacity: 0.08, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  meetStub: { width: 70, alignItems: "center", justifyContent: "center", paddingVertical: 12 },
  meetStubSmall: { fontFamily: rf.bold, fontSize: 10.5, letterSpacing: 1, color: "rgba(255,255,255,0.85)" },
  meetStubBig: { fontFamily: rf.display, fontSize: 26, lineHeight: 30, color: "#ffffff" },
  meetPerf: { width: 0, borderLeftWidth: 2, borderStyle: "dashed", borderColor: "#e0d3b8" },
  meetBody: { flex: 1, minWidth: 0, padding: 12, gap: 3 },
  meetTitle: { fontFamily: rf.bold, fontSize: 14.5, lineHeight: 19, color: rd.ink },
  meetSub: { fontFamily: rf.regular, fontSize: 12.5, lineHeight: 17, color: rd.ink2 },
  meetBtns: { gap: 8, marginTop: 8, alignItems: "flex-start" },
  eventLine: {
    alignSelf: "center",
    alignItems: "center",
    gap: 2,
    paddingVertical: 4,
  },
  statusText: {
    fontFamily: rf.regular,
    fontSize: 12.5,
    color: rd.muted,
    textAlign: "center",
  },
  statusLink: {
    fontFamily: rf.bold,
    fontSize: 12.5,
    color: rd.green,
  },
  doneCard: {
    width: 262,
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: rd.line,
    backgroundColor: rd.white,
  },
  doneTitle: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  doneSub: { fontFamily: rf.bold, fontSize: 12.5, color: rd.green, marginTop: 2 },
  doneSubMuted: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted, marginTop: 2 },
  storyReply: { gap: 4 },
  storyLabel: { fontFamily: rf.regular, fontSize: 12, color: rd.muted },
  storyThumb: { width: 96, height: 150, borderRadius: 12, overflow: "hidden", backgroundColor: rd.lineSoft, justifyContent: "flex-end" },
  storyThumbShade: { backgroundColor: "rgba(18,20,15,0.45)", paddingHorizontal: 6, paddingVertical: 5 },
  storyThumbTitle: { fontFamily: rf.semi, fontSize: 11, lineHeight: 13, color: rd.white },
  storyReaction: { fontSize: 34, lineHeight: 40 },
  storyBubble: { borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8 },
  storyBubbleMine: { backgroundColor: rd.green },
  storyBubbleTheir: { backgroundColor: rd.control },
  sharedCard: {
    borderRadius: 18,
    overflow: "hidden",
    borderWidth: MEDIA_BORDER,
    borderColor: rd.line,
    backgroundColor: rd.white,
    shadowColor: rd.ink,
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  sharedImage: {
    height: 150,
  },
  sharedTag: {
    position: "absolute",
    left: 8,
    top: 8,
    backgroundColor: rd.scrimBadge,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  sharedTagText: {
    fontFamily: rf.bold,
    fontSize: 11,
    color: rd.white,
  },
  sharedBody: {
    paddingTop: 10,
    paddingBottom: 10,
    paddingHorizontal: 12,
    gap: 2,
  },
  sharedKicker: {
    fontFamily: rf.bold,
    fontSize: 10.5,
    letterSpacing: 0.8,
    color: rd.green,
  },
  sharedTitle: {
    fontFamily: rf.bold,
    fontSize: 14.5,
    lineHeight: 19,
    color: rd.ink,
  },
  sharedMeta: {
    fontFamily: rf.regular,
    fontSize: 12.5,
    color: rd.muted,
  },
  sharedAction: {
    paddingHorizontal: 10,
    paddingBottom: 10,
    paddingTop: 2,
  },
  mineMeta: {
    color: color.surface,
  },
  theirMeta: {
    color: color.inkSecondary,
  },
  imageWrap: {
    borderRadius: radius.card,
    overflow: "hidden",
  },
  imageFrame: {
    position: "relative",
    backgroundColor: color.control,
  },
  imagePlaceholder: {
    ...StyleSheet.absoluteFill,
    backgroundColor: color.control,
  },
  messageImage: {},
  caption: {
    backgroundColor: color.control,
    fontFamily: font.sans,
    fontSize: 12,
    padding: 8,
    color: color.inkSecondary,
  },
  voiceCard: {
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  voiceBadge: {
    fontFamily: font.sansSemi,
    fontSize: 12,
  },
  voiceTime: {
    ...type.gridMeta,
  },
});

/** "Today, 13:00" / "Tomorrow, 13:00" / "Wed 3 Dec, 13:00" for a meetup line. */
const MEET_BODY = "#fffaf0";

function meetupWhen(iso: string): string | null {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  const time = `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
  const day = new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diff = Math.round((day - today) / 86_400_000);
  if (diff === 0) return `today, ${time}`;
  if (diff === 1) return `tomorrow, ${time}`;
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${names[at.getDay()]} ${at.getDate()} ${months[at.getMonth()]}, ${time}`;
}
