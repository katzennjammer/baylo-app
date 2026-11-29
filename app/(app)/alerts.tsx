import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

import NotificationsScreen from "../notifications";

/**
 * The bell tab: notifications right under the tab row, like Facebook, instead
 * of a separate page. Remounted on every visit so the "New" section and the
 * mark-as-read pass run fresh each time, as they did on the pushed page.
 */
export default function AlertsTab() {
  const [visit, setVisit] = useState(0);
  useFocusEffect(useCallback(() => setVisit((v) => v + 1), []));
  return <NotificationsScreen key={visit} embedded />;
}
