// One-time introductions to the healthier features: a short card on Explore, the recipe page, the Log, the Pantry and
// the Plan, each in its own screen's words (copy.ts WHATS_NEW, the same lines as Help's "What's new"). One screen shows
// only its own card, so there is never more than one per visit; none shows while the first-launch tour is running; and
// a dismissed card is gone for good, remembered per account on this device.
import type { KeyValueStorage } from "../saved/savedRecipes";
import { WHATS_NEW } from "./copy";

export type IntroScreen = keyof typeof WHATS_NEW;
export const INTRO_SCREENS = Object.keys(WHATS_NEW) as IntroScreen[];
const is_intro_screen = (v: unknown): v is IntroScreen => typeof v === "string" && Object.hasOwn(WHATS_NEW, v);

export const intro_storage_name = (uid: string) => `relish.introductions.v1.${encodeURIComponent(uid)}`;

/** The screens whose introduction this account has dismissed. Damaged data reads as none dismissed. */
export function parse_dismissed(raw: string | null): Set<IntroScreen> {
  if (!raw) return new Set();
  try {
    const data: unknown = JSON.parse(raw);
    return new Set(Array.isArray(data) ? data.filter(is_intro_screen) : []);
  } catch {
    return new Set();
  }
}

export function create_intro_store(storage: KeyValueStorage, uid: string) {
  const key = intro_storage_name(uid);
  return {
    load: async () => parse_dismissed(await storage.getItem(key)),
    async dismiss(screen: IntroScreen) {
      const seen = parse_dismissed(await storage.getItem(key));
      seen.add(screen);
      await storage.setItem(key, JSON.stringify([...seen]));
      return seen;
    },
  };
}

/** Whether a screen shows its introduction now: signed in, the tour finished, the saved list read and not dismissed. */
export function intro_due(
  screen: IntroScreen,
  { signed_in, tour_done, dismissed }: { signed_in: boolean; tour_done: boolean; dismissed: ReadonlySet<IntroScreen> | null },
): boolean {
  return signed_in && tour_done && dismissed !== null && !dismissed.has(screen);
}
