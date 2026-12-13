// One daily calorie goal (D1): the weekly goal is gone, and anyone who only had a weekly goal moves onto a daily one
// (weekly ÷ 7, to the nearest 10, within 1,200 to 6,000). Also the ring's wording (D3) and the week's chart (D2).
import { describe, expect, it } from "vitest";
import * as facts from "../src/health/logFacts";
import { daily_from_weekly, goal_remainder_text, on_target, tracked_goal, week_chart } from "../src/health/logFacts";
import * as rules from "../src/health/rules";
import { create_portion_log, weekly_goal_storage_name } from "../src/log/portionLog";

function memory_storage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => void data.set(k, v),
    removeItem: async (k: string) => void data.delete(k),
  };
}

describe("one daily goal", () => {
  it("has no weekly goal, bounds, suggestions or progress text left", () => {
    for (const name of [
      "check_weekly_goal",
      "suggest_weekly",
      "suggest_daily",
      "weekly_progress_text",
      "weekly_progress_summary",
      "LOW_WEEKLY_GOAL_MESSAGE",
    ])
      expect(facts).not.toHaveProperty(name);
    expect(rules).not.toHaveProperty("WEEKLY_CALORIE_GOAL_MIN");
    expect(rules).not.toHaveProperty("WEEKLY_CALORIE_GOAL_MAX");
    expect(facts.NO_GOALS).toEqual({ daily: null });
    expect(tracked_goal({ daily: 2000 })).toBe(2000);
    expect(tracked_goal({ daily: null })).toBeNull();
    expect(tracked_goal(undefined)).toBeNull();
  });
  it("turns a weekly goal into a daily one: ÷ 7, to the nearest 10, within 1,200 to 6,000", () => {
    expect(daily_from_weekly(14000)).toBe(2000);
    expect(daily_from_weekly(15000)).toBe(2140);
    expect(daily_from_weekly(12345)).toBe(1760);
    expect(daily_from_weekly(5000)).toBe(1200);
    expect(daily_from_weekly(99999)).toBe(6000);
    expect(daily_from_weekly(0)).toBeNull();
    expect(daily_from_weekly(null)).toBeNull();
    expect(daily_from_weekly("14000")).toBeNull();
  });
});

describe("storage", () => {
  it("keeps the daily goal with the log and refuses one out of range", async () => {
    const storage = memory_storage();
    const log = create_portion_log(storage, "u1");
    expect(await log.get_goals()).toEqual({ daily: null });
    await log.set_goal(2000);
    expect(await log.get_goals()).toEqual({ daily: 2000 });
    expect(() => log.set_goals({ daily: 900 })).toThrow(/1,200 to 6,000/);
    await log.set_goals({ daily: 1800 });
    expect(await log.get_goal()).toBe(1800);
    await log.set_goals({ daily: null });
    expect(await log.get_goals()).toEqual({ daily: null });
  });
  it("moves someone who only had a weekly goal onto a daily one, once, and drops the old setting", async () => {
    const storage = memory_storage();
    storage.data.set(weekly_goal_storage_name("u2"), JSON.stringify({ weekly: 15000, track: "weekly" }));
    const log = create_portion_log(storage, "u2");
    expect(await log.get_goals()).toEqual({ daily: 2140 });
    expect(storage.data.has(weekly_goal_storage_name("u2"))).toBe(false);
    expect(await log.get_goal()).toBe(2140);
    // A weekly goal stored next to a daily one: the daily one stays, the weekly one goes.
    const both = memory_storage();
    const log2 = create_portion_log(both, "u3");
    await log2.set_goal(1800);
    both.data.set(weekly_goal_storage_name("u3"), JSON.stringify({ weekly: 14000, track: "weekly" }));
    expect(await log2.get_goals()).toEqual({ daily: 1800 });
    expect(both.data.has(weekly_goal_storage_name("u3"))).toBe(false);
    // Unreadable reads as none.
    const broken = memory_storage();
    broken.data.set(weekly_goal_storage_name("u4"), "not json");
    expect(await create_portion_log(broken, "u4").get_goals()).toEqual({ daily: null });
  });
});

describe("ring wording (D3)", () => {
  it("says what's to go, or how far over", () => {
    expect(goal_remainder_text(0, 2000)).toBe("2,000 to go");
    expect(goal_remainder_text(2150, 2000)).toBe("150 over");
    expect(goal_remainder_text(2000, 2000)).toBe("0 to go");
  });
});

describe("the week's chart (D2)", () => {
  const week = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"];
  const values = [1850, null, 2150, 2300, 1500, 1990, null];
  const days = week.map((day, i) => ({ day, value: values[i] }));
  it("is on target at or under the goal, or within 10% over it", () => {
    expect(on_target(2200, 2000)).toBe(true);
    expect(on_target(2201, 2000)).toBe(false);
    expect(on_target(500, 2000)).toBe(true);
  });
  it("reads each day as a line of a table, counts only days with entries and says how many were on target", () => {
    const chart = week_chart(days, { today: "2026-12-12", goal: 2000, show_calories: true });
    expect(chart.metric).toBe("calories");
    expect(chart.days.map((d) => d.spoken)).toEqual([
      "Monday, 1,850 calories, under goal",
      "Tuesday, nothing logged",
      "Wednesday, 2,150 calories, near goal",
      "Thursday, 2,300 calories, over goal",
      "Friday, 1,500 calories, under goal",
      "Saturday, today, 1,990 calories, under goal",
      "Sunday, not yet",
    ]);
    expect(chart.days.map((d) => d.value)).toEqual(values);
    expect(chart.days.filter((d) => d.today).map((d) => d.name)).toEqual(["Saturday"]);
    expect(chart.on_target).toBe("On target 4 of 5 days");
  });
  it("keeps unknown amounts unknown: a minimum is said as one and never counts toward the goal (Codex review)", () => {
    const chart = week_chart(
      [
        { day: week[0], value: 1500, logged: true, partial: true },
        { day: week[1], value: null, logged: true },
        { day: week[2], value: 1900, logged: true },
        ...week.slice(3).map((day) => ({ day, value: null })),
      ],
      { today: "2026-12-12", goal: 2000, show_calories: true },
    );
    expect(chart.days[0]).toMatchObject({ value: 1500, partial: true });
    expect(chart.days[0].spoken).toBe("Monday, at least 1,500 calories, some entries have no calories");
    expect(chart.days[1].spoken).toBe("Tuesday, calories not known");
    expect(chart.on_target).toBe("On target 1 of 1 day");
    expect(chart.partial_note).toBe("Paler bars are minimums: some entries have no calories. Those days aren't counted toward the goal.");
    const protein = week_chart(
      week.map((day, i) => (i === 0 ? { day, value: null, logged: true } : { day, value: null })),
      { today: "2026-12-12", goal: 2000, show_calories: false },
    );
    expect(protein.days[0].spoken).toBe("Monday, protein not known");
    expect(protein.days[0].value).toBeNull();
    expect(protein.partial_note).toBe("Some days have no protein known, so they have no bar.");
    expect(week_chart(days, { today: "2026-12-12", goal: 2000, show_calories: true }).partial_note).toBeNull();
  });
  it("leaves out the goal count without a goal, and shows protein with calories hidden", () => {
    expect(week_chart(days, { today: "2026-12-12", goal: null, show_calories: true }).on_target).toBeNull();
    const protein = week_chart(
      week.map((day, i) => ({ day, value: i === 0 ? 92.4 : null })),
      { today: "2026-12-12", goal: 2000, show_calories: false },
    );
    expect(protein.metric).toBe("protein");
    expect(protein.on_target).toBeNull();
    expect(protein.days[0].spoken).toBe("Monday, 92 g protein");
    expect(protein.days.map((d) => d.spoken).join(" ")).not.toMatch(/calorie|goal/);
  });
});
