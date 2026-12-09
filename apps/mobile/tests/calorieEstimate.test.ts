import { expect, it, vi } from "vitest";
import { create_portion_log } from "../src/log/portionLog";
import { parse_estimate, scale_estimate, guess_log_kind, portion_choices } from "../src/log/estimate";
import { fill_pending } from "../src/log/pendingEstimates";
import { calorie_summary } from "../src/log/calories";
import type { Api } from "../src/api/client";
const answer = {
  items: [{ name: "Gatorade", quantity: 1, unit: "bottle", grams_or_ml: 591, calories: 130, confidence: "medium" as const }],
  total_calories: 130,
  understood_as: "1 bottle Gatorade",
};
function store() {
  const data = new Map<string, string>();
  return create_portion_log(
    {
      getItem: async (k) => data.get(k) ?? null,
      setItem: async (k, v) => {
        data.set(k, v);
      },
      removeItem: async (k) => {
        data.delete(k);
      },
    },
    "alice",
  );
}
it("validates estimates and scales sensible portions without another request", () => {
  expect(parse_estimate(answer)).toEqual(answer);
  expect(scale_estimate(answer, 0.5)).toBe(65);
  expect(portion_choices(answer).map((x) => x.label)).toEqual(["½ bottle", "1 bottle", "2 bottles"]);
  expect(() => parse_estimate({ ...answer, total_calories: 200 })).toThrow();
  expect(guess_log_kind("20 oz Gatorade")).toBe("cocktail");
});
it("pending survives storage, completes after closing, and never overwrites edits or resurrects deleted entries", async () => {
  const log = store();
  let finish!: (value: typeof answer) => void;
  const api = {
    calorie_estimate: vi.fn(
      () =>
        new Promise<typeof answer>((resolve) => {
          finish = resolve;
        }),
    ),
  } as unknown as Api;
  const entry = await log.add_manual({
    name: "Gatorade",
    kind: "cocktail",
    at: "2026-12-09T12:00",
    pending: { text: "20 oz Gatorade", kind: "drink", token: "first", multiplier: 2 },
  });
  expect((await log.list())[0]).toMatchObject({ pending: { token: "first" } });
  expect(calorie_summary(await log.list()).missing).toBe(1);
  const completion = fill_pending(log, api, "alice", entry);
  finish(answer);
  await completion;
  expect((await log.list())[0]).toMatchObject({ calories: 260, estimated: true });
  expect(calorie_summary(await log.list())).toMatchObject({ total: 260, estimated: true, missing: 0 });
  const other = await log.add_manual({
    name: "Other",
    kind: "meal",
    at: entry.at,
    pending: { text: "other", kind: "food", token: "second", multiplier: 1 },
  });
  await log.update(other.id, { calories: 99 });
  await log.fill_estimate(other.id, "second", 400);
  expect((await log.get(other.id))?.calories).toBe(99);
  await log.remove(entry.id);
  await log.fill_estimate(entry.id, "first", 999);
  expect(await log.get(entry.id)).toBeNull();
});
