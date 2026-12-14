import { describe, expect, it } from "vitest";
import { is_sunday, previous_week, week_range } from "../src/health/weekSummary";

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
