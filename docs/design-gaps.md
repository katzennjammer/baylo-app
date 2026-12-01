# Design gaps: what the boards show that the app can't do yet

The redesign follows the "Baylo social redesign" boards. Where a board shows
something the app has no data or feature for, the screen leaves it out or
uses the closest real thing. This list keeps every such spot so they can be
solved together after all the phases. Most need server or schema changes,
which need the owner's OK first.

Updated each phase. Board numbers match the design canvas.

## Phase 1: top bar, Home, People

- **People tab follow requests (1i):** the board shows a follow-requests list.
  What the app can show depends on the follow data it already has, so the
  full board layout isn't there yet.

## Phase 2: Market, search, listing page

- **Distances (2, 2e, 3b):** "2 km" on cards and hubs. Needs the viewer's
  location sent with browse results, or distances worked out on the phone.
- **Hub opening hours (3b):** the board lists hours per hub. Hubs have no
  hours field.
- **"Near me" (2, 2c):** a distance filter needs location-based browse on the
  server.
- **Search people: View vs Follow (1j):** the board shows a Follow button on
  people results. The app shows View.

## Phase 3: Trades, offers, meetup, swap codes

- **"Active now" (11, C1, C2):** done 1 Dec 2026 (new User.lastSeenAt,
  owner-approved). The chat header says "Active now" or "Active 2h ago"
  before the tier and rating; nothing past a week.
- **Trade counts on offer cards (4b, 4c):** done 1 Dec 2026. Offers carry
  `tradeCount`, and Safe Hub cards say "N trades here".
- **Safe hub reward number (11e):** the chip has no points number, because
  the meetup screen doesn't know the exact reward.
- **Arrival time (11d):** "Jamaica is at Gaisano · 9:58 AM". The server saves
  that someone arrived, not when.
- **Swap code length (12):** the board shows 4 digits. The server makes 6, so
  the screen stays at 6.
- **"Before you type" checklist (12):** the board's checks are item-specific
  ("charger and memory card included"). Listings have no checklist, so two
  general checks are used.
- **Points on completing (12):** "you each get 4 points" isn't promised, since
  the exact number couldn't be confirmed.
- **Trade room (11):** restyled with the meetup planner as a separate screen
  (john's choice), not merged into one screen.

## Phase 4: Chats and finishing a trade

- **Online dots (5, C1, C2):** done 1 Dec 2026. A green dot on anyone seen in
  the last 5 minutes: the chats strip (online people first), chat rows and
  the chat header.
- **SHOP tag in the chat list (5):** done 1 Dec 2026. A blue SHOP tag sits
  beside a shop's name.
- **New message button (5):** there's no "start a chat with anyone" screen. It
  opens the People tab.
- **Review tags (C3):** done 1 Dec 2026 (new Review.tags, owner-approved).
  The four tags are saved as their own field, not in the comment. Reviews
  show their tags, and profiles show the counts ("On time 5") under "What
  traders say" and on the Reviews tab.
- **Points balance on Trade complete (C4):** the trade doesn't carry your new
  balance.

## Board updates (30 Nov): Trades lists and Shops

- **Counter-offers (4e):** done 1 Dec 2026 (new Trade.counterOfId,
  owner-approved). Comparing an offer has Decline · Counter · Accept. Counter
  lists the other person's listings; picking one declines their offer and
  sends them yours for the one you picked (a normal offer the other way, so
  the usual fee and consent rules apply). They see "Kim countered your
  offer" with See counter, and a note on the compare screen. The board's
  "add your storage bins" (asking for an extra item) isn't possible, since a
  trade is one item for one item; a counter asks for a different one.
- **Sent red dot (4):** shows when any sent offer is no longer pending. There's
  no "seen" state, so it stays until the offer drops off the list.
- **Verified shops row (2h):** done 1 Dec 2026. Comes from the server's
  list of every verified shop, nearest first from the Near me point or the phone's last known
  position, with the distance under each name). With no position, it lists
  every verified shop by name. A picked shop type narrows it, and shop types
  are one at a time like categories.
- **Shop-type chips (2h):** the old chips under Shops only were removed, since
  the board replaces them with the shops row.
- **Called-off reasons (4g):** done 1 Dec 2026 (new Trade.cancelReason and
  cancelledBySender, owner-approved). Calling a trade off asks why (or uses
  the reason picked in the meetup help sheet), and ended trades say "Paul
  didn't show up", "You changed your mind" or "Kim says you didn't show up".
  Skip leaves it as "Called off".
- **Cover photos for people (8, A1):** done 1 Dec 2026 (new User.coverUrl
  column, owner-approved). Edit profile has "Add cover" / "Change cover",
  and the camera on your own cover opens it. Without one, the green cover
  with Chiggy.
- **Online dot on avatars (7, 8):** done 1 Dec 2026, on other people's
  profiles (with "Active now" under the rating line) and follower lists. A
  shop counts as active when its owner is.
- **Shop opening hours (7b cover note, A2 hours editor):** no field.
- **DTI number (A2):** done 1 Dec 2026. The owner sees it under the DTI row.
- **Shop name, kind of business and DTI number (A2):** editable until the
  shop is verified; after that they lock, since they're what the review
  checked. Changing them later needs support.
- **Points per shop (6):** shown only when the server sends the shop's leaves.
- **Star split bars (7c):** counted from the reviews loaded so far, not all.
- **Badge count for other people (7):** only the shown badges are known, so
  the row reads "N on show" instead of "N earned".
- **Post views (8c "38 views") and "within reach · no fee" (7d):** not shown.
- **Comment likes (7d, 8c):** no comment-like API, so only Reply is shown.
- **Dark mode toggle (9):** left out. The app follows the phone's setting.
- **Push notifications row (9):** there's no in-app setting, so the row shows
  the phone permission and opens phone settings.
- **Location radius "10 km" (9):** no field.
- **Barangay (A1):** stored inside the one location text, split at the last
  comma.
- **Other devices (A4):** no device name or city, so they read "Another
  device".
- **Profile complete points (A1):** shown only when a matching task exists.
- **Search this profile (7, 8):** expands the listings instead of searching.
- **··· on your own profile (8):** opens a small sheet (share, activity,
  followers).
- **Saved on the Menu (6):** there's no save feature, so it shows liked
  listings.
- **Distance on Your activity tiles (A7, "2 km"):** liked listings carry no
  distance, so tiles read "Name · B2".
- **New / Earlier on Followers (A8):** the list has no follow dates or trade
  counts. Your followers split into "Follow back" and "Earlier" instead, and
  rows show the trust tier. Remove follower moved into the Following button
  and a long press.

## Phase 6: Posting and the map

- **Map pins (13, 17b):** the boards show green pills with listing counts, and
  check pins for chosen hubs. The map keeps its own labelled pins; chosen hubs
  get the green ring. Per-hub listing counts need a server field.
- **Hub details (13, 17, 17b):** opening hours ("open until 9 PM"), "CCTV and
  guards" and "38 trades here" have no fields.
- **Distances (13, 17, H3):** shown only when the phone already has a recent
  location. The post flow never asks for it.
- **Post views and "within reach · no fee" (18 preview):** the preview strip
  shows the bracket and the number of hubs instead.
- **Condition (15):** the board shows four choices. The app keeps all five, so
  Poor is still there.
- **Perishable (15b):** no condition or description fields, as on the board.
  Food goes up as Good.
- **Removing a photo (14):** the board has no remove button. Tapping a photo
  asks to remove it.
- **Free-text "what you want" (old step 5):** gone, as on the board. The
  description covers it.
- **The value slider:** gone, as on the board. "Set my own value" takes a
  typed number.
- **Save draft button:** gone from the header. Closing the flow still offers
  to keep the draft.
- **"Your first listing earns 15 points" (18):** shown only when the task list
  has a listing reward and you have never listed.
- **Hub map search (13):** searches hub names on the phone, not addresses.

## Fixes from the phone test (30 Nov 2026)

- **Pop-ups:** no board draws a dialog. Every dialog, notice and failure
  pop-up now shares one sheet built from the boards' parts: white, a grab
  handle, Chiggy in a soft disc, flat green, grey or red buttons with no
  outline or offset shadow.
- **Still in the old style:** the Home greeting card's buttons (Phase 7) and
  the tour's overlay (Phase 8). Both change with their own phase.
- **Hub map card (13):** a "See all N listings" button under the thumbnails
  opens the hub's page. The board has no button there; john asked for it.
- **Post review preview (18):** uses the Home feed's own post card instead of
  the board's compact preview, so the preview matches the feed exactly
  (john's call). The description isn't on it, as in the feed.
- **Reviews (7c):** the full list uses the "What traders say" testimonial cards (john picked option A on 30 Nov), with the traded item as a small rounded photo beside the reviewer.
  Old reviews whose item has no photo show Chiggy with the box.
- **Ended trades:** called off, declined and finished trades no longer offer
  "Message" in the bottom bar, the result card or the ⋯ menu. The Messages
  tab still keeps the conversation.
- **Perishable guess:** the photo check can say "perishable" about a bag. The
  app now only takes that guess for Food, Plants or Other, and drops it if the
  category changes to something that can't spoil. A person can still set
  anything as perishable by hand. The server's guess itself is unchanged.

## Phase 7: Home extras

- **Stories:** they stay a row on Home (board 1). There is no Stories tab or
  page; john chose the Home row only.
- **Home greeting card (1b, option B):** shops are greeted by the first word
  of their name ("Morning, Bahay").
- **Story replies and reactions (H1):** the server has no story-reply
  endpoint, so a reaction or a reply goes to the author as a chat message.
  Since 1 Dec 2026 its push says "replied to your story" or "reacted to your
  story: ❤️" instead of "sent you a message".
- **Share to story (H2):** only the caption tool works. The board's Sticker,
  Hub and Ends tools aren't built; the listing sticker is always shown.
- **Daily quests (1g):** the trail's zigzag is laid out by the app from the
  day's quests, so it can differ from the board's stops.
- **Menus:** every bottom-sheet menu now uses the new style, not only the
  post ··· menu. The listing menu (1e) has no Cancel button, as on the
  board; tapping outside or Back closes it.
- **Edit listing (1f):** done 1 Dec 2026. The line under your name says
  "2 offers" when offers are waiting on the listing.
- **Share a listing (3c):** Messenger opens Messenger's own share link, and
  falls back to the phone's share sheet if Messenger isn't installed.
  Facebook opens Facebook's web share page. A note typed in the sheet goes
  as a second message after the listing card.
- **Locked listing (3d):** was already built in Phase 2; no change.
- **Premium sheet (3e):** the sheet keeps its grab handle on the dark header
  so it can still be dragged down to close. The buy button stays disabled
  because payments aren't open.
- **Still in the old style:** the tour's overlay (Phase 8).

## Fixes from the Phase 7 phone test (30 Nov 2026)

- **Offers and accounts:** on a Premium listing, an account without Premium
  now sees the Premium lock first, even when another of your accounts has an
  offer on it. Your own accounts' posts on Home show no "Offer trade".
- **Story replies:** a reply or reaction from a story goes as a new
  `story_reply` chat message that shows the story's photo and title. The
  server stores it like any message; a server-made preview (for example a
  push notification) may show it as raw text until the server learns the
  type.
- **Quick replies in chat** ("Is this still available?") only show once the
  chat has an offer, a shared listing or a story reply in it.
- **Listing bar:** the locked button says "See Premium", because "See what
  Premium includes" didn't fit beside Message and Save.
- **Where you can meet (edit):** uses the post flow's hub picker (search,
  list and map). Hubs the other trader already offers are listed first.
- **Your post (Manage listings):** uses the Home post card.
- **Share to story:** the sticker and caption can be dragged and pinched;
  tap the caption to type. The "Your story" pill is gone (it did nothing).
  The server keeps the placement (baylo-api, 30 Nov) inside the existing
  caption column, because the schema is frozen; no table changed. Captions
  are capped at 158 characters in the composer so the placement always fits.
  An older server refuses the extra field, and the app then shares the story
  without it.

## john's requests (30 Nov 2026, evening)

- **Followers / following:** tapping either count on a profile opens the
  list right under the counts (first 6, with "See all" for the full screen
  and its search). The counts line now shows "N following" too.
- **One tap, one screen:** the app drops a second tap that would open the
  same screen again within a moment, and a second Back press within 0.4 s.
  This is one guard on the shared router, not per button.
- **Stories:** no listing sticker in the composer or the viewer (john's
  call). The Swap and View listing buttons still open the listing.
- **Menu tab:** three lines instead of the dotted circle.

## Phase 8: Tour

- **Look:** the boards' warm-black scrim, white outline and halo round the
  spotlight, step cards with dots and "N of 6", Chiggy peeking over the
  corner, and Skip tour / Back / Next. The welcome and "You're all set"
  cards are centred on the screen; the boards place them a little above
  centre.
- **Chiggy:** the step cards use the waving cut-out (the boards' peeking
  Chiggy), not the pointing poses the old tour aimed at the target.
- **"Post your first item +15":** the badge shows the points the server
  says a first listing earns, and is hidden once you have posted.
- **Step 5 copy** ("up to 15 points a day") matches today's quest rewards:
  2 easy at 2, 2 medium at 3 and 1 hard at 5.

## Phase 9 — Sign-in (30 Nov 2026)

Boards: Login, LoginEmail, Register, RegisterShop, VerifyEmail. The band is still the sign-in video (AuthScreen, `look="board"`, `scrim="board"`); only the sheet and band text changed.

- **RegisterShop: no City field.** The server's Organization has nowhere to keep a city, and this phase makes no server change.
- **RegisterShop: permit photo kept.** Not on the board, but the server needs the document to verify the shop.
- **RegisterShop for a new user is two steps.** A shop needs an owner who can log in, so the Shop (MSME) tab first asks for the owner's account fields (Step 1 of 2), then the shop card (Step 2 of 2). The board shows only the shop card.
- **VerifyEmail copy.** The board says "Posting and offers open once you're verified"; the app does not gate posting on email verification, so the line reads "You can start trading while you wait. The points land as soon as you verify."
- **Register: password strength meter kept** under the card once typing starts, and a short terms / date-of-birth note under the buttons.
- **Continue with Google on Register** goes back to the sign-in screen and starts Google there (`src/auth/google-handoff.ts`), because the Google token pair must not cross a route.
- **Not on any board, left as they were:** the Google account-type and date-of-birth steps, the under-18 screen, and the suspended screen.

## App-only gaps closed (30 Nov 2026)

- **Distances:** listing cards (Home, Market, food rows, search helper),
  Your activity tiles and the listing page's hub rows show "2 km" when the
  phone already has location permission and a recent fix. Worked out on the
  phone from the listing's hubs (when loaded) or its pickup point, which the
  server sends rounded to about 1 km, so cards never show finer than whole
  km. Listings with neither (most /browse rows today) show the place name
  alone. No prompt is ever shown for this.
- **Follow on people search results (1j):** people get Follow / Follow Back;
  Following and Requested are labels (unfollow stays on the profile). Shops
  keep View. Each row reads the person's profile to know the follow state.
- **Search this profile (7, 8):** opens a search bar over the listings and
  filters everything the profile has listed by title, category and
  description.
- **New message (5):** the pencil opens a New message screen: people you
  follow and who follow you, or search every trader and shop. Picking one
  opens the chat.
- **Share to story Hub and Ends (H2):** both add a line to the caption
  ("📍 Meet at …", "⏳ Ends tomorrow, 8:47 PM"), because the server stores a
  single caption. Tap again to remove. The Ends time is re-set when you
  share. The Sticker tool stays out (john's call).
- **Tour:** the welcome and done cards sit a little above centre.
- **Still open:** "Near me" filtering and distances on /browse rows without
  a pickup point need the server (hubs in /browse, or a distance filter).

## Phone test fixes (30 Nov 2026, afternoon)

- **Share to story:** the Ends tool is gone (john). Hub stays.
- **Hub map search:** matched hubs were off screen because the map opened on
  "you + nearby hubs" and none were marked. Matches now count as nearby, a
  results list drops down while typing (name, type, city, distance), picking
  one centres the map on it, and "Ask Baylo to add it as a Safe Hub" opens an
  email to bayloplatform@gmail.com with the place filled in.
- **People tab:** Your followers / Following open inline under the chips, with
  counts. The profile's ··· "Followers and following" opens the inline list too.
- **Chat quick chips:** the canned replies are gone. Chips now open the next
  real step with this person (Review the offer, Plan the meetup, Open the
  trade, Swap codes), and there are none without a live trade or offer.

## Floating dock and new Home (30 Nov 2026, evening)

Built from the live mockup john approved ("Baylo dock and Home").

- **Navigation:** the six-icon row under the top bar is gone. A dark floating
  dock at the bottom holds Home, Market, Trades and Profile (your photo; the
  label shows on the open tab). The yellow + beside it opens a speed dial:
  Post an item, Post food (opens the post flow already set to food), Share to
  your story. The dock hides while a list scrolls down; a small dark circle
  stays at the bottom left and brings it back (so does scrolling up).
- **Top bar:** points, Quests, Search, Bell, Messages on every tab screen.
  Alerts and People are still routes; the bell opens Alerts, and People is a
  card on the Profile page (follow requests, followers, following).
- **Home:** a green header with a soft wave edge: date, greeting, points in
  yellow, and Chiggy's wave video (still image under reduced motion or power
  saving). Then Stories, Fresh food nearby, and the feed. The composer, the
  white Chiggy card and the floating helper left Home.
- **Market:** no title or place line. Distance moved into the filter sheet
  (1, 2, 5, 10, 25 km or Any, from where the phone is), using the browse
  route's existing lat/lng/radiusKm. "Need help?" floats just above the dock.
  The pinned "+ Post food you have" bar left the food list (the + does it).
- **Trades and Profile:** no page titles; the dock says where you are.
- **Tour:** the tabs step points down at the dock, the post step at the +.
- **Still to check on a phone:** the wave video's backdrop against the header
  green (sampled from the video, but the video has a soft gradient).

### Follow-ups the same night (john, 30 Nov 2026)

- **Market, Shops only:** a second chip row under the filters lists the shop
  categories that have shops here, with a count (from the browse facets), and
  any picked one. Several can be picked; turning Shops only off clears them.
- **Dock:** it now leaves to the left and comes back sideways out of the dock
  circle with a soft spring (fading and growing a little), instead of sliding
  up from the bottom.
- **Trades, design B "Trade cards":** chips with counts (Needs you · n,
  Sent · n, Active · n, Done) replace the grey segmented tabs. Every trade is
  a bordered card: both photos with a swap badge between them, the title and a
  line, a status tag on a five-step bar (offer, accepted, meetup, codes,
  done), then the main button and Message. Sent and Done use the same card
  without the bar.
- **Sheets drag to close:** the grey line at the top of the comments sheet
  (and of the filter, share, "How trading works" and menu sheets) now drags:
  pull it down past about a thumb's length, or flick it, and the sheet closes;
  let go sooner and it springs back. On comments the title row drags too.
- **Phone pass, 9 PM:** Chiggy on Home is bigger (up to 200 wide, half the
  screen) and the date has more room above it; the tab screens' top bar is
  taller (64) with 24-point icons.
- **Trades switched to design A, "Next meetup first"** (john changed his pick
  from B the same night): no tabs. The soonest agreed meetup (or open swap
  codes) is a green card on top with I'm here (or Show code), Message and
  Directions. Below it, one page: Needs you, In progress and Sent, each with a
  count, and a "See finished trades (n)" link to the history screen.
  Withdrawing a sent offer is on the offer's own screen now, not on the row.
  The B cards stay in TabLists.tsx (Sent, Active and Done lists).
- **Finished trades, design B5 "Headline":** a text headline (since when,
  "You've traded 23 times.", the rating traders gave you, points earned), chips
  for All / Completed / Called off, and a two-column grid of what you got with
  your stars or a yellow Rate tag on the photo and what you gave in the corner.
  The back button on these screens is now a full arrow in a light circle.
- **9:41 PM fixes:** dragging a sheet down no longer flashes it back up
  before it closes; the chat thread lost "See your offer" / "Open the trade"
  chips (the pinned deal bar does that); Need help keeps the whole chat
  (up to 12 questions, with a New chat button) instead of replacing the last
  answer; the support and "add this place" email is bayloplatform@gmail.com.
- **10 PM: Quests in the dock (Q1), Home S3 / V1, white posts.** Quests is the
  dock's 5th tab (between Trades and Profile) with a red count of quests left;
  the Quests page itself is unchanged, now clearing the dock. The top bar drops
  its Quests icon and its icons are 22 (row 60). On phones under 380 wide the
  open tab is a yellow circle without its name, so five tabs still fit.
  Home: Stories are round circles (green ring = new) under "Stories / What
  traders are sharing today"; food is "Going fast / Fresh food that closes
  soon" with the soonest as one big card and the next three as rows. Feed
  posts and the Home list are pure white (#fff), not the #FAFAF7 surface.
  Tour: the points step now says Quests is in the bar at the bottom.
- **Your sent offer, design O2 (10:15 PM):** the trade screen for an offer you
  sent (before any trade) is one page: both photos tilted with a yellow swap
  badge, "Your X for Name's Y", then a timeline of only what has happened and
  what is happening (sent, Name is deciding · days left). Two boxes say what
  happens if they accept and if they say no or time runs out. Withdraw offer is
  a red outlined button. After a no: the step turns grey with ✕, "your X is
  free again", and Find something similar. No deal strip, no message bar; chat
  is in the ··· menu. Comments sheet: the count sits top left.

## Round 2 picks (30 Nov 2026, 10:38 PM)

- Home H3: the stories row sits inside the green header (yellow ring = new, white names); Chiggy is smaller and stands beside the greeting. Going fast is a sideways rail of tall photo cards with a time pill (red when close).
- Top bar on the tab screens: icons 25 (stroke 2), row 62, wordmark 26 (23 on tight phones).
- Dock D2: dock 58, tabs 42, + 52 with a 24 plus and a softer shadow.
- Market's search box opens the search page (`/search?scope=listings`): "Search Market", Recent searches, Top categories with round coloured icons, results open on Listings. The dropdown suggestions under Market's box are gone.
- The Newest / Ending soon toggle is gone from Market's grid. Food has a two-part switch (Closing soon / Newest), design F1.
- Home header: with no stories at all, the band closes up (no empty gap).

## Profile and followers (30 Nov 2026, 11:16 PM)

- Profile header (person, shop and your own): the stats line is now "★ 4.2 from traders · 5 trades · since Aug 2026", then the bio, then "4 followers · 5 following" with green numbers. The ID verified and tier chips are gone. The tier ("Rising trader") is a green ribbon across the bottom of the photo (design R2). Tapping the blue check shows "This account is ID verified" ("This shop is verified" for shops) until you tap anywhere.
- Followers / following open their own page (design 2/3): dark-pill switch with counts, grey search, plain rows with pill buttons. The list inside the profile is gone.
- People tab (design Y2): the same switch, search and rows for you. No "No follow requests" box: following is immediate on the server already (POST /api/follows writes ACCEPTED). Only an older pending request shows above the list.
- Chats: Chiggy is no longer first in the people strip.
- New-follower dot: unread FOLLOW_REQUEST notifications ("started following you") put a red dot on your photo in the dock and "N new followers" with a count on the People row. Opening People marks them read.

## Group 2: server changes, no schema change (30 Nov 2026, night)

API branch `feat/profile-counts` (off integration/defense):
- Profile (`/api/v1/profile/[id]` and `/me`): `counts.stars` (reviews per star over all reviews) and `counts.achievements` (badges earned in all). The app's split bars use the full counts, and someone's badges row reads "N earned".
- Followers / following lists send `followedAt`. Your own followers split into "New" (last 7 days) and "Earlier".
- Hubs (`/api/v1/hubs`) send `listingCount`. Map pins show a small green count after the name.
- Browse radius also matches listings by their Safe Hubs, not only a pickup point. Market has a "Near me" chip (5 km, asks for location only when tapped).
- Trade complete shows "Your balance now" from the live balance (app only).

## Phone test fixes (1 Dec 2026, noon)

- Edit profile: saving sent the browser `location` global instead of "Barangay, City", so every save was a 400 ("expected string"), cover photo included. Fixed.
- Profile header: the bio now sits last, under "followers · following". The PREMIUM tag on profiles is the same gold gradient tag posts use.
- Shop types: Non-profit is no longer offered or accepted for a new or edited shop (server list). Old rows still label.
- Chat: a decline that was part of a counter-offer reads "You sent a counter-offer" / "X countered your offer" (card chip "Countered"). Withdrawing an offer posts "You withdrew your offer" / "X withdrew their offer". "X declined your offer" now shows for the partner (it always said "You declined").
- Chat speed: sending is optimistic (bubble and cleared box at once, words come back on failure), the same text cannot be sent twice while in flight, and the pull spinner only shows on a pull. Server POST /api/messages runs the notification rows and the realtime event side by side.
- Meetups: a new or counter suggestion posts a chat line to both sides ("John suggested meeting at Mactan Newtown, tomorrow, 13:00 · Check it"). The trade screen has no "Message" bar any more. The ⋯ menu dropped "Meet now and get codes" and "Change place or time"; codes start only after both tap "I'm here". Trades tab "Meet now and get codes" now reads "I'm here".

## Listing checklist: "Comes with" (1 Dec 2026, afternoon)

Owner-approved additive column `Item.included` (migration `20261201500000_item_included`).
- Posting (Details step, under Condition or under "Trade it within" for food): optional "Comes with" chips suggested from the category, each with an icon, plus "+ Add your own". Nothing is pre-ticked. Up to 8. Edit listing has the same chips.
- Listing page: a "Comes with" section under Details with the icon chips. Hidden when empty.
- Swap codes, "Before you type": the other trader's items become tick boxes with their icons. A perishable's amount is always a check ("12 pieces, as listed"). No list: the old "Everything in the listing is included" line.
- "Something's missing?": a sheet naming the unticked thing, with "Swap anyway" or "Call it off: not as described" (cancel reason NOT_AS_DESCRIBED, confirmed first).
- Icons are matched from the words (src/lib/included.ts); anything unmatched gets a plain tick. Ionicons has no chair icon, so Chair gets the tick.

## Phone test round 2 (1 Dec 2026)

- Comes with: "Add your own" is now a box with an Add button; typed items appear as chips and the box stays open for the next one. "Utensils" gets the restaurant icon.
- Chat: a meetup suggestion drew twice for the person who suggested it (one row per side). `collapseSystemPairs` now folds `meetup_update` pairs too.
- Home header counts (notifications, messages, quests) are red, like the dock's counts.
- Trades > Sent: an offer declined by a counter reads "Countered · your move" with See counter, not "didn't pick this one".
- Pending approval: counter sheet greys out items outside ±1 bracket of your listing (visual sent 1 Dec).
- Counter sheet (built 1 Dec, approved visual): a strip says your listing's bracket and the range you can ask for; in-range items first with who pays any fee and a green Ask button; out-of-range and unvalued items greyed with a Locked pill and the reason. Titles wrap to two lines. Compare screen's counter note is now two plain rows ("You offered" struck, "X asked for").

## Scrapbook Home (1 Dec 2026, night)

Chosen from "Home: scrapbook and six more paper ideas" (option 1) and "Scrapbook Home with lots of listings" (option A, the stack).
- Home is a dotted journal page (`#fbf7ee`, `#e3dccb` dots every 18 px), fixed behind the feed.
- Top: date, "Evening," and the first name on its own line with a yellow highlighter bar, the points in a green chip, and Chiggy holding the leaf as a die-cut sticker (white outline from tinted copies, tilted 8°). The green band and the waving Chiggy are no longer on Home (HomeHeader.tsx is kept, unused).
- Stories: round 66 px stickers with a 4 px white edge and a soft shadow, an orange "NEW" tag on anyone with something unseen. The tag goes when all their stories are seen and comes back on a new one (same `allSeen` as the old ring). No "Stories" heading.
- No one else has a story: your sticker plus a red hand-written "No stories yet today. Be the first to share!"
- Going fast: same heading style, sub-line now "Listings that close soon" (Food, Plants, Other with a trade-by time). A red hand-written "grab these before they go!" with an arrow. Taped polaroids with the same red/yellow clock pill: 1 = one big polaroid, 2 = two big, 3 = three, 4+ = the three closest plus a "+N more" stack (two tilted backs, a front card with the next 4 photos). Stack and See all open Market with the perishable filter. None = a taped note "Nothing's closing soon" with Post something and Chiggy holding a box. The board scales with screen width from the 360 px design.
- Feed cards are white rounded cards (18 px, soft shadow, 12 px margins) on the paper, with no divider.
- Top bar counts (bell, messages) on every tab are red `#c8361d` with white numbers. The live Home uses AppHeader; the earlier red change was only in the unused HomeTopSection.
- Not checked on a device yet: no web build in this repo, so the first look is on the phone.
