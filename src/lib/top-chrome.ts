import { createContext, useContext } from "react";

/**
 * True for screens drawn UNDER the top chrome (header + tab row, redesign
 * phase 1). Those screens must not pad for the status bar again: the chrome
 * above them already does. Provided around the tab navigator in
 * app/(app)/_layout; routes pushed over it never see it.
 */
export const TopChromeContext = createContext(false);

export function useUnderTopChrome(): boolean {
  return useContext(TopChromeContext);
}
