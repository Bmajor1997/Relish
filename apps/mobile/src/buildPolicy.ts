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
export function reminder_due(last: string | null, now: number) {
  return !last || now - Number(last) >= 7 * 86400000;
}

export async function fetch_offer(base: string, platform: string, build: string | null, signal: AbortSignal, request = fetch) {
  try {
    const response = await request(base.replace(/\/$/, "") + "/mobile-builds", {
      signal,
      redirect: "error",
      cache: "no-store",
      credentials: "omit",
    });
    return response.ok ? update_offer(await response.json(), platform, build) : null;
  } catch {
    // Network and parse failures must never lock a person out.
    return null;
  }
}
