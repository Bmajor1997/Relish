import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import { ms_until_next_hour } from "./greeting";

/**
 * The phone's current time for Home's greeting and daily picks. Home can stay open for hours (or overnight), so it
 * updates on the hour, whenever the app comes back to the front, and when `refresh` is called (on screen focus).
 */
export function useLocalClock(): { now: Date; refresh: () => void } {
  const [now, set_now] = useState(() => new Date());
  const refresh = useCallback(() => set_now(new Date()), []);

  useEffect(() => {
    const timer = setTimeout(refresh, ms_until_next_hour(now));
    return () => clearTimeout(timer);
  }, [now, refresh]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  return { now, refresh };
}
