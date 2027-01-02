// Where someone is in a recipe they are cooking: the step, the ticked ingredients and the running timers. Kept while the
// app is open, so looking something up and coming back doesn't lose the place or a timer. A recipe with a timer is also
// kept on the phone (keptPlaces.ts), because its alert (timerAlerts.ts) comes even if Relish is closed, and a tap on the
// alert has to find its way back here.
import { useCallback, useEffect, useState } from "react";
import { place_id, type CookPlace, type KeptPlace, type PlaceStorage, read_places, write_places } from "./keptPlaces";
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
/** Whose recipe each session is, to open it again from a timer's alert. */
const places = new Map<string, CookPlace>();
let last_id = 0;
const empty = (now: number): CookSession => ({ screen: 0, checked: [], timers: [], touched: now });

/**
 * Whose place in which recipe. Two recipes can share a title (someone's own French Toast, a vegan version), so the steps
 * and ingredients tell them apart: a kept step or tick always belongs to the words on the screen.
 */
export function session_key_of(kind: Kind, { title, steps, ingredients }: Recipe, uid = ""): string {
  return JSON.stringify([uid, kind, title, steps, ingredients.map(({ amount, unit, item }) => [amount, unit, item])]);
}

/** Whether a place was left so long ago that it is a new meal. A timer's end counts too: its alert leads back here. */
const is_old = ({ touched, timers }: CookSession, now: number) =>
  now - Math.max(touched, ...timers.map(({ ends }) => ends)) > SESSION_HOURS * 3600000;

/** What was kept for this recipe. */
export function kept_session(key: string, now = Date.now()): CookSession {
  const kept = sessions.get(key);
  return !kept || is_old(kept, now) ? empty(now) : kept;
}

// One read for each account, and one write after another, so a slow one never brings an old list back.
const reads = new Map<string, Promise<void>>();
const loaded = new Set<string>();
let writes: Promise<void> = Promise.resolve();

/** Brings back the recipes with a timer that this account was cooking when Relish was closed. Fails if they can't be read. */
export function load_places(storage: PlaceStorage, uid: string): Promise<void> {
  let read = reads.get(uid);
  if (!read) {
    read = read_places(storage, uid).then((kept) => {
      for (const { place, session } of kept) {
        if (is_old(session, Date.now())) continue;
        const key = session_key_of(place.current.kind, place.current.recipe, uid);
        if (sessions.has(key)) continue;
        sessions.set(key, session);
        places.set(key, place);
      }
      loaded.add(uid);
    });
    reads.set(uid, read);
    // The next one tries again.
    read.catch(() => reads.delete(uid));
  }
  return read;
}

/**
 * Whether what this account was cooking is back, so Cooking Mode never starts a recipe over that is still on its way from
 * the phone. True as well when the phone can't read it, after a second try: cooking has to go on.
 */
export function useKeptPlaces(storage: PlaceStorage, uid: string): boolean {
  const [settled, set_settled] = useState<string | null>(null);
  useEffect(() => {
    if (loaded.has(uid)) return;
    let here = true;
    const load = () => load_places(storage, uid);
    void load()
      .catch(load)
      .catch(() => undefined)
      .then(() => here && set_settled(uid));
    return () => {
      here = false;
    };
  }, [storage, uid]);
  return loaded.has(uid) || settled === uid;
}

/** Writes this account's recipes that have a timer, and only those. Never before the kept ones were read, or they'd be lost. */
function save_places(storage: PlaceStorage, uid: string): void {
  writes = writes
    .then(() => load_places(storage, uid))
    .then(() => {
      const kept: KeptPlace[] = [];
      for (const [key, place] of places) {
        const session = sessions.get(key);
        if (place.uid === uid && session?.timers.length) kept.push({ place, session });
      }
      return write_places(storage, uid, kept);
    })
    // The timers on the screen and their alerts don't depend on it.
    .catch(() => undefined);
}

/** The recipe a tapped alert belongs to, for this account only, and whether its timer is still there. */
export function place_of_tap(uid: string, recipe: string | null, timer: number): { place: CookPlace; running: boolean } | null {
  for (const [key, place] of places)
    if (place.uid === uid && recipe !== null && place_id(key) === recipe)
      return { place, running: !!sessions.get(key)?.timers.some(({ id }) => id === timer) };
  return null;
}

/** Forgets what this account was cooking, when it is deleted. */
export function forget_places(uid: string): void {
  for (const [key, place] of places)
    if (place.uid === uid) {
      for (const { id } of sessions.get(key)?.timers ?? []) void clear_alert(id);
      sessions.delete(key);
      places.delete(key);
    }
}

/** `place` says whose recipe it is and how to open it again. Its title names it in a timer's alert outside the app. */
export function useCookSession(key: string, place: CookPlace, storage: PlaceStorage) {
  const { uid, current, servings } = place;
  const { title } = current.recipe;
  const [session, set_session] = useState(() => kept_session(key));
  useEffect(() => {
    places.set(key, { uid, current, servings });
  }, [key, uid, current, servings]);
  const change = useCallback(
    (next: (old: CookSession) => Partial<CookSession>) =>
      set_session((old) => {
        const now_kept = { ...old, ...next(old), touched: Date.now() };
        sessions.set(key, now_kept);
        return now_kept;
      }),
    [key],
  );
  // After every change while a timer is there, and once more when the last one goes.
  const [had_timers, set_had_timers] = useState(false);
  const has_timers = session.timers.length > 0;
  if (has_timers && !had_timers) set_had_timers(true);
  useEffect(() => {
    if (has_timers || had_timers) save_places(storage, uid);
  }, [session, servings, has_timers, had_timers, storage, uid]);
  const alert_of = useCallback(
    ({ id, name, ends }: CookTimer) => ({ id, ends, title: `${name}: time’s up`, body: title, recipe: place_id(key) }),
    [key, title],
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
      return set_alert(alert_of({ id, name, minutes, ends }));
    },
    [change, alert_of],
  );
  /** Sets the running timers' alerts again, for when alerts were allowed after a timer started. Same id, same end. */
  const renew_alerts = useCallback(async () => {
    const running = (sessions.get(key)?.timers ?? []).filter((timer) => timer.ends > Date.now());
    await Promise.all(running.map((timer) => set_alert(alert_of(timer))));
  }, [key, alert_of]);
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
    places.delete(key);
    save_places(storage, uid);
  }, [key, storage, uid]);
  return { session, change, start_timer, renew_alerts, stop_timer, finish };
}
