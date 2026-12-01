import type { useRouter } from "expo-router";

/**
 * Open the Safe Hub map (board 13, /hub-map) centred on ONE hub, with that
 * hub selected. Every "show me this hub on the map" goes to the one map.
 */
export function openHubOnMap(router: Pick<ReturnType<typeof useRouter>, "push">, hubId: string) {
  router.push({ pathname: "/hub-map", params: { hub: hubId } });
}
