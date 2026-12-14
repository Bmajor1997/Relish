import { describe, expect, it } from "vitest";
import { is_sunday, previous_week, week_range, week_summary } from "../src/health/weekSummary";
import type { LogEntry } from "../src/log/portionLog";

const manual = (at: string, calories?: number, extras?: Partial<Record<string, number | null>>): LogEntry =>
  ({
    id: at,
    kind: "meal",
    at,
    manual: true,
    name: "Food",
    ...(calories !== undefined ? { calories } : {}),
    ...(extras ? { extras: { protein_g: null, fiber_g: null, fruit_veg_servings: null, ...extras } } : {}),
  }) as LogEntry;

describe("the Sunday weekly summary's days", () => {
  it("shows only on Sunday, by the phone's local calendar, and moves on at local midnight", () => {
    expect(is_sunday(new Date(2026, 11, 13, 0, 0))).toBe(true);
    expect(is_sunday(new Date(2026, 11, 13, 23, 59))).toBe(true);
    for (let d = 14; d <= 19; d += 1) expect(is_sunday(new Date(2026, 11, d, 9))).toBe(false);
    expect(is_sunday(new Date(2026, 11, 12, 23, 59))).toBe(false);
  });
  it("is the previous Sunday through Saturday", () => {
    expect(previous_week(new Date(2026, 11, 13, 8))).toEqual([
      "2026-12-06",
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
    ]);
    // Across a month and a year.
    expect(previous_week(new Date(2027, 0, 3, 0, 1))[0]).toBe("2026-12-27");
    expect(previous_week(new Date(2027, 0, 3, 0, 1))[6]).toBe("2027-01-02");
    // Late Saturday is still the week before.
    expect(previous_week(new Date(2026, 11, 12, 23, 59))[0]).toBe("2026-11-29");
  });
  it("labels the range for eyes and ears", () => {
    expect(week_range(previous_week(new Date(2026, 11, 13))).label).toBe("Dec 6 – 12");
    expect(week_range(previous_week(new Date(2026, 11, 6))).label).toBe("Nov 29 – Dec 5");
    expect(week_range(previous_week(new Date(2027, 0, 3))).label).toBe("Dec 27, 2026 – Jan 2, 2027");
    expect(week_range(previous_week(new Date(2026, 11, 13))).spoken).toBe("Sunday, December 6, to Saturday, December 12");
  });
});

describe("week_summary", () => {
  const days = previous_week(new Date(2026, 11, 13, 9));
  it("lists all seven days, says unlogged days, and keeps partial and unknown calories qualified", () => {
    const entries = [
      manual("2026-12-06T08:00", 300, { protein_g: 20 }),
      manual("2026-12-06T19:00", 700, { protein_g: 30 }),
      manual("2026-12-08T12:00", 500),
      manual("2026-12-08T13:00"), // no calories: Tuesday is a minimum
      manual("2026-12-10T09:00"), // nothing known on Thursday
      manual("2026-12-12T23:59", 400), // late Saturday stays Saturday
      manual("2026-12-13T00:01", 999), // Sunday (today) isn't last week
      manual("2026-12-05T23:59", 999), // nor the Saturday before
    ];
    const s = week_summary(entries, { "2026-12-07": { glasses: 2, fl_oz: 16 } }, days, { goal: 2000, show_calories: true });
    expect(s.rows.map((r) => r.name)).toEqual(["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]);
    expect(s.rows[0].text).toBe("2 entries · 1,000 calories");
    expect(s.rows[1].text).toBe("No food or drink logged · 2 glasses of water");
    expect(s.rows[2].text).toBe("2 entries · at least 500 calories (some entries have no calories)");
    expect(s.rows[3].text).toBe("Nothing logged");
    expect(s.rows[4].text).toBe("1 entry · calories not known");
    expect(s.rows[6].text).toBe("1 entry · 400 calories");
    expect(s.rows[6].spoken).toBe("Saturday, December 12: 1 entry · 400 calories");
    // The chart is named by date, Sunday first, and no day is "today" or "not yet".
    expect(s.chart.days.map((d) => d.name)).toEqual(s.rows.map((r) => r.name));
    expect(s.chart.days.some((d) => d.today || d.spoken.includes("not yet"))).toBe(false);
    expect(s.week.headline).toBe("You logged something on 5 of 7 days.");
    // Only Sunday and Saturday know their whole calories, so the average is over those two.
    const calories = s.week.stats.find((stat) => stat.key === "calories")!;
    expect(calories.value).toBe("700");
    expect(calories.note).toBe("2 of 4 logged days with complete details");
    expect(s.range.label).toBe("Dec 6 – 12");
  });
  it("says nothing was logged rather than zeros", () => {
    const s = week_summary([], {}, days, { goal: null, show_calories: true });
    expect(s.week.headline).toBeNull();
    expect(s.rows.every((r) => r.text === "Nothing logged")).toBe(true);
  });
  it("uses protein when calories are hidden", () => {
    const s = week_summary([manual("2026-12-09T12:00", 500, { protein_g: 25 })], {}, days, { goal: 2000, show_calories: false });
    expect(s.rows[3].text).toBe("1 entry · 25 g protein");
    expect(s.chart.goal).toBeNull();
  });
});
