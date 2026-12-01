// How many recipes the app says it has: rounded down to the hundred with a plus ("700+", "800+", "1,000+"), so the
// wording stays true as recipes are added and doesn't change with every new one. Used by Home's search bar, Explore's
// search box and the photo wall's caption.

/** 702 → "700+", 850 → "800+", 1,034 → "1,000+". Fewer than 100 shows the exact number. */
export function rounded_count(count: number): string {
  if (!Number.isFinite(count) || count < 100) return String(Math.max(0, Math.floor(count || 0)));
  return `${(Math.floor(count / 100) * 100).toLocaleString("en-US")}+`;
}
