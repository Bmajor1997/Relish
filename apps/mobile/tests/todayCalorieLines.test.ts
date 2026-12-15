import { describe, expect, it } from "vitest";
import { today_calorie_lines } from "../src/log/calories";
import type { LogEntry } from "../src/log/portionLog";

const manual = (over: Record<string, unknown>) =>
  ({ id: String(Math.random()), manual: true, name: "Toast", ...over }) as unknown as LogEntry;

describe("today_calorie_lines", () => {
  it("never shows unknown calories as 0 cal", () => {
    const lines = today_calorie_lines([manual({})], 2000);
    expect(lines).toEqual({ known: false, headline: "Calories unknown", detail: "Goal 2,000 cal" });
  });
  it("says pending while an estimate is on its way", () => {
    const pending = { text: "toast", kind: "food", multiplier: 1, token: "t" };
    expect(today_calorie_lines([manual({ pending })], null).headline).toBe("Calories pending");
  });
  it("marks a total missing some entries as partial, with or without a goal", () => {
    const entries = [manual({ calories: 150 }), manual({})];
    expect(today_calorie_lines(entries, null)).toEqual({ known: true, headline: "150 cal", detail: "Partial total · tap to set a goal" });
    expect(today_calorie_lines(entries, 2000).detail).toBe("1,850 to go · partial");
  });
  it("shows a full total as before", () => {
    expect(today_calorie_lines([manual({ calories: 500 })], 2000)).toEqual({
      known: true,
      headline: "500 of 2,000 cal",
      detail: "1,500 to go",
    });
    expect(today_calorie_lines([], null)).toEqual({ known: true, headline: "0 cal", detail: "Tap to set a daily goal" });
  });
});
