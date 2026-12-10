// The weekly calorie goal: bounds of 8,400 to 42,000 (the daily bounds × 7), the suggestions each goal makes for the
// other, the progress text, and storage next to the daily goal (which keeps working as before).
import { describe, expect, it } from "vitest";
import {
  check_weekly_goal,
  HIGH_WEEKLY_GOAL_MESSAGE,
  LOW_WEEKLY_GOAL_MESSAGE,
  suggest_daily,
  suggest_weekly,
  tracked_goal,
  weekly_progress_summary,
  weekly_progress_text,
} from "../src/health/logFacts";
import { CALORIE_GOAL_MAX, CALORIE_GOAL_MIN, WEEKLY_CALORIE_GOAL_MAX, WEEKLY_CALORIE_GOAL_MIN } from "../src/health/rules";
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

describe("weekly goal bounds", () => {
  it("are the daily bounds times seven", () => {
    expect([WEEKLY_CALORIE_GOAL_MIN, WEEKLY_CALORIE_GOAL_MAX]).toEqual([CALORIE_GOAL_MIN * 7, CALORIE_GOAL_MAX * 7]);
    expect([WEEKLY_CALORIE_GOAL_MIN, WEEKLY_CALORIE_GOAL_MAX]).toEqual([8400, 42000]);
  });
  it("accept 8,400 to 42,000, with the same gentle note under 8,400", () => {
    expect(check_weekly_goal(8400)).toEqual({ ok: true, goal: 8400 });
    expect(check_weekly_goal(42000)).toEqual({ ok: true, goal: 42000 });
    expect(check_weekly_goal(8399)).toEqual({ ok: false, message: LOW_WEEKLY_GOAL_MESSAGE });
    expect(check_weekly_goal(42001)).toEqual({ ok: false, message: HIGH_WEEKLY_GOAL_MESSAGE });
    expect(check_weekly_goal(Number.NaN).ok).toBe(false);
    expect(LOW_WEEKLY_GOAL_MESSAGE).toBe(
      "For a weekly goal under 8,400 calories (1,200 a day), it's best to talk with a doctor or dietitian.",
    );
    for (const message of [LOW_WEEKLY_GOAL_MESSAGE, HIGH_WEEKLY_GOAL_MESSAGE]) expect(message).not.toMatch(/good|bad|cheat|guilt|fail/i);
  });
});

describe("suggestions and the tracked goal", () => {
  it("suggests daily × 7 for the week and weekly ÷ 7 a day", () => {
    expect(suggest_weekly(2000)).toBe(14000);
    expect(suggest_daily(14000)).toBe(2000);
    expect(suggest_daily(15000)).toBe(2140);
    // The bounds map onto each other.
    expect(suggest_daily(WEEKLY_CALORIE_GOAL_MIN)).toBe(CALORIE_GOAL_MIN);
    expect(suggest_daily(WEEKLY_CALORIE_GOAL_MAX)).toBe(CALORIE_GOAL_MAX);
  });
  it("tracks the one chosen, and nothing when that one isn't set", () => {
    expect(tracked_goal({ daily: 2000, weekly: 14000, track: "weekly" })).toEqual({ track: "weekly", goal: 14000 });
    expect(tracked_goal({ daily: 2000, weekly: 14000, track: "daily" })).toEqual({ track: "daily", goal: 2000 });
    expect(tracked_goal({ daily: 2000, weekly: null, track: "weekly" })).toBeNull();
    expect(tracked_goal(undefined)).toBeNull();
  });
});

describe("weekly progress", () => {
  it("reads as plain facts: total, goal, and what's left or over", () => {
    expect(weekly_progress_text(6200, 14000)).toBe("This week: 6,200 of 14,000 · 7,800 left");
    expect(weekly_progress_text(14300, 14000)).toBe("This week: 14,300 of 14,000 · 300 over");
    expect(weekly_progress_text(6200, 14000, { estimated: true, partial: true })).toBe(
      "This week: about 6,200 of 14,000 · 7,800 left · partial",
    );
    expect(weekly_progress_summary(6200, 14000)).toBe("This week, Monday to Sunday: 6,200 of 14,000 calories, 7,800 left.");
    // Screen readers hear the same uncertainty as the text on screen.
    expect(weekly_progress_summary(6200, 14000, { estimated: true, partial: true })).toBe(
      "This week, Monday to Sunday: about 6,200 of 14,000 calories, 7,800 left. Partial: some entries have no calories.",
    );
  });
});

describe("storage", () => {
  it("keeps both goals and the choice with the log; the daily goal works as before", async () => {
    const storage = memory_storage();
    const log = create_portion_log(storage, "u1");
    expect(await log.get_goals()).toEqual({ daily: null, weekly: null, track: "daily" });
    await log.set_goal(2000);
    expect(await log.get_goals()).toEqual({ daily: 2000, weekly: null, track: "daily" });
    await log.set_goals({ daily: 2000, weekly: 14000, track: "weekly" });
    expect(await log.get_goal()).toBe(2000);
    expect(await log.get_goals()).toEqual({ daily: 2000, weekly: 14000, track: "weekly" });
    expect(JSON.parse(storage.data.get(weekly_goal_storage_name("u1"))!)).toEqual({ weekly: 14000, track: "weekly" });
    expect(() => log.set_goals({ daily: 2000, weekly: 8000, track: "weekly" })).toThrow(/8,400 to 42,000/);
    expect(() => log.set_goals({ daily: 900, weekly: 14000, track: "weekly" })).toThrow(/1,200 to 6,000/);
    expect(await log.get_goals()).toEqual({ daily: 2000, weekly: 14000, track: "weekly" });
    await log.set_goals({ daily: null, weekly: null, track: "daily" });
    expect(await log.get_goals()).toEqual({ daily: null, weekly: null, track: "daily" });
  });
  it("reads an unreadable or out-of-range weekly setting as none, keeping the daily goal", async () => {
    const storage = memory_storage();
    const log = create_portion_log(storage, "u2");
    await log.set_goal(1800);
    storage.data.set(weekly_goal_storage_name("u2"), "not json");
    expect(await log.get_goals()).toEqual({ daily: 1800, weekly: null, track: "daily" });
    storage.data.set(weekly_goal_storage_name("u2"), JSON.stringify({ weekly: 999999, track: "weekly" }));
    expect(await log.get_goals()).toEqual({ daily: 1800, weekly: null, track: "weekly" });
  });
});
