import "../global.css";

import { useFonts } from "expo-font";
import {
  Figtree_400Regular,
  Figtree_500Medium,
  Figtree_600SemiBold,
  Figtree_700Bold,
} from "@expo-google-fonts/figtree";
import { Stack, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { QueryClientProvider } from "@tanstack/react-query";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { readCachedBrackets } from "../src/api/brackets";
import { createQueryClient } from "../src/api/queryClient";
import { DialogHost } from "../src/components/dialog";
import { PostedDialog } from "../src/components/PostedDialog";
import { Splash } from "../src/components/Splash";
import { SessionProvider, useSession } from "../src/auth/session";
import { OPENING_BACKGROUND } from "../src/media/opening-tier";
import { readOpeningTier } from "../src/media/opening-tier-store";
import { sheetColor } from "../src/theme/auth-sheet-tokens";
import { color } from "../src/theme/tokens";
import { installNavGuard } from "../src/lib/nav-guard";

// One press, one screen: see src/lib/nav-guard.ts.
installNavGuard();

/**
 * Created once, at module scope, NOT inside the component.
 *
 * A client constructed in the render body is a new client on every render, and
 * every cached query dies with the old one. The symptom is a feed that refetches
 * on any state change anywhere above it.
 */
const queryClient = createQueryClient();

// The opening film's cached tier, read now so the one SecureStore round-trip
// overlaps the font load instead of starting when the intro mounts. Memoised
// and never rejects; app/intro.tsx awaits the same promise.
void readOpeningTier();

// The bracket table the last launch saved (the server works the limits out
// from listing data since 28 Nov 2026), read now for the same reason: it lands
// during the font load, before any listing renders. Never rejects.
void readCachedBrackets();

/**
 * Every face the type scale names, keyed by the string `tokens.font` asks for.
 *
 * THE KEY IS THE CONTRACT. React Native resolves `fontFamily` by matching this
 * name, and a miss is not an error — it silently paints the system face, which
 * is the one failure mode in the whole type system that looks like a design
 * decision rather than a bug. So the keys here are the PostScript names, which
 * are also the file basenames, which are also what `tokens.font` holds: three
 * places that have to agree, kept trivially checkable by all three being the
 * same string.
 *
 * WHY THIS EXISTS AT ALL when `app.json` already embeds the same twelve files
 * through the expo-font config plugin. The plugin copies them into the native
 * project, so they resolve in a build that includes that step and in nothing
 * else — not in Expo Go, not on web, and not in an installed shell that predates
 * the fonts being added while Metro happily serves it new JS. That last case is
 * silent and survives a reload, because the JS is fresh and only the assets are
 * stale. Loading them from the bundle as well costs one await at boot and makes
 * the type independent of when the native side was last built.
 *
 * Archivo is loaded and unreferenced by the current scale. It is the auth
 * screens' display face, kept embedded so those screens are not the thing that
 * breaks the next time the scale is retuned.
 */
const FONTS = {
  "Figtree_400Regular": Figtree_400Regular,
  "Figtree_500Medium": Figtree_500Medium,
  "Figtree_600SemiBold": Figtree_600SemiBold,
  "Figtree_700Bold": Figtree_700Bold,
  "BricolageGrotesque-Bold": require("../assets/fonts/BricolageGrotesque-Bold.ttf"),
  "BricolageGrotesque-SemiBold": require("../assets/fonts/BricolageGrotesque-SemiBold.ttf"),
  "PublicSans-Regular": require("../assets/fonts/PublicSans-Regular.ttf"),
  "PublicSans-Medium": require("../assets/fonts/PublicSans-Medium.ttf"),
  "PublicSans-SemiBold": require("../assets/fonts/PublicSans-SemiBold.ttf"),
  "PublicSans-Bold": require("../assets/fonts/PublicSans-Bold.ttf"),
  "JetBrainsMono-Regular": require("../assets/fonts/JetBrainsMono-Regular.ttf"),
  // 500, and it has to be its own family: the auth spec's rejection-panel value
  // is Mono Medium, and asking Android for Regular at weight 500 synthesises a
  // face rather than using this file.
  "JetBrainsMono-Medium": require("../assets/fonts/JetBrainsMono-Medium.ttf"),
  "Archivo-Regular": require("../assets/fonts/Archivo-Regular.ttf"),
  "Archivo-Medium": require("../assets/fonts/Archivo-Medium.ttf"),
  "Archivo-SemiBold": require("../assets/fonts/Archivo-SemiBold.ttf"),
  "Archivo-Bold": require("../assets/fonts/Archivo-Bold.ttf"),
  "Archivo-ExtraBold": require("../assets/fonts/Archivo-ExtraBold.ttf"),
};

/**
 * Provider order is load-bearing:
 *
 *   QueryClientProvider  — SessionProvider calls useQueryClient() to clear the
 *                          cache on sign-in and sign-out, so it must be inside.
 *   SessionProvider      — both route groups read from it.
 *   SafeAreaProvider     — the tab bar and header measure insets.
 */
export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(FONTS);

  // Held on the splash until the faces are in, because the alternative is a
  // visible reflow: the wordmark and every item title would paint in the system
  // face and then jump when Bricolage lands, on the first screen of the app.
  //
  // A LOAD FAILURE RENDERS ANYWAY. Falling back to the system face is a degraded
  // app; a permanent spinner is no app. `fontError` is the only thing standing
  // between a corrupt asset and a boot that never finishes, so it releases the
  // gate rather than being swallowed.
  if (!fontsLoaded && !fontError) return <Splash tone="boot" waitingOn="Loading the app’s fonts" />;

  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <SafeAreaProvider>
          <ThemedStatusBar />
          <Stack
            screenOptions={{
              headerShown: false,
              // Without this the navigator's own background flashes in the
              // platform default between screens, which is very visible against
              // a canvas that is not the platform default.
              contentStyle: { backgroundColor: color.surface },
            }}
          >
            {/*
              THE TWO DARK-GROUNDED ROUTES, DECLARED ONLY TO CORRECT THE COLOUR
              BEHIND THEM.

              The default above is the app canvas, which is right for the feed
              and wrong for these two: the intro is a film on #14140F and the
              auth screens are a sheet over a band on the same ground, so the
              navigator painting cream behind either one shows as a white flash
              in the gap between a screen unmounting and the next one's first
              paint. It is most visible on exactly the transition this build
              adds — intro → login — where both screens are dark and only the
              navigator between them was not.

              `animation: "fade"` on the intro is the SAME problem solved from
              the other end. It is left with `replace`, and the old value here
              was "none" — chosen because a slide would animate a screen that has
              already ended out over one that has not started. That reasoning
              still holds against a slide and never held against a fade: a hard
              cut off a film's last frame reads as the app freezing, not as the
              film ending.

              WHICH SCREEN'S ANIMATION THIS ACTUALLY IS. react-native-screens
              takes the animation from the INCOMING screen on a replace only when
              `replaceAnimation` is "push"; the default is "pop", so a replace
              uses the OUTGOING screen's — this one's — and draws it on top of
              the arriving screen while it plays. That is exactly the layering a
              cross-fade off a video wants, and it is why this option belongs on
              the intro rather than on (auth).

              It is a 150ms alpha in both directions, fixed on Android
              (`animationDuration` only reaches the iOS side of a fade). Both
              screens are grounded in the same #14140F, so there is nothing to
              see through the dissolve but the two pictures.

              Declaring these does not opt the other routes out of file-based
              discovery; they keep the defaults above.
            */}
            {/* "/" too, since the intro exits to it: the fork renders a
                Redirect or the session <Splash>, and its navigator ground
                shows for the frame in between. */}
            <Stack.Screen
              name="index"
              options={{ contentStyle: { backgroundColor: OPENING_BACKGROUND } }}
            />
            <Stack.Screen
              name="intro"
              options={{ animation: "fade", contentStyle: { backgroundColor: OPENING_BACKGROUND } }}
            />
            <Stack.Screen
              name="(auth)"
              options={{ contentStyle: { backgroundColor: sheetColor.frame } }}
            />
            {/*
              Premium is a bottom sheet, not a page. The route stays so
              `openPremium()` is still the one way in; this makes it draw over
              the screen that opened it with no navigator slide of its own —
              the `OfferSheet` inside brings the slide-up and the scrim.
            */}
            <Stack.Screen
              name="premium"
              options={{
                presentation: "transparentModal",
                animation: "none",
                contentStyle: { backgroundColor: "transparent" },
              }}
            />
            {/*
              Stories (2 Oct 2026). The viewer covers everything on a dark
              ground and fades in, so nothing slides under a story; the share
              screen rises from the bottom like the sheet it replaces.
            */}
            <Stack.Screen
              name="story"
              options={{
                presentation: "fullScreenModal",
                animation: "fade",
                contentStyle: { backgroundColor: color.ink },
              }}
            />
            <Stack.Screen name="share-story" options={{ animation: "slide_from_bottom" }} />
          </Stack>
          {/* The "Your listing is up." popup. Here, under every screen, because
              the wizard that triggers it has already popped by the time it
              shows — see src/post/posted-notice.ts. */}
          <PostedDialog />
          {/* Every confirmation and error dialog in the app — the themed
              replacement for Alert.alert. Mounted after PostedDialog so it
              draws above it; it also waits for it. See components/dialog. */}
          <DialogHost />
        </SafeAreaProvider>
      </SessionProvider>
    </QueryClientProvider>
  );
}

/**
 * The status bar belongs to whichever half of the app is on screen.
 *
 * The two halves are opposite grounds: (app) is a light surface set and needs
 * dark status-bar content, (auth) is a green field under a white card and needs
 * light. Rather than each group setting it — which would mean touching the auth
 * tree to fix a change made behind the gate, and would leave the bar in
 * whichever style unmounted last — it is derived here from the one fact that
 * decides which tree is mounted at all.
 *
 * The opening routes count as the dark half whatever the session says: the
 * intro now plays for signed-in people too, and it, the "/" fork and the
 * <Splash> shown during the SecureStore read are all on OPENING_BACKGROUND.
 */
function ThemedStatusBar() {
  const { session, isLoading } = useSession();
  // Segments, not the pathname: (app)/index — the Community tab — is ALSO "/"
  // as a path, and it is a light screen, but its first segment is "(app)". The
  // root fork has no segments (or a bare "index"); the typed-routes tuple does
  // not admit the empty case, hence the widening.
  const first = (useSegments() as string[])[0];
  const onOpeningGround = isLoading || first === undefined || first === "index" || first === "intro";
  return <StatusBar style={onOpeningGround || !session ? "light" : "dark"} />;
}
