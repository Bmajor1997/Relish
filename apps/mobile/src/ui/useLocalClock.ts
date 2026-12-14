import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { ms_until_next_hour } from "./greeting";

/** How often the clock checks whether the local day or hour has changed under it. */
export const CLOCK_CHECK_MS = 30_000;

/** True when `later` is in a different local hour (or day) than `earlier`, or the clock went backwards. */
export function clock_moved(earlier: Date, later: Date): boolean {
  return (
    later.getTime() < earlier.getTime() ||
    later.getFullYear() !== earlier.getFullYear() ||
    later.getMonth() !== earlier.getMonth() ||
    later.getDate() !== earlier.getDate() ||
    later.getHours() !== earlier.getHours()
  );
}

/**
 * The phone's current time for Home's greeting and daily picks, and the Log's and Pantry's "today". These screens can
 * stay open for hours (or overnight), so the time updates on the hour, whenever the app comes back to the front, when
 * `refresh` is called (on screen focus), and on a short check that notices the local hour or day changed underneath.
 *
 * The short check matters: found on the emulator on 2026-12-14, a Log left open on the Log tab yesterday showed
 * yesterday's eggs in "Today" the next morning. A phone that sleeps (or an emulator restored from a snapshot) can come
 * back without an AppState change, and the hourly timer may not have fired yet, so nothing moved "today" on.
 */
export function useLocalClock(): { now: Date; refresh: () => void } {
  const [now, set_now] = useState(() => new Date());
  const latest = useRef(now);
  latest.current = now;
  const refresh = useCallback(() => set_now(new Date()), []);

  useEffect(() => {
    const timer = setTimeout(refresh, ms_until_next_hour(now));
    return () => clearTimeout(timer);
  }, [now, refresh]);

  useEffect(() => {
    const check = setInterval(() => {
      if (clock_moved(latest.current, new Date())) refresh();
    }, CLOCK_CHECK_MS);
    return () => clearInterval(check);
  }, [refresh]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  return { now, refresh };
}
