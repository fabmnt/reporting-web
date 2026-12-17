import { useEffect, useState } from "react";

import {
  applySeasonalTheme,
  CHRISTMAS_SEASON,
  msUntilNextLocalMidnight,
} from "@/lib/seasonalTheme";

/**
 * Tracks whether the temporary Christmas theme is active on the visitor's
 * clock. Re-checks at local midnight and when returning to a backgrounded tab,
 * so the theme turns off automatically on January 5 without a manual reload.
 */
export function useChristmasSeason(): boolean {
  const [isChristmas, setIsChristmas] = useState(false);

  useEffect(() => {
    let timeoutId: number | undefined;

    const sync = () => {
      const active = applySeasonalTheme() === CHRISTMAS_SEASON;
      setIsChristmas(active);
      window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(sync, msUntilNextLocalMidnight());
    };

    const onVisibilityChange = () => {
      if (!document.hidden) sync();
    };

    sync();
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.clearTimeout(timeoutId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return isChristmas;
}
