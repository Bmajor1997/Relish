import { describe, expect, it } from "vitest";
import { greeting, ms_until_next_hour } from "../src/ui/greeting";

describe("Home's clock", () => {
  it("wakes at the next whole hour, so a greeting left open overnight changes", () => {
    expect(ms_until_next_hour(new Date(2026, 10, 29, 11, 59, 30))).toBe(30_000);
    expect(ms_until_next_hour(new Date(2026, 10, 29, 23, 0, 0))).toBe(3_600_000);
  });
  it("never schedules a busy loop", () => {
    expect(ms_until_next_hour(new Date(2026, 10, 29, 11, 59, 59, 999))).toBe(1000);
  });
  it("greets by the hour it is given", () => {
    expect(greeting(10)).toBe("Good morning");
    expect(greeting(15)).toBe("Good afternoon");
    expect(greeting(22)).toBe("Good evening");
  });
});
