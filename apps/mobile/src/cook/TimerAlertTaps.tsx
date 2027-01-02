import AsyncStorage from "@react-native-async-storage/async-storage";
import { router, usePathname, useRootNavigationState } from "expo-router";
import { useEffect, useLayoutEffect, useRef } from "react";
import { useApp } from "../AppContext";
import { close_all_sheets } from "../ui/sheetStack";
import { load_places, place_of_tap } from "./cookSession";
import { forget_tap, on_timer_tap, type TimerTap } from "./timerAlerts";

/**
 * Opens the recipe a tapped timer alert belongs to, in Cooking Mode with that timer marked, whatever was on screen and
 * also when the tap started Relish. A recipe that is no longer there gets a page that says so, never another recipe.
 * Draws nothing; the root layout renders it beside the screens.
 */
export function TimerAlertTaps() {
  const { user, saved, set_current } = useApp();
  const uid = user?.uid ?? null;
  // Nothing can be opened before the first screen is there.
  const ready = !!useRootNavigationState()?.key;
  const path = usePathname();
  const latest = useRef({ uid, path, saved });
  useLayoutEffect(() => {
    latest.current = { uid, path, saved };
  });
  useEffect(() => {
    // A tap while signed out isn't kept for whoever signs in next.
    if (!uid) return forget_tap();
    const load = () => load_places(AsyncStorage, uid);
    // Tried again at the first timer, or at a tap.
    load().catch(() => undefined);
    if (!ready) return;
    const open = async ({ recipe, timer }: TimerTap) => {
      await load()
        .catch(load)
        .catch(() => undefined);
      const found = place_of_tap(uid, recipe, timer);
      const list = found?.place.current.savedId ? await latest.current.saved.list().catch(() => null) : null;
      if (latest.current.uid !== uid) return;
      // A sheet left open over the same screen would cover it.
      close_all_sheets();
      if (!found) return router.push({ pathname: "/cook", params: { missing: "1" } });
      const { current, servings } = found.place;
      // It may have left Saved since the timer started.
      const gone = !!list && !list.some(({ id }) => id === current.savedId);
      set_current({ ...current, servings, savedId: gone ? null : current.savedId, alert_at: Date.now() });
      const to = { pathname: "/cook" as const, params: { servings: String(servings), timer: String(timer) } };
      // Cooking Mode shows the one open recipe, so another recipe's page there is replaced, not covered.
      if (latest.current.path === "/cook") router.replace(to);
      else router.push(to);
    };
    return on_timer_tap((tap) => void open(tap));
  }, [uid, ready, set_current]);
  return null;
}
