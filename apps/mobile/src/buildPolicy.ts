type Offer = { required: boolean; store: string; version: number };
export function update_offer(raw: unknown, platform: string, installed: string | null): Offer | null {
  if (!installed || !/^\d+$/.test(installed) || !Number.isSafeInteger(Number(installed)) || Number(installed) < 1) return null;
  const row = (raw as Record<string, { minimum: number; recommended: number; confirmed_public: number; store: string }> | null)?.[platform];
  if (!row) return null;
  const { minimum, recommended, confirmed_public, store } = row;
  if (
    ![minimum, recommended, confirmed_public].every((n) => Number.isSafeInteger(n) && n >= 0) ||
    minimum > recommended ||
    recommended > confirmed_public ||
    Number(installed) >= recommended
  )
    return null;
  if (
    typeof store !== "string" ||
    !(platform === "android"
      ? store === "https://play.google.com/store/apps/details?id=com.mealsandmixers.app"
      : platform === "ios" && /^https:\/\/apps\.apple\.com\/app\/id[1-9][0-9]{5,11}$/.test(store))
  )
    return null;
  return { required: Number(installed) < minimum, store, version: recommended };
}
/**
 * What to show after a check. The same offer keeps its place, and a failed check keeps an optional reminder already on
 * screen, so returning to the app never hides it. A failed check never keeps a required update: nobody is locked out.
 */
export function next_offer(shown: Offer | null, checked: Offer | null | undefined): Offer | null {
  if (checked === undefined) return shown?.required ? null : shown;
  if (shown && checked && shown.required === checked.required && shown.version === checked.version) return shown;
  return checked;
}
export function reminder_due(last: string | null, now: number) {
  return !last || now - Number(last) >= 7 * 86400000;
}

/** The offer for this build, null when there is none, or undefined when it could not be checked. */
export async function fetch_offer(base: string, platform: string, build: string | null, signal: AbortSignal, request = fetch) {
  try {
    const response = await request(base.replace(/\/$/, "") + "/mobile-builds", {
      signal,
      redirect: "error",
      cache: "no-store",
      credentials: "omit",
    });
    return response.ok ? update_offer(await response.json(), platform, build) : undefined;
  } catch {
    // Network and parse failures must never lock a person out.
    return undefined;
  }
}
