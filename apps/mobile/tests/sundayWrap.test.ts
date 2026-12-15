import { expect, it } from "vitest";
import { create_portion_log } from "../src/log/portionLog";
import { sunday_wrap, wrap_available, wrap_dates } from "../src/log/sundayWrap";

const sunday = new Date(2026, 11, 20, 6);

it("opens at 6 a.m. Sunday local time and covers seven complete prior dates", () => {
  expect(wrap_available(new Date(2026, 11, 20, 5, 59))).toBe(false);
  expect(wrap_available(sunday)).toBe(true);
  expect(wrap_available(new Date(2026, 11, 20, 23, 59))).toBe(true);
  expect(wrap_available(new Date(2026, 11, 21))).toBe(false);
  expect(wrap_dates(sunday)).toEqual(Array.from({ length: 7 }, (_, i) => `2026-12-${13 + i}`));
  expect(wrap_dates(new Date(2027, 0, 3, 6))).toEqual([
    "2026-12-27",
    "2026-12-28",
    "2026-12-29",
    "2026-12-30",
    "2026-12-31",
    "2027-01-01",
    "2027-01-02",
  ]);
});

it("leaves unlogged dates empty and excludes incomplete days, without losing known amounts", async () => {
  const values = new Map<string, string>();
  let id = 0;
  const log = create_portion_log(
    {
      getItem: async (key) => values.get(key) ?? null,
      setItem: async (key, value) => void values.set(key, value),
      removeItem: async (key) => void values.delete(key),
    },
    "ben",
    { new_id: () => String(++id) },
  );
  await log.set_goals({ daily: 2000 });
  await log.add_manual({
    kind: "meal",
    at: "2026-12-13T08:00",
    name: "Eggs",
    calories: 1900,
    extras: { protein_g: 20, fiber_g: null, veg_servings: 2, fruit_servings: 1.5 },
  });
  await log.add_manual({
    kind: "meal",
    at: "2026-12-17T08:00",
    name: "Soup",
    calories: 400,
    extras: { protein_g: 10, fiber_g: null, veg_servings: null },
  });
  await log.add_manual({ kind: "meal", at: "2026-12-17T12:00", name: "Eggs" });
  await log.add_manual({ kind: "meal", at: "2026-12-19T08:00", name: "Dinner", calories: 2300 });
  await log.add_manual({ kind: "meal", at: "2026-12-20T05:00", name: "Current Sunday", calories: 500 });
  await log.change_water("2026-12-16", 1, 12);
  const wrap = await log.get_sunday_wrap(sunday);
  expect(wrap).toMatchObject({
    logged_days: 3,
    total: 4600,
    total_partial: true,
    complete_days: 2,
    average: 2100,
    on_track: 1,
    favorite: { title: "Eggs", count: 2 },
    most_logged: { date: "2026-12-17", count: 2 },
    water_fl_oz: 12,
    fruit: 1.5,
    fruit_partial: true,
    veg: 2,
    veg_partial: true,
  });
  expect(wrap?.days[1]).toMatchObject({ calories: null, count: 0 });
  expect(wrap?.days[4]).toMatchObject({ calories: 400, partial: true });
  expect(wrap?.macros[0]).toMatchObject({ grams: 30, partial: true });
  expect(await log.get_sunday_wrap(new Date(2026, 11, 21, 7))).toBeNull();

  await log.add_manual({ kind: "meal", name: "Soup", at: "2026-12-19T13:00" });
  expect(await log.get_sunday_wrap(sunday)).toMatchObject({
    favorite: null,
    most_logged: null,
    text_foods: ["Eggs", "Soup", "Dinner"],
  });

  expect(await log.claim_wrap_ring("2026-12-20")).toBe("new");
  expect(await log.claim_wrap_ring("2026-12-20")).toBe("unwatched");
  await log.mark_wrap_watched("2026-12-20");
  expect(await log.claim_wrap_ring("2026-12-20")).toBe("watched");
  expect(await log.claim_wrap_ring("2026-12-27")).toBe("new");
});

it("produces an empty recap without inventing calories or classifying unlogged days as on target", () => {
  expect(sunday_wrap([], sunday, 2000)).toMatchObject({ logged_days: 0, average: null, total: null, on_track: 0 });
});
