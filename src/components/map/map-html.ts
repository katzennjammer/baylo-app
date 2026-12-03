import {
  LEAFLET_CSS,
  LEAFLET_JS,
  MARKERCLUSTER_CSS,
  MARKERCLUSTER_JS,
} from "./leaflet-bundle.generated";
import {
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  FIT_PADDING,
  KEEP_BUFFER,
  MAX_BOUNDS,
  MAX_ZOOM,
  MIN_ZOOM,
  SINGLE_HUB_ZOOM,
  TILE_URL,
} from "./osm";

/**
 * The HTML document the map WebView renders, and the protocol it speaks.
 *
 * ── WHY THERE IS A WEBVIEW HERE AT ALL ──────────────────────────────────────
 *
 * The obvious choice is `react-native-maps` with a `<UrlTile>` pointed at OSM,
 * and it was rejected on two counts, both of them requirements rather than
 * preferences:
 *
 *   1. ON ANDROID, react-native-maps IS THE GOOGLE MAPS SDK. Not "defaults to"
 *      — there is no other Android provider. It needs `com.google.android.geo
 *      .API_KEY` in the manifest and a Google Cloud project with billing
 *      enabled, and without one the MapView fails authorisation and renders
 *      nothing. `mapType="none"` plus a tile overlay does not escape this: the
 *      overlay is drawn BY the Google map view, so it needs the map view to
 *      have come up. "No Google Maps, no API key, no billing account" is not
 *      satisfiable there.
 *
 *   2. `<UrlTile>` HAS NO HEADER HOOK. It takes a URL template and nothing
 *      else; its requests go out with the platform HTTP client's default
 *      User-Agent. OSM's Tile Usage Policy requires a descriptive UA
 *      identifying the application and blocks default library agents on sight.
 *      There is no prop, and no supported way, to set one.
 *
 * A WebView answers both: no Google SDK anywhere in the build, and
 * `react-native-webview`'s `userAgent` prop replaces the agent for every
 * request the page makes, tiles included.
 *
 * What it costs, stated plainly: taps cross a bridge instead of being native
 * gestures, and the map is 160 KB of vendored Leaflet. For a screen showing 22
 * fixed pins, neither is load-bearing. If the hub list ever became thousands of
 * live points, this decision is worth re-opening — against a paid vector-tile
 * provider, not against Google.
 *
 * ── THE PROTOCOL ────────────────────────────────────────────────────────────
 *
 * RN → page:  `window.__baylo.<fn>()`, called through `injectJavaScript`.
 *             Used for things that must NOT remount the WebView, because a
 *             remount throws away the user's pan and zoom and re-requests
 *             every tile — the one thing the tile policy asks us not to do.
 *
 * page → RN:  `postMessage(JSON.stringify(msg))`, typed as `MapMessage` below.
 *             Every message is a discriminated union member; the receiver
 *             ignores anything it does not recognise rather than throwing, so
 *             an older shell and a newer page cannot crash each other.
 */

/* ─────────────────────────── the wire protocol ──────────────────────── */

/** A hub as the map needs it. A structural subset of the API's `SafeZoneHub`. */
export interface MapHub {
  id: string;
  name: string;
  /** Wire form — "mall", "barangay_hall", … Decides the glyph. */
  type: string;
  latitude: number;
  longitude: number;
  isActive: boolean;
  /**
   * True for the nearest hubs when the marketplace map has a user position.
   * Optional so item-detail and listing maps stay unmarked.
   */
  nearby?: boolean;
  /** Live listings offered here, for a green count on the pin (30 Nov 2026). */
  listings?: number;
}

export interface MapUserLocation {
  latitude: number;
  longitude: number;
}

export type MapMessage =
  /** Leaflet is up and the first tile request is in flight. */
  | { type: "ready" }
  /**
   * The tile layer's verdict, sent at most once each way.
   * `ok: true` on the first tile that paints; `ok: false` only when enough
   * have failed that "slow" is no longer an honest description.
   */
  | { type: "tiles"; ok: boolean }
  /** A pin was tapped. */
  | { type: "hub"; id: string }
  /** The map itself was tapped — anywhere that is not a pin. */
  | { type: "background" };

/** Narrows an arbitrary parsed message. Unknown shapes return null, never throw. */
export function parseMapMessage(raw: string): MapMessage | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const m = value as Partial<MapMessage> & { type?: unknown };

  switch (m.type) {
    case "ready":
    case "background":
      return { type: m.type };
    case "tiles":
      return typeof (m as { ok?: unknown }).ok === "boolean"
        ? { type: "tiles", ok: (m as { ok: boolean }).ok }
        : null;
    case "hub":
      return typeof (m as { id?: unknown }).id === "string"
        ? { type: "hub", id: (m as { id: string }).id }
        : null;
    default:
      return null;
  }
}

/* ──────────────────────────── the pin design ────────────────────────── */

/**
 * Pins mark HUBS. There is no pin on this map for a seller.
 *
 * That is the privacy line the entire Safe-Zone design exists to hold, so it is
 * restated at the one place a coordinate becomes a dot on a screen: the only
 * latitude that reaches this file is a hub's, which is a mall entrance or a
 * barangay covered court and belongs to nobody. `Item.pickup` — coarsened or
 * not — is a claim about where a person lives, and it never enters this module.
 * There is no code path here that could draw one; `MapHub` has no field for it.
 *
 * ── Why the glyph carries the type and the colour does not ──────────────────
 *
 * Five hub types could be five colours, and that would read as a different app.
 * The design language has one green, and a map speaking a palette nothing else
 * on the screen uses is the sort of thing that makes a feature look bolted on.
 * So every active pin is `color.forest` and the GLYPH is the differentiator —
 * which is also how a paper map has always done it, and it survives being
 * looked at by someone who cannot distinguish the colours.
 *
 * Deactivated pins are the exception and are grey, because there the colour is
 * not naming a category, it is saying "this one is not available" — the same
 * job `color.inkStale` does for a struck-through hub row on item detail.
 */

/**
 * Glyph paths, drawn in a 16×16 box, stroked. Keyed by the API's wire type.
 *
 * EXPORTED so the legend can draw the identical marks with react-native-svg.
 * The legend exists to say "this glyph means police station", which it can only
 * do if it is the same glyph — two hand-matched copies would drift the first
 * time one was tuned, and a legend that quietly stops matching the map is worse
 * than none.
 */
export const GLYPHS: Record<string, string> = {
  // A shopfront: awning, box, doorway.
  mall: "M3 6.5 4.5 3h7L13 6.5M3 6.5V13h10V6.5M3 6.5h10M6.5 13V9.5h3V13",
  // A civic building: pediment, columns, plinth.
  barangay_hall: "M2.5 6.5 8 3l5.5 3.5M4 7.5v4.5M6.5 7.5v4.5M9.5 7.5v4.5M12 7.5v4.5M3 13h10",
  // A shield.
  police_station: "M8 2.5 13 4.5v4c0 3.1-2.2 4.7-5 5.6-2.8-.9-5-2.5-5-5.6v-4L8 2.5Z",
  // A tree over open ground.
  public_plaza: "M8 2.5 4.5 8H7l-2.5 3.5h7L9 8h2.5L8 2.5ZM8 11.5V14",
  // A bus: body, window band, wheels.
  transport_hub: "M3.5 3.5h9V11h-9V3.5ZM3.5 7h9M5.5 11v1.5M10.5 11v1.5",
};

/** The mark for a type we have no glyph for — a dot, never a broken pin. */
export const FALLBACK_GLYPH = "M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z";

/** The box every glyph above is authored in. The legend needs it too. */
export const GLYPH_BOX = 16;

/**
 * Palette, mirrored from `theme/tokens.js`.
 *
 * A HAND-KEPT COPY, and the honest word for it — same arrangement as
 * `CONDITIONS` in api/browse.ts. These values cross into a string of HTML that
 * Metro never parses as JS, so `tokens.js` cannot be imported into the document
 * itself; importing it here and interpolating would work but would put five
 * colours in two places anyway. Written down once, in the file that draws them.
 */
const PIN = {
  active: { body: "#1B4D2B", disc: "#FAFAF7", glyph: "#1B4D2B" },
  inactive: { body: "#A8A69A", disc: "#F1EFE8", glyph: "#8C8A7E" },
  ring: "#FAFAF7",
  selectedRing: "#3DBE5A",
  nearbyRing: "#3DBE5A",
  /** The light halo behind a selected pin's head (color.greenLine). */
  selectedHalo: "#D2EAD8",
};

/**
 * Cluster bubbles (round 2, 3 Dec 2026): a green disc (rd.green, #1F7A3A)
 * with a white inner ring and a white count, about 5.4:1. Drawn by the
 * .baylo-cluster CSS below; kept here so the palette stays in one place.
 */
const CLUSTER = { fill: "#1F7A3A", text: "#FFFFFF", ring: "#FFFFFF" };

/** The viewer's position: a plain blue dot, white border, soft halo. */
const USER_DOT = { fill: "#1167D8", border: "#FFFFFF", halo: "rgba(17, 103, 216, 0.18)" };

/**
 * How close, in screen pixels, two pins must be to share a bubble. The pin is
 * 32 px wide; 48 merges pins that overlap or nearly touch, and leaves pins a
 * finger-width apart as separate targets.
 */
const CLUSTER_RADIUS_PX = 48;

/* ─────────────────────────────── the page ───────────────────────────── */

/**
 * `</script>` inside injected JSON would close the tag that carries it, which
 * turns the rest of the payload into visible text. Hub names are seeded data
 * and contain nothing of the sort; this is here so that stays true when hubs
 * become admin-editable.
 */
const safeJson = (value: unknown): string =>
  JSON.stringify(value).replace(/<\/(script)/gi, "<\\/$1");

export interface MapHtmlOptions {
  hubs: MapHub[];
  userLocation?: MapUserLocation | null;
  /**
   * Open focused on one hub rather than fitted to all of them. Used by the item
   * detail map, where one card's worth of hubs is the whole subject.
   */
  focusHubId?: string;
  /** Draw at a fixed scale with gestures off — the inline preview on item detail. */
  interactive: boolean;
  /** Levels wider than the fitted view. The item-detail preview uses it. */
  zoomOut?: number;
  /**
   * A pin drawn SELECTED from the start (the light ring), for a still preview
   * that has no selection of its own: the hub page's map strip.
   */
  highlightHubId?: string;
  /**
   * Merge close pins into numbered bubbles even on a still map. The market
   * strip uses it so 25 hubs stop stacking their labels (round 2, 3 Dec 2026).
   * Interactive maps always cluster.
   */
  cluster?: boolean;
  /**
   * Open fitted to every hub passed in, even when the user's position is
   * known. The hub picker's search uses it so the map moves to the matches
   * instead of staying on you and the hubs you already chose (3 Dec 2026).
   */
  fitHubs?: boolean;
}

export function buildMapHtml({
  hubs,
  userLocation,
  focusHubId,
  interactive,
  zoomOut,
  highlightHubId,
  cluster,
  fitHubs,
}: MapHtmlOptions): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
<style>${LEAFLET_CSS}</style>
<style>${MARKERCLUSTER_CSS}</style>
<style>
  /* Cluster bubbles: Baylo green, sized by count in iconCreateFunction. */
  .baylo-cluster-wrap { background: none; border: 0; }
  /* A group of hubs: a green bubble with the count (round 2, 3 Dec 2026),
     the same mark on every map. Tap it, or zoom in, and the pins come back. */
  .baylo-cluster {
    position: absolute;
    left: 0;
    top: 0;
    transform: translate(-50%, -50%);
    min-width: 36px;
    height: 36px;
    padding: 0 6px;
    box-sizing: border-box;
    border-radius: 18px;
    background: #1F7A3A;
    color: #FFFFFF;
    display: flex;
    align-items: center;
    justify-content: center;
    white-space: nowrap;
    font: 800 14px sans-serif;
    box-shadow: inset 0 0 0 2px #FFFFFF, 0 0 0 4px rgba(31, 122, 58, 0.25), 0 2px 6px rgba(20, 20, 15, 0.25);
  }
  html, body { margin: 0; padding: 0; height: 100%; background: #EDEBE3; }
  /* The canvas colour under the tiles. Matches the app's divider grey so the
     gap before the first tile paints reads as "loading", not as "broken". */
  #map { position: absolute; inset: 0; background: #EDEBE3; outline: none; }

  /* Leaflet's own attribution control is OFF (see the map options below) and
     the credit is drawn natively instead — see MapAttribution. Leaflet's
     control lives inside this document, where a styling mistake or a future
     Leaflet change could hide it silently while tiles kept rendering. A licence
     condition should not be able to fail quietly. */
  .leaflet-control-container { display: none; }

  /* Pins are LABELS (4 Nov 2026): a small icon and the place's short name,
     with a point under it, so a place reads without tapping it. Anchored by
     transform at the pin's ground point, which Leaflet puts at (0, 0). */
  .baylo-pin { background: none; border: 0; }
  .baylo-label {
    position: absolute;
    left: 0;
    top: 0;
    transform: translate(-50%, calc(-100% - 6px));
    display: flex;
    align-items: center;
    gap: 5px;
    height: 30px;
    padding: 0 10px 0 4px;
    border-radius: 15px;
    background: #FFFFFF;
    color: #14140F;
    white-space: nowrap;
    font: 700 12px sans-serif;
    box-shadow: 0 2px 8px rgba(20, 20, 15, 0.24);
    transition: transform 120ms ease-out;
  }
  .baylo-label::after {
    content: "";
    position: absolute;
    left: 50%;
    bottom: -4px;
    width: 9px;
    height: 9px;
    margin-left: -4.5px;
    background: inherit;
    transform: rotate(45deg);
  }
  .baylo-label .disc {
    width: 22px;
    height: 22px;
    border-radius: 11px;
    background: #EAF6EC;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  /* Listings at this hub (30 Nov 2026): a small green count after the name. */
  .baylo-label .cnt { margin-left: 2px; background: #0F6A24; color: #fff; border-radius: 999px; padding: 1px 6px; font-size: 11px; font-weight: 800; line-height: 15px; }
  .baylo-label.is-inactive { color: #8C8A7E; text-decoration: line-through; }
  .baylo-label.is-inactive .disc { background: #F1EFE8; }
  .baylo-label.is-nearby { box-shadow: 0 0 0 2px #3DBE5A, 0 2px 8px rgba(20, 20, 15, 0.24); }
  .baylo-label.is-selected {
    height: 40px;
    padding: 0 14px 0 5px;
    border-radius: 20px;
    background: #1B4D2B;
    color: #FFFFFF;
    font-size: 14px;
    font-weight: 800;
    box-shadow: 0 0 0 6px rgba(61, 190, 90, 0.3), 0 4px 12px rgba(20, 20, 15, 0.3);
  }
  /* Pin C: a yellow sticker over a white name tag. Its bottom edge sits on
     the ground point. */
  .baylo-sel {
    position: absolute;
    left: 0;
    top: 0;
    transform: translate(-50%, -100%);
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .baylo-sel .stk {
    width: 42px;
    height: 42px;
    border-radius: 21px;
    background: #F6D35A;
    display: flex;
    align-items: center;
    justify-content: center;
    transform: rotate(-8deg);
    outline: 2px dashed rgba(20, 20, 15, 0.35);
    outline-offset: -7px;
    box-shadow: 0 0 0 3px #FFFFFF, 0 3px 8px rgba(20, 20, 15, 0.25);
  }
  .baylo-sel b {
    margin-top: 6px;
    background: #FFFFFF;
    color: #14140F;
    font: 700 13px sans-serif;
    white-space: nowrap;
    padding: 5px 10px;
    border-radius: 4px;
    transform: rotate(-2deg);
    box-shadow: 0 2px 6px rgba(20, 20, 15, 0.2);
  }
  .baylo-sel.is-inactive b { color: #8C8A7E; text-decoration: line-through; }
  .baylo-label.is-selected .disc { width: 30px; height: 30px; border-radius: 15px; background: #3DBE5A; }
  /* The tapped pin lifts slightly and takes a green ring. Transform only, so it
     never reflows the tile layer underneath. */

  /* The viewer: a blue dot with a white border and a soft halo. No text
     label -- the dot is the convention every map app uses, and a "You are
     here" pill covered the pins around it. */
  .baylo-user-location { background: none; border: 0; }
  .baylo-user-dot {
    display: block;
    box-sizing: border-box;
    width: 18px;
    height: 18px;
    margin: 9px;
    border-radius: 50%;
    background: ${USER_DOT.fill};
    border: 3px solid ${USER_DOT.border};
    box-shadow: 0 0 0 9px ${USER_DOT.halo}, 0 1px 4px rgba(20, 20, 15, 0.3);
  }

  /* Kills the blue tap flash Android WebView paints over the pin. */
  * { -webkit-tap-highlight-color: transparent; }
</style>
</head>
<body>
<div id="map"></div>
<script>${LEAFLET_JS}</script>
<script>${MARKERCLUSTER_JS}</script>
<script>
(function () {
  var HUBS = ${safeJson(hubs)};
  var USER_LOCATION = ${safeJson(userLocation ?? null)};
  var FOCUS_ID = ${safeJson(focusHubId ?? null)};
  var INTERACTIVE = ${interactive ? "true" : "false"};
  var ZOOM_OUT = ${Math.max(0, Math.round(zoomOut ?? 0))};
  var HIGHLIGHT_ID = ${safeJson(highlightHubId ?? null)};
  var FIT_HUBS = ${fitHubs ? "true" : "false"};
  var CLUSTERED = ${interactive || cluster ? "true" : "false"};
  var GLYPHS = ${safeJson(GLYPHS)};
  var FALLBACK_GLYPH = ${safeJson(FALLBACK_GLYPH)};
  var PIN = ${safeJson(PIN)};

  function post(msg) {
    if (window.ReactNativeWebView) {
      window.ReactNativeWebView.postMessage(JSON.stringify(msg));
    }
  }

  /* ── the map ─────────────────────────────────────────────────────────── */

  var map = L.map('map', {
    zoomControl: false,
    // Off; the credit is a native view over this one. See the CSS note.
    attributionControl: false,
    minZoom: ${MIN_ZOOM},
    maxZoom: ${MAX_ZOOM},
    maxBounds: L.latLngBounds(
      [${MAX_BOUNDS.southWest.latitude}, ${MAX_BOUNDS.southWest.longitude}],
      [${MAX_BOUNDS.northEast.latitude}, ${MAX_BOUNDS.northEast.longitude}]
    ),
    // Rubber-banding back into bounds rather than a hard stop, so the fence
    // feels like an edge instead of a bug.
    maxBoundsViscosity: 0.85,
    // The whole interaction set, off in one place for the inline preview.
    dragging: INTERACTIVE,
    touchZoom: INTERACTIVE,
    doubleClickZoom: INTERACTIVE,
    scrollWheelZoom: false,
    boxZoom: false,
    keyboard: false,
    // A one-finger drag inside the preview must scroll the SCREEN, not pan a
    // map the user cannot zoom anyway.
    tap: true
  });

  var tiles = L.tileLayer(${safeJson(TILE_URL)}, {
    maxZoom: ${MAX_ZOOM},
    keepBuffer: ${KEEP_BUFFER},
    // Draw while panning rather than only on settle: with keepBuffer this costs
    // no extra requests and avoids a blank band at the leading edge of a drag.
    updateWhenIdle: false,
    crossOrigin: false
  });

  /* ── tile health ─────────────────────────────────────────────────────── */
  //
  // Reported at most once in each direction. "Some tiles failed" is normal on a
  // moving phone and must not put a failure screen over a usable map, so a
  // failure is only declared while NOTHING has painted yet.

  var okPosted = false;
  var failPosted = false;
  var errorCount = 0;

  tiles.on('tileload', function () {
    if (okPosted) return;
    okPosted = true;
    post({ type: 'tiles', ok: true });
  });

  tiles.on('tileerror', function () {
    errorCount++;
    // Four is about one screenful's worth at these zooms — enough that this is
    // the server or the network, not one unlucky request.
    if (!okPosted && !failPosted && errorCount >= 4) {
      failPosted = true;
      post({ type: 'tiles', ok: false });
    }
  });

  // Nothing at all after 12s is its own failure: a hung DNS lookup or a captive
  // portal never fires 'tileerror', so without this the map spins forever.
  setTimeout(function () {
    if (!okPosted && !failPosted) {
      failPosted = true;
      post({ type: 'tiles', ok: false });
    }
  }, 12000);

  tiles.addTo(map);

  /* ── pins ────────────────────────────────────────────────────────────── */

  function esc(text) {
    return String(text).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  /* The label's short name: generic words dropped from both ends, then the
     first and last words that are left -- "Gaisano Grand Cordova" reads
     "Gaisano Cordova", "Barangay Canjulao" reads "Canjulao". Keeping only the
     first word made every Gaisano on the map read "Gaisano" (3 Dec 2026).
     The tapped pin shows the whole name. */
  var GENERIC = { barangay: 1, brgy: 1, "brgy.": 1, the: 1, police: 1, station: 1, city: 1, municipal: 1 };
  var TRAILING = { hall: 1, mall: 1, station: 1, center: 1, centre: 1, office: 1, city: 1, building: 1 };
  function shortName(name) {
    var words = String(name).split(/[ \t]+/).filter(Boolean);
    var dropped = null;
    while (words.length > 1 && GENERIC[words[0].toLowerCase()]) dropped = words.shift();
    // "Police Station 1" would read "1": keep the word before a bare number.
    if (dropped && /^[0-9]+$/.test(words[0])) words.unshift(dropped);
    while (words.length > 1 && TRAILING[words[words.length - 1].toLowerCase()]) words.pop();
    if (words.length === 0) return String(name);
    if (words.length === 1) return words[0];
    return words[0] + " " + words[words.length - 1];
  }

  function pinHtml(hub, selected) {
    var c = hub.isActive ? PIN.active : PIN.inactive;
    var glyph = GLYPHS[hub.type] || FALLBACK_GLYPH;
    var size = selected ? 18 : 14;
    var stroke = selected ? "#0B2A15" : c.glyph;
    var full = String(hub.name);
    var label = selected ? (full.length > 26 ? full.slice(0, 25) + "\u2026" : full) : shortName(full);
    if (selected) {
      // Pin C (3 Dec 2026): the tapped or highlighted hub is a yellow sticker
      // with its full name on a white tag under it, in place of the bold green
      // pill.
      return (
        '<div class="baylo-sel' + (hub.isActive ? '' : ' is-inactive') + '">' +
          '<span class="stk"><svg width="18" height="18" viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg">' +
            '<g fill="none" stroke="#14140F" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
              '<path d="' + glyph + '"/>' +
            '</g>' +
          '</svg></span>' +
          '<b>' + esc(label) + '</b>' +
        '</div>'
      );
    }
    var cls = "baylo-label" + (selected ? " is-selected" : "") + (hub.nearby && !selected ? " is-nearby" : "") + (hub.isActive ? "" : " is-inactive");
    return (
      '<div class="' + cls + '">' +
        '<span class="disc"><svg width="' + size + '" height="' + size + '" viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg">' +
          '<g fill="none" stroke="' + stroke + '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="' + glyph + '"/>' +
          '</g>' +
        '</svg></span>' +
        esc(label) +
        (hub.listings > 0 ? '<span class="cnt">' + (hub.listings > 99 ? "99+" : hub.listings) + '</span>' : '') +
      '</div>'
    );
  }

  function iconFor(hub, selected) {
    return L.divIcon({
      className: 'baylo-pin',
      html: pinHtml(hub, selected),
      // No box: the label positions itself above the ground point by CSS,
      // so a long name never shifts where the pin is.
      iconSize: null,
      iconAnchor: [0, 0]
    });
  }

  var markers = {};
  var selectedId = HIGHLIGHT_ID;

  /* ── clusters ────────────────────────────────────────────────────────────
     Pins within CLUSTER_RADIUS_PX of each other merge into one numbered
     bubble; zooming in splits it, and tapping it zooms to its pins. At the
     deepest zoom, pins at the same spot fan out (spiderfy) instead.
     Interactive map only: the inline preview on item detail shows one
     listing's hubs at a fixed scale and has nothing to zoom into. */
  var clusters = CLUSTERED
    ? L.markerClusterGroup({
        maxClusterRadius: ${CLUSTER_RADIUS_PX},
        showCoverageOnHover: false,
        spiderfyOnMaxZoom: true,
        zoomToBoundsOnClick: INTERACTIVE,
        iconCreateFunction: function (cluster) {
          var n = cluster.getChildCount();
          return L.divIcon({
            className: 'baylo-cluster-wrap',
            html: '<div class="baylo-cluster" role="img" aria-label="' + n + ' safe hubs">' + n + '</div>',
            iconSize: null,
            iconAnchor: [0, 0]
          });
        }
      })
    : null;

  HUBS.forEach(function (hub) {
    var marker = L.marker([hub.latitude, hub.longitude], {
      icon: iconFor(hub, hub.id === HIGHLIGHT_ID),
      keyboard: false,
      title: hub.name,
      alt: hub.name,
      // Active hubs sit above deactivated ones where they overlap: the one you
      // can still be sent to should be the one you can hit.
      zIndexOffset: hub.nearby ? 1600 : hub.isActive ? 1000 : 0,
      interactive: INTERACTIVE
    });
    marker.on('click', function () {
      select(hub.id);
      post({ type: 'hub', id: hub.id });
    });
    if (clusters) clusters.addLayer(marker);
    else marker.addTo(map);
    markers[hub.id] = { hub: hub, marker: marker };
  });
  if (clusters) map.addLayer(clusters);

  if (USER_LOCATION) {
    L.marker([USER_LOCATION.latitude, USER_LOCATION.longitude], {
      icon: L.divIcon({
        className: 'baylo-user-location',
        html: '<span class="baylo-user-dot" role="img" aria-label="Your location"></span>',
        iconSize: [36, 36],
        iconAnchor: [18, 18]
      }),
      interactive: false,
      zIndexOffset: 2000
    }).addTo(map);
  }

  function select(id) {
    if (selectedId === id) return;
    [selectedId, id].forEach(function (which) {
      if (!which || !markers[which]) return;
      var entry = markers[which];
      entry.marker.setIcon(iconFor(entry.hub, which === id));
    });
    selectedId = id;
  }

  /* A hub chosen from OUTSIDE the map (the nearby strip under it) may be
     inside a bubble, or off screen, where highlighting its pin would change
     nothing visible. zoomToShowLayer zooms and pans until the pin is its own
     marker (spiderfying at the deepest zoom if it must), then the pin is
     highlighted. A pin the person just tapped is already visible, so this is
     a plain select for it. */
  function reveal(id) {
    var entry = markers[id];
    if (!entry) return;
    if (clusters && clusters.getVisibleParent(entry.marker) !== entry.marker) {
      clusters.zoomToShowLayer(entry.marker, function () { select(id); });
    } else {
      select(id);
    }
  }

  map.on('click', function () {
    select(null);
    post({ type: 'background' });
  });

  /* ── the opening view ────────────────────────────────────────────────── */

  var FIT_PADDING = [
    [${FIT_PADDING.top}, ${FIT_PADDING.left}],
    [${FIT_PADDING.bottom}, ${FIT_PADDING.right}]
  ];

  function fitPoints(pts, animate) {
    if (pts.length === 0) {
      // No hubs is a legitimate state, not an error — the shell draws the copy
      // for it over this. Metro Cebu is still the right thing to be looking at.
      map.setView([${DEFAULT_CENTER.latitude}, ${DEFAULT_CENTER.longitude}], ${DEFAULT_ZOOM});
      return;
    }
    if (pts.length === 1) {
      // fitBounds on a single point has no scale to work from and snaps to
      // maxZoom, which shows four roof tiles and no context.
      map.setView(pts[0], ${SINGLE_HUB_ZOOM} - ZOOM_OUT, { animate: !!animate });
      return;
    }
    var bounds = L.latLngBounds(pts);
    if (ZOOM_OUT > 0) {
      // The listing preview: the fitted zoom, then ZOOM_OUT levels wider, so
      // the pins sit in their neighbourhood rather than filling the frame.
      var fitted = map.getBoundsZoom(bounds, false, L.point(
        FIT_PADDING[0][1] + FIT_PADDING[1][1],
        FIT_PADDING[0][0] + FIT_PADDING[1][0]
      ));
      map.setView(bounds.getCenter(), Math.min(fitted, ${SINGLE_HUB_ZOOM}) - ZOOM_OUT, { animate: !!animate });
      return;
    }
    map.fitBounds(bounds, {
      paddingTopLeft: FIT_PADDING[0],
      paddingBottomRight: FIT_PADDING[1],
      maxZoom: ${SINGLE_HUB_ZOOM},
      animate: !!animate
    });
  }

  function fitAll(animate) {
    fitPoints(HUBS.map(function (h) { return [h.latitude, h.longitude]; }), animate);
  }

  function userInBounds() {
    return USER_LOCATION &&
      USER_LOCATION.latitude >= ${MAX_BOUNDS.southWest.latitude} &&
      USER_LOCATION.latitude <= ${MAX_BOUNDS.northEast.latitude} &&
      USER_LOCATION.longitude >= ${MAX_BOUNDS.southWest.longitude} &&
      USER_LOCATION.longitude <= ${MAX_BOUNDS.northEast.longitude};
  }

  /* You + the highlighted nearby hubs, so "near me" is the opening picture.
     Falls back to every hub when location is off or outside Metro Cebu. */
  function fitNearby(animate) {
    var pts = [];
    if (userInBounds()) pts.push([USER_LOCATION.latitude, USER_LOCATION.longitude]);
    HUBS.forEach(function (h) {
      if (h.nearby) pts.push([h.latitude, h.longitude]);
    });
    if (pts.length === 0) {
      fitAll(animate);
      return;
    }
    fitPoints(pts, animate);
  }

  function openingView() {
    if (FOCUS_ID && markers[FOCUS_ID]) {
      var f = markers[FOCUS_ID].hub;
      map.setView([f.latitude, f.longitude], ${SINGLE_HUB_ZOOM});
      // reveal, not select: at this zoom the pin can still sit in a bubble.
      reveal(FOCUS_ID);
    } else if (USER_LOCATION && !FIT_HUBS) {
      fitNearby(false);
    } else {
      fitAll(false);
    }
  }
  openingView();

  /* THE OPENING FIT RUNS AGAIN ONCE THE VIEW HAS ITS REAL SIZE (1 Oct 2026).
     This document can run before the native WebView is measured (see the
     onLoadEnd note in HubMap). fitBounds against a too-small viewport picks a
     far-out zoom -- the whole island instead of the hubs -- and the later
     invalidateSize() fixed the size but never the zoom. So the first
     invalidate() re-fits, unless the person has already touched the map:
     moving it under their finger would be worse than a wide first view. */
  var touched = false;
  var refitted = false;
  document.getElementById('map').addEventListener('touchstart', function () { touched = true; }, { passive: true });

  /* ── the RN-callable surface ─────────────────────────────────────────── */
  //
  // Everything here exists so the shell can change the map WITHOUT remounting
  // the WebView. A remount re-runs this whole document and re-requests every
  // tile on screen, which is exactly what the tile policy asks us not to do.

  window.__baylo = {
    focus: function (id, zoom) {
      var entry = markers[id];
      if (!entry) return;
      map.setView([entry.hub.latitude, entry.hub.longitude], zoom || ${SINGLE_HUB_ZOOM}, { animate: true });
      // The zoom above may still leave it in a bubble; reveal() finishes the job.
      map.once('moveend', function () { reveal(id); });
    },
    // From RN whenever the selection changes: a strip tap, a pin tap echoed
    // back, or a sheet closing (null). See reveal().
    select: function (id) {
      if (id) reveal(id);
      else select(null);
    },
    fitAll: function () { fitAll(true); },
    retryTiles: function () {
      okPosted = false;
      failPosted = false;
      errorCount = 0;
      tiles.redraw();
    },
    invalidate: function () {
      map.invalidateSize();
      if (!refitted && !touched) {
        refitted = true;
        openingView();
      }
    }
  };

  post({ type: 'ready' });
}());
</script>
</body>
</html>`;
}
