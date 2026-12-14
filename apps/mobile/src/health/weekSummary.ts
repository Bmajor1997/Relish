// Last week on the phone's own calendar, Sunday to Saturday, and its date range: what the Weekly Wrap is about
// (health/weeklyWrap.ts). Pure functions, so the days and the wording are tested on their own.

const p = (n: number) => String(n).padStart(2, "0");
const key_of = (d: Date) => `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
/** "2026-12-06" → that day at local noon (noon, so a daylight-saving change never moves it to another day). */
const date_of = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
};

/** True on Sunday, by the phone's local calendar. */
export const is_sunday = (now: Date) => now.getDay() === 0;

/**
 * The last whole week, Sunday to Saturday, before the week that holds `now` (local calendar). On Sunday 2026-12-13
 * that is 2026-12-06 to 2026-12-12.
 */
export function previous_week(now: Date): string[] {
  const this_sunday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay(), 12);
  return Array.from({ length: 7 }, (_, i) =>
    key_of(new Date(this_sunday.getFullYear(), this_sunday.getMonth(), this_sunday.getDate() - 7 + i, 12)),
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_SPOKEN = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "Dec 6 – 12", "Nov 29 – Dec 5", "Dec 28, 2025 – Jan 3, 2026", and how a screen reader says it. */
export function week_range(days: readonly string[]): { label: string; spoken: string } {
  const first = date_of(days[0]);
  const last = date_of(days[days.length - 1]);
  const same_year = first.getFullYear() === last.getFullYear();
  const same_month = same_year && first.getMonth() === last.getMonth();
  const start = `${MONTHS[first.getMonth()]} ${first.getDate()}${same_year ? "" : `, ${first.getFullYear()}`}`;
  const end = `${same_month ? "" : `${MONTHS[last.getMonth()]} `}${last.getDate()}${same_year ? "" : `, ${last.getFullYear()}`}`;
  const spoken = `${WEEKDAYS[first.getDay()]}, ${MONTHS_SPOKEN[first.getMonth()]} ${first.getDate()}, to ${WEEKDAYS[last.getDay()]}, ${MONTHS_SPOKEN[last.getMonth()]} ${last.getDate()}`;
  return { label: `${start} – ${end}`, spoken };
}
