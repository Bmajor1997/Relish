// One daily calorie goal (D1): the weekly goal is gone, and anyone who only had a weekly goal moves onto a daily one
// (weekly ÷ 7, to the nearest 10, within 1,200 to 6,000). Also the ring's wording (D3) and the week's chart (D2).
import { describe, expect, it } from "vitest";
import * as facts from "../src/health/logFacts";
import { daily_from_weekly, goal_remainder_text, on_target, tracked_goal } from "../src/health/logFacts";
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

it("matches the existing calorie target convention", () => {
  expect(on_target(2200, 2000)).toBe(true);
  expect(on_target(2201, 2000)).toBe(false);
  expect(on_target(500, 2000)).toBe(true);
});
