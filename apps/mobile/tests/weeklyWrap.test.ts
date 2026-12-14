import { describe, expect, it } from "vitest";
import { average_line, weekly_wrap, wrap_open, wrap_week_key } from "../src/health/weeklyWrap";
import { WRAP_TONES } from "../src/home/wrap/wrapTheme";
import type { LogEntry } from "../src/log/portionLog";
import { contrast_ratio } from "../src/ui/contrast";

const manual = (at: string, name: string, calories?: number, extras?: Record<string, number | null>): LogEntry =>
  ({
    id: `${at}-${name}`,
    kind: "meal",
    at,
    manual: true,
    name,
    ...(calories !== undefined ? { calories } : {}),
    ...(extras ? { extras: { protein_g: null, fiber_g: null, fruit_veg_servings: null, ...extras } } : {}),
  }) as LogEntry;
const sunday = new Date(2026, 11, 13, 9);

describe("when the Wrap shows", () => {
  it("opens on Sunday from 6 AM local time and stays all Sunday", () => {
    expect(wrap_open(new Date(2026, 11, 13, 5, 59))).toBe(false);
    expect(wrap_open(new Date(2026, 11, 13, 6, 0))).toBe(true);
    expect(wrap_open(new Date(2026, 11, 13, 23, 59))).toBe(true);
    expect(wrap_open(new Date(2026, 11, 14, 0, 0))).toBe(false);
    expect(wrap_open(new Date(2026, 11, 12, 9, 0))).toBe(false);
  });
  it("is about last Sunday to Saturday, keyed by that Sunday", () => {
    expect(wrap_week_key(sunday)).toBe("2026-12-06");
  });
});

describe("weekly_wrap", () => {
  const entries = [
    manual("2026-12-06T08:00", "Eggs", 144, { protein_g: 12.6, carbs_g: 0.8, fat_g: 9.6, fruit_veg_servings: 0 }),
    manual("2026-12-06T19:00", "Salmon", 472, { protein_g: 37, carbs_g: 6, fat_g: 33, fruit_veg_servings: 1.5 }),
    manual("2026-12-08T08:00", "Eggs", 144, { protein_g: 12.6, carbs_g: 0.8, fat_g: 9.6, fruit_veg_servings: 0 }),
    manual("2026-12-08T13:00", "Mystery"), // no calories: Tuesday is a minimum
    manual("2026-12-12T23:59", "Toast", 150), // late Saturday stays Saturday; calories with no macros
    manual("2026-12-13T00:01", "Today's", 999), // this week, not last week
  ];
  const wrap = weekly_wrap(entries, { "2026-12-09": { glasses: 3, fl_oz: 24 } }, sunday, 2000);
  it("tells each day, counts water-only days as logged, and keeps partial days qualified", () => {
    expect(wrap.range.label).toBe("Dec 6 – 12");
    expect(wrap.days.map((d) => d.spoken)).toEqual([
      "Sunday: 616 calories",
      "Monday: nothing logged",
      "Tuesday: at least 144 calories, some entries have none",
      "Wednesday: nothing logged",
      "Thursday: nothing logged",
      "Friday: nothing logged",
      "Saturday: 150 calories",
    ]);
    expect(wrap.logged_days).toBe(4);
    expect(wrap.empty).toBe(false);
  });
  it("averages only days whose calories are fully known, against the goal, without grading", () => {
    expect(wrap.average).toEqual({ calories: 383, days: 2, goal: 2000 });
    expect(average_line(wrap.average!)).toBe("1,617 under your 2,000 goal, over the 2 days with complete calories.");
    expect(average_line({ calories: 1950, days: 5, goal: 2000 })).toBe(
      "Right around your 2,000 goal, over the 5 days with complete calories.",
    );
    expect(average_line({ calories: 1950, days: 1, goal: null })).toBe("A day, on average, over the 1 day with complete calories.");
  });
  it("splits the plate in whole percents adding to 100, and says when some calories had no macros", () => {
    const shares = Object.values(wrap.plate!.shares);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(100);
    expect(wrap.plate!.shares.other).toBeGreaterThan(0);
    expect(wrap.plate!.partial).toBe(true);
    expect(wrap.plate!.grams.protein_g).toBe(62);
  });
  it("finds the go-to, and plain highlights", () => {
    expect(wrap.favorite).toMatchObject({ label: "Eggs", count: 2 });
    expect(wrap.highlights.map((h) => `${h.value} ${h.label}`)).toEqual([
      "50 g protein on Sunday, your highest day",
      "3 glasses of water",
      "≥1.5 servings of fruit and veg",
    ]);
  });
  it("is empty, with no numbers, when nothing was logged", () => {
    const empty = weekly_wrap([], {}, sunday, 2000);
    expect(empty).toMatchObject({ empty: true, average: null, plate: null, favorite: null, highlights: [] });
    expect(empty.days.every((d) => d.spoken.endsWith("nothing logged"))).toBe(true);
  });
});

describe("the Wrap's colors", () => {
  it("keeps every slide's words readable (4.5:1 or more)", () => {
    for (const [name, tone] of Object.entries(WRAP_TONES)) {
      expect(contrast_ratio(tone.text, tone.background), `${name} text`).toBeGreaterThanOrEqual(4.5);
      expect(contrast_ratio(tone.soft, tone.background), `${name} soft`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
