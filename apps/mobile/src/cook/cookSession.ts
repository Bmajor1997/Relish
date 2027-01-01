// Where someone is in a recipe they are cooking: the step, the ticked ingredients and the running timers. Kept while the
// app is open, so looking something up and coming back doesn't lose the place or a timer. Nothing is stored on the phone.
import { useCallback, useState } from "react";
import type { Kind, Recipe } from "../recipes/types";

export type CookTimer = {
  id: number;
  /** From 0. */ step: number;
  minutes: number;
  /** When it ends, as Date.now() counts. */ ends: number;
};
export type CookSession = { step: number; checked: number[]; timers: CookTimer[]; touched: number };

/** A place left this long ago is a new meal, so the recipe starts from its first step, unless a timer still runs. */
export const SESSION_HOURS = 12;
const sessions = new Map<string, CookSession>();
const empty = (now: number): CookSession => ({ step: 0, checked: [], timers: [], touched: now });

/**
 * Whose place in which recipe. Two recipes can share a title (someone's own French Toast, a vegan version), so the steps
 * and ingredients tell them apart: a kept step or tick always belongs to the words on the screen.
 */
export function session_key_of(kind: Kind, { title, steps, ingredients }: Recipe, uid = ""): string {
  return JSON.stringify([uid, kind, title, steps, ingredients.map(({ amount, unit, item }) => [amount, unit, item])]);
}

/** What was kept for this recipe, when it still fits it. */
export function kept_session(key: string, steps: number, ingredients: number, now = Date.now()): CookSession {
  const kept = sessions.get(key);
  const running = kept?.timers.some((timer) => timer.ends > now);
  if (!kept || (!running && now - kept.touched > SESSION_HOURS * 3600000)) return empty(now);
  return {
    ...kept,
    step: Math.min(kept.step, Math.max(0, steps - 1)),
    checked: kept.checked.filter((i) => i < ingredients),
    timers: kept.timers.filter((timer) => timer.step < Math.max(1, steps)),
  };
}

export function useCookSession(key: string, steps: number, ingredients: number) {
  const [session, set_session] = useState(() => kept_session(key, steps, ingredients));
  const change = useCallback(
    (next: (old: CookSession) => Partial<CookSession>) =>
      set_session((old) => {
        const now_kept = { ...old, ...next(old), touched: Date.now() };
        sessions.set(key, now_kept);
        return now_kept;
      }),
    [key],
  );
  const add_timer = useCallback(
    (minutes: number) => {
      const id = Date.now();
      change((old) => ({ timers: [...old.timers, { id, step: old.step, minutes, ends: id + minutes * 60000 }] }));
    },
    [change],
  );
  /** The meal is done: the next time starts at the first step. */
  const finish = useCallback(() => void sessions.delete(key), [key]);
  return { session, change, add_timer, finish };
}
