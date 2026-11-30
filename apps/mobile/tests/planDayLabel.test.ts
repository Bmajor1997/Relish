// Planner sentences keep a date as a date: "Add a dinner for Wed, Dec 2", not "wed, dec 2" (found on the emulator,
// 2026-11-30), while "today" and "tomorrow" read naturally in lowercase.
import { expect, it } from "vitest";
import { day_in_sentence, day_label } from "../src/planner/mealPlan";

const today = new Date(2026, 10, 30, 12, 0);

it("keeps a date's capitals inside a sentence", () => {
  expect(day_label("2026-12-02", today)).toBe("Wed, Dec 2");
  expect(day_in_sentence("2026-12-02", today)).toBe("Wed, Dec 2");
});

it("writes today, tomorrow and yesterday in lowercase inside a sentence", () => {
  expect(day_in_sentence("2026-11-30", today)).toBe("today");
  expect(day_in_sentence("2026-12-01", today)).toBe("tomorrow");
  expect(day_in_sentence("2026-11-29", today)).toBe("yesterday");
});
