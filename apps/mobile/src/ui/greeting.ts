export function greeting(hour: number): string {
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  return "Good evening";
}

/** Milliseconds from `now` until the next whole hour, when the greeting or the day's picks can change. */
export function ms_until_next_hour(now: Date): number {
  const next = new Date(now);
  next.setHours(now.getHours() + 1, 0, 0, 0);
  return Math.max(1000, next.getTime() - now.getTime());
}
