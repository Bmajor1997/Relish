// Where someone is in a recipe they are cooking: the step, the ticked ingredients and the running timers. Kept while the
// app is open, so looking something up and coming back doesn't lose the place or a timer. Nothing is stored on the phone,
// but each timer's alert is set with the phone (timerAlerts.ts), so it comes even if Relish is closed.
import { useCallback, useState } from "react";
import { clear_alert, set_alert } from "./timerAlerts";
import type { Kind, Recipe } from "../recipes/types";

export type CookTimer = {
  id: number;
  minutes: number;
  /** What it is for: "Simmer", or "Step 4" when the step doesn't say. */ name: string;
  /** When it ends, as Date.now() counts. */ ends: number;
};
/** `screen` is the place in cook_screens (steps.ts): a step, or a part of a long one. Counted from 0. */
export type CookSession = { screen: number; checked: number[]; timers: CookTimer[]; touched: number };

/** A place left this long ago is a new meal, so the recipe starts from its first step, unless a timer still runs. */
export const SESSION_HOURS = 12;
const sessions = new Map<string, CookSession>();
let last_id = 0;
const empty = (now: number): CookSession => ({ screen: 0, checked: [], timers: [], touched: now });

/**
 * Whose place in which recipe. Two recipes can share a title (someone's own French Toast, a vegan version), so the steps
 * and ingredients tell them apart: a kept step or tick always belongs to the words on the screen.
 */
export function session_key_of(kind: Kind, { title, steps, ingredients }: Recipe, uid = ""): string {
  return JSON.stringify([uid, kind, title, steps, ingredients.map(({ amount, unit, item }) => [amount, unit, item])]);
}

/** What was kept for this recipe. */
export function kept_session(key: string, now = Date.now()): CookSession {
  const kept = sessions.get(key);
  const running = kept?.timers.some((timer) => timer.ends > now);
  return !kept || (!running && now - kept.touched > SESSION_HOURS * 3600000) ? empty(now) : kept;
}

const alert_of = ({ id, name, ends }: CookTimer, title: string) => ({ id, ends, title: `${name}: time’s up`, body: title });

/** `title` names the recipe in a timer's alert outside the app. */
export function useCookSession(key: string, title: string) {
  const [session, set_session] = useState(() => kept_session(key));
  const change = useCallback(
    (next: (old: CookSession) => Partial<CookSession>) =>
      set_session((old) => {
        const now_kept = { ...old, ...next(old), touched: Date.now() };
        sessions.set(key, now_kept);
        return now_kept;
      }),
    [key],
  );
  /** Starts a timer, or counts an ended one again for `minutes`. Resolves once the phone's own alert is set. */
  const start_timer = useCallback(
    (minutes: number, name: string, again?: number) => {
      // Never used twice, also after Relish was closed with an alert still to come.
      const id = again ?? (last_id = Math.max(Date.now(), last_id + 1));
      const ends = Date.now() + minutes * 60000;
      change((old) => ({
        timers: old.timers.some((timer) => timer.id === id)
          ? old.timers.map((timer) => (timer.id === id ? { ...timer, ends } : timer))
          : [...old.timers, { id, name, minutes, ends }],
      }));
      return set_alert(alert_of({ id, name, minutes, ends }, title));
    },
    [change, title],
  );
  /** Sets the running timers' alerts again, for when alerts were allowed after a timer started. Same id, same end. */
  const renew_alerts = useCallback(async () => {
    const running = (sessions.get(key)?.timers ?? []).filter((timer) => timer.ends > Date.now());
    await Promise.all(running.map((timer) => set_alert(alert_of(timer, title))));
  }, [key, title]);
  const stop_timer = useCallback(
    (id: number) => {
      change((old) => ({ timers: old.timers.filter((timer) => timer.id !== id) }));
      void clear_alert(id);
    },
    [change],
  );
  /** The meal is done: its timers stop, and the next time starts at the first step. */
  const finish = useCallback(() => {
    for (const { id } of sessions.get(key)?.timers ?? []) void clear_alert(id);
    sessions.delete(key);
  }, [key]);
  return { session, change, start_timer, renew_alerts, stop_timer, finish };
}
