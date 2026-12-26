import { calorie_summary } from "../src/log/calories";
// The optional Portion log: entries only from "Add to log", quarters of a serving or drink, a copy of the recipe and
// version that later edits never change, drinks kept as drinks (alcohol-free stays alcohol-free) with their nutrition,
// and private per account on this phone.
import { describe, expect, it } from "vitest";
import recipes from "../src/recipes/collection.json";
import { clear_account_device_data } from "../src/auth/deleteAccount";
import { create_meal_plan } from "../src/planner/mealPlan";
import { create_shopping_list } from "../src/planner/shoppingList";
import { built_facts, scale_nutrients } from "../src/recipes/nutrition";
import { parse_recipe } from "../src/recipes/parse";
import type { Recipe } from "../src/recipes/types";
import {
  amount_label,
  clean_amount,
  create_portion_log,
  diet_of_version,
  logged_diet,
  format_amount,
  local_at,
  log_storage_name,
  version_label,
} from "../src/log/portionLog";

import { log_archive_storage_name, RECENT_KEPT, RECENT_MAX } from "../src/log/logArchive";
import { log_entry_for } from "../src/log/logEntry";

function memory_storage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => void data.set(key, value),
    removeItem: async (key: string) => void data.delete(key),
  };
}
const R = recipes as unknown as Record<string, unknown>;
const CHANA = parse_recipe(R["chana-masala"]);
const MOJITO = parse_recipe(R["mojito"]);
const VIRGIN: Recipe = { ...MOJITO, title: "Mojito (non-alcoholic)", cocktail: { ...MOJITO.cocktail!, alcoholic: false } };
const CUSTOM_COCKTAIL: Recipe = { ...MOJITO, ingredients: [{ amount: "1", unit: "oz", item: "custom mixer" }] };
const AT = "2026-12-05T19:30";
let n = 0;
const ids = () => `e${++n}`;

describe("amounts", () => {
  it("move in quarters and read naturally", () => {
    expect(clean_amount(1.6)).toBe(1.5);
    expect(clean_amount(0)).toBe(0.25);
    expect(clean_amount(99)).toBe(20);
    expect(clean_amount(Number.NaN)).toBe(1);
    expect(format_amount(1.5)).toBe("1½");
    expect(format_amount(0.25)).toBe("¼");
    expect(amount_label("meal", 0.5)).toBe("½ serving");
    expect(amount_label("meal", 1.75)).toBe("1¾ servings");
    expect(amount_label("cocktail", 1)).toBe("1 drink");
    expect(amount_label("cocktail", 2)).toBe("2 drinks");
  });
});

describe("the log", () => {
  it("logs a fractional portion of a meal with its per-serving nutrition, scaled when shown", async () => {
    const log = create_portion_log(memory_storage(), "u1", { new_id: ids });
    const entry = await log.add(log_entry_for("meal", CHANA, { diet: null, amount: 1.5, at: AT, bundled_id: "chana-masala" }));
    expect(entry.amount).toBe(1.5);
    expect(entry.version).toBe("Regular");
    const per = built_facts(CHANA)!.nutrition!.per_serving;
    expect(entry.nutrition?.per_serving).toEqual(per);
    expect(scale_nutrients(entry.nutrition!.per_serving, 1.5).calories).toBeCloseTo(per.calories! * 1.5, 0);
  });

  it("logs a cocktail with built nutrition and its version; alcohol-free stays distinct", async () => {
    const log = create_portion_log(memory_storage(), "u1", { new_id: ids });
    const regular = await log.add(log_entry_for("cocktail", MOJITO, { diet: null, amount: 1, at: AT }));
    const free = await log.add(log_entry_for("cocktail", VIRGIN, { diet: "non-alcoholic", amount: 2, at: AT }));
    expect(regular.version).toBe("Regular");
    expect(free.version).toBe("Alcohol-free");
    expect(free.recipe.title).toBe("Mojito (non-alcoholic)");
    expect(regular.nutrition?.per_serving).toEqual(built_facts(MOJITO)!.nutrition!.per_serving);
    expect(free.nutrition?.per_serving).toEqual(built_facts(VIRGIN)!.nutrition!.per_serving);
    expect(amount_label(free.kind, free.amount)).toBe("2 drinks");
    expect(JSON.stringify(await log.list())).not.toMatch(/alcohol_g|abv|score|target/i);
  });

  it("keeps a historical entry as it was when the recipe changes later", async () => {
    const log = create_portion_log(memory_storage(), "u1", { new_id: ids });
    const recipe: Recipe = JSON.parse(JSON.stringify(CHANA));
    const entry = await log.add(log_entry_for("meal", recipe, { diet: null, amount: 1, at: AT }));
    // The person edits their copy afterwards: a different amount and a new title.
    recipe.title = "My chana masala";
    recipe.ingredients[0] = { ...recipe.ingredients[0], amount: "9" };
    expect(built_facts(recipe)).toBeNull();
    const stored = await log.get(entry.id);
    const kept = stored?.manual ? null : stored;
    expect(kept?.recipe.title).toBe(CHANA.title);
    expect(kept?.recipe.ingredients[0].amount).toBe(CHANA.ingredients[0].amount);
    expect(kept?.nutrition?.per_serving).toEqual(built_facts(CHANA)!.nutrition!.per_serving);
  });

  it("edits the amount and time, keeps the recipe and version, and deletes", async () => {
    const log = create_portion_log(memory_storage(), "u1", { new_id: ids });
    const entry = await log.add(log_entry_for("meal", CHANA, { diet: "vegan", amount: 1, at: AT }));
    await log.update(entry.id, { amount: 0.75, at: "2026-12-04T12:15" });
    const edited = await log.get(entry.id);
    expect(edited).toMatchObject({ amount: 0.75, at: "2026-12-04T12:15", version: "Vegan" });
    expect(() => log.update(entry.id, { at: "yesterday" })).toThrow();
    await log.remove(entry.id);
    expect(await log.list()).toEqual([]);
  });

  it("survives a restart, stays with its account, and is cleared when the account is deleted", async () => {
    const storage = memory_storage();
    const first = create_portion_log(storage, "alice", { new_id: ids });
    await first.add(log_entry_for("meal", CHANA, { diet: null, amount: 1, at: AT }));
    // A new store on the same phone storage is what the app makes after a restart.
    expect(await create_portion_log(storage, "alice").list()).toHaveLength(1);
    expect(await create_portion_log(storage, "bob").list()).toEqual([]);
    await create_portion_log(storage, "bob", { new_id: ids }).add(log_entry_for("cocktail", MOJITO, { diet: null, amount: 1, at: AT }));
    await clear_account_device_data(storage, "alice", () => undefined);
    expect(storage.data.has(log_storage_name("alice"))).toBe(false);
    expect(await create_portion_log(storage, "bob").list()).toHaveLength(1);
  });

  it("lists newest first and drops damaged entries", async () => {
    const storage = memory_storage();
    const log = create_portion_log(storage, "u1", { new_id: ids });
    await log.add(log_entry_for("meal", CHANA, { diet: null, amount: 1, at: "2026-12-01T08:00" }));
    await log.add(log_entry_for("meal", CHANA, { diet: null, amount: 1, at: "2026-12-03T08:00" }));
    const stored = JSON.parse(storage.data.get(log_storage_name("u1"))!);
    storage.data.set(log_storage_name("u1"), JSON.stringify([...stored, { id: "bad", kind: "meal" }]));
    expect((await log.list()).map((e) => e.at)).toEqual(["2026-12-03T08:00", "2026-12-01T08:00"]);
  });

  it("is never written by planning or shopping", async () => {
    const storage = memory_storage();
    const plan = create_meal_plan(storage, "u1");
    const shopping = create_shopping_list(storage, "u1");
    await plan.add({ day: local_at(new Date()).slice(0, 10), meal: "dinner" }, { kind: "meal", recipe: CHANA });
    await shopping.add_missing(CHANA.ingredients.slice(0, 2), CHANA.title, { servings: 4, recipe_servings: CHANA.servings });
    expect(storage.data.has(log_storage_name("u1"))).toBe(false);
  });

  it("keeps a reopened vegan entry vegan when it's logged again", async () => {
    const log = create_portion_log(memory_storage(), "u1", { new_id: ids });
    const vegan = await log.add(log_entry_for("meal", CHANA, { diet: "vegan", amount: 1, at: AT }));
    // Reopened from the log, the page has no diet chosen, only the version the entry recorded.
    const again = log_entry_for("meal", vegan.recipe, { diet: diet_of_version(vegan.version), amount: 1, at: AT });
    expect(again.version).toBe("Vegan");
    expect(diet_of_version("Alcohol-free")).toBeNull();
    expect(diet_of_version("Regular")).toBeNull();
    expect(logged_diet({ version: "Vegan", recipe: vegan.recipe }, vegan.recipe)).toBe("vegan");
    expect(logged_diet({ version: "Vegan", recipe: vegan.recipe }, { ...vegan.recipe, title: "Chicken version" })).toBeNull();
  });

  it("totals recipe portions and manual drinks, and distinguishes missing calories from zero", async () => {
    const log = create_portion_log(memory_storage(), "u1", { new_id: ids });
    const meal = await log.add(log_entry_for("meal", CHANA, { diet: null, amount: 1.5, at: AT }));
    const estimate = Math.round(built_facts(CHANA)!.nutrition!.per_serving.calories! * 1.5);
    const drink = await log.add_manual({ kind: "cocktail", name: " Soda ", calories: 90, at: AT });
    const cocktail = await log.add(log_entry_for("cocktail", CUSTOM_COCKTAIL, { diet: null, amount: 2, at: AT }));
    expect(await log.get(drink.id)).toMatchObject({ name: "Soda", manual: true });
    expect(calorie_summary(await log.list())).toMatchObject({ total: estimate + 90, missing: 1 });
    await log.update(cocktail.id, { calories: 0 });
    await log.update(meal.id, { amount: 2, calories: 300 });
    expect(calorie_summary(await log.list())).toEqual({ total: 390, missing: 0, at_least: false, estimated: false });
    await log.update(meal.id, { calories: null, amount: 1.5 });
    await log.remove(drink.id);
    expect(calorie_summary(await log.list())).toMatchObject({ total: estimate, missing: 0 });
    await log.restore(drink);
    expect(calorie_summary(await log.list()).total).toBe(estimate + 90);
  });

  it("scales an available cocktail estimate without requiring one", async () => {
    const log = create_portion_log(memory_storage(), "u1", { new_id: ids });
    await log.add(log_entry_for("cocktail", CUSTOM_COCKTAIL, { diet: null, amount: 1.5, at: AT, estimated_calories: 120 }));
    expect(calorie_summary(await log.list())).toMatchObject({ total: 180, missing: 0, estimated: true });
  });

  it("persists an optional goal per account and removes it with the account", async () => {
    const storage = memory_storage();
    const log = create_portion_log(storage, "alice");
    expect(await log.get_goal()).toBeNull();
    expect(() => log.set_goal(0)).toThrow();
    await log.set_goal(1900);
    expect(await create_portion_log(storage, "alice").get_goal()).toBe(1900);
    expect(await create_portion_log(storage, "bob").get_goal()).toBeNull();
    await log.set_goal(null);
    expect(await log.get_goal()).toBeNull();
    await log.set_goal(2100);
    await clear_account_device_data(storage, "alice", () => undefined);
    expect(await log.get_goal()).toBeNull();
  });

  it("names versions the way a person would", () => {
    expect(version_label("meal", CHANA, null)).toBe("Regular");
    expect(version_label("meal", CHANA, "vegetarian")).toBe("Vegetarian");
    expect(version_label("cocktail", VIRGIN, null)).toBe("Alcohol-free");
  });
});

it("keeps built drink nutrition across storage reloads, scales portions, and honors overrides", async () => {
  const storage = memory_storage();
  const log = create_portion_log(storage, "drinks");
  const mule = parse_recipe(R["moscow-mule"]);
  const per = built_facts(mule)!.nutrition!;
  const entry = await log.add(log_entry_for("cocktail", mule, { diet: null, amount: 1.5, at: AT, bundled_id: "moscow-mule" }));
  const reloaded = create_portion_log(storage, "drinks");
  const restored = await reloaded.get(entry.id);
  expect(restored).toMatchObject({ nutrition: { per_serving: per.per_serving, at_least: per.at_least } });
  expect(calorie_summary(await reloaded.list())).toMatchObject({
    total: Math.round(per.per_serving.calories! * 1.5),
    missing: 0,
    estimated: true,
  });
  await reloaded.update(entry.id, { amount: 2 });
  expect(calorie_summary(await reloaded.list()).total).toBe(Math.round(per.per_serving.calories! * 2));
  await reloaded.update(entry.id, { calories: 99 });
  expect(calorie_summary(await reloaded.list()).total).toBe(99);
  const unknown = { ...mule, ingredients: [{ amount: "1", unit: "cup", item: "unknown mixer" }] };
  expect(log_entry_for("cocktail", unknown, { diet: null, amount: 1, at: AT }).nutrition).toBeUndefined();
});

describe("a log of any length", () => {
  // A day per three entries, oldest first, ending on Saturday 2026-12-05.
  const day_of = (i: number, count: number) => {
    const d = new Date(2026, 11, 5, 8 + (i % 3) * 4);
    d.setDate(d.getDate() - (Math.floor((count - 1) / 3) - Math.floor(i / 3)));
    return local_at(d);
  };
  // The first entries are put in storage as saved, since adding hundreds one by one is slow on CI. The last few are added.
  async function filled(storage: ReturnType<typeof memory_storage>, uid: string, count: number) {
    const entry = (i: number) =>
      ({ kind: "meal", recipe: CHANA, version: "Regular", amount: 1, at: day_of(i, count), calories: i + 1 }) as const;
    const stored = Array.from({ length: Math.min(count - 5, RECENT_MAX - 2) }, (_, i) => ({ ...entry(i), id: ids() }));
    storage.data.set(log_storage_name(uid), JSON.stringify(stored));
    const log = create_portion_log(storage, uid, { new_id: ids });
    for (let i = stored.length; i < count; i++) await log.add(entry(i));
    return log;
  }

  it("keeps saving past 500, with every earlier entry readable, editable and removable after a restart", async () => {
    const storage = memory_storage();
    const count = RECENT_MAX + 5;
    await filled(storage, "u1", count);
    const log = create_portion_log(storage, "u1");
    const entries = await log.list();
    expect(entries).toHaveLength(count);
    expect(entries.map((e) => e.calories)).toEqual(Array.from({ length: count }, (_, i) => count - i));
    expect(JSON.parse(storage.data.get(log_storage_name("u1"))!).length).toBeLessThanOrEqual(RECENT_MAX);
    const oldest = entries[count - 1];
    expect(storage.data.get(log_storage_name("u1"))).not.toContain(oldest.id);
    expect(oldest).toMatchObject({ recipe: CHANA });
    await log.update(oldest.id, { calories: 777 });
    expect(await create_portion_log(storage, "u1").get(oldest.id)).toMatchObject({ calories: 777, at: oldest.at });
    await log.remove(oldest.id);
    expect(await log.list()).toHaveLength(count - 1);
    await log.restore(oldest);
    expect(await create_portion_log(storage, "u1").list()).toHaveLength(count);
  });

  it("stores a recipe logged many times in a month once, so no stored value nears Android's 2 MB", async () => {
    const storage = memory_storage();
    await filled(storage, "u1", RECENT_MAX + 1);
    const archives = [...storage.data].filter(([key]) => key.includes("log-archive"));
    expect(archives.length).toBeGreaterThan(1);
    for (const [, value] of archives) expect(value.split(CHANA.description).length - 1).toBe(1);
    for (const value of storage.data.values()) expect(value.length).toBeLessThan(1_000_000);
  });

  it("gives Weekly Wrap the same totals as before entries were archived", async () => {
    const sunday = new Date(2026, 11, 6, 12);
    const small = await filled(memory_storage(), "small", 60);
    const storage = memory_storage();
    const big = create_portion_log(storage, "big", { new_id: ids });
    // This week first, then enough backdated entries that part of the log is archived.
    for (const e of [...(await small.list())].reverse()) await big.restore(e);
    for (let i = 0; i < RECENT_MAX; i++) await big.add_manual({ kind: "meal", name: "Old", at: "2026-01-02T08:00", calories: 1 });
    expect(storage.data.has(log_archive_storage_name("big", "2026-01"))).toBe(true);
    expect(await big.get_sunday_wrap(sunday)).toEqual(await small.get_sunday_wrap(sunday));
    expect(await small.get_sunday_wrap(sunday)).not.toBeNull();
  });

  // The second date is older than every entry already there, so the added entry is itself among the oldest.
  it.each([AT, "2001-01-01T12:00"])("loses and repeats nothing when saving stops at any point of a move, adding %s", async (at) => {
    for (let fail_at = 1; ; fail_at++) {
      const storage = memory_storage();
      const start = Array.from({ length: RECENT_MAX }, (_, i) => ({
        id: `s${i}`,
        kind: "meal",
        manual: true,
        name: "Rice",
        at: day_of(i, RECENT_MAX),
      }));
      storage.data.set(log_storage_name("u1"), JSON.stringify(start));
      const save = storage.setItem;
      let writes = 0;
      storage.setItem = async (key, value) => {
        if (++writes === fail_at) throw new Error("disk full");
        await save(key, value);
      };
      const log = create_portion_log(storage, "u1", { new_id: ids });
      const adding = log.add_manual({ kind: "meal", name: "One more", at });
      if (
        writes < fail_at &&
        (await adding.then(
          () => true,
          () => false,
        ))
      ) {
        expect(await log.list()).toHaveLength(RECENT_MAX + 1);
        expect(JSON.parse(storage.data.get(log_storage_name("u1"))!)).toHaveLength(RECENT_KEPT);
        expect(fail_at).toBeGreaterThan(3);
        return;
      }
      await expect(adding).rejects.toThrow("Couldn't save your log");
      expect((await log.list()).map((e) => e.id).sort()).toEqual(start.map((e) => e.id).sort());
      storage.setItem = save;
      await log.add_manual({ kind: "meal", name: "One more", at });
      expect(await log.list()).toHaveLength(RECENT_MAX + 1);
    }
  });

  it("never writes over an archived month it can't read, and deletes every month with the account", async () => {
    const storage = memory_storage();
    const log = await filled(storage, "u1", RECENT_MAX + 1);
    await create_portion_log(storage, "bob", { new_id: ids }).add_manual({ kind: "meal", name: "Rice", at: AT });
    const month = [...storage.data.keys()].find((key) => key.includes("log-archive"))!.slice(-7);
    storage.data.set(log_archive_storage_name("u1", month), "{damaged");
    const old = { kind: "meal", name: "Old", at: `${month}-02T08:00` } as const;
    const recent = JSON.parse(storage.data.get(log_storage_name("u1"))!) as unknown[];
    recent.push(...Array.from({ length: RECENT_MAX }, () => ({ ...old, manual: true, id: ids() })));
    storage.data.set(log_storage_name("u1"), JSON.stringify(recent));
    await log.add_manual(old);
    expect(storage.data.get(log_archive_storage_name("u1", month))).toBe("{damaged");
    await clear_account_device_data(storage, "u1", () => {});
    expect([...storage.data.keys()].filter((key) => key.includes("u1"))).toEqual([]);
    expect(await create_portion_log(storage, "bob").list()).toHaveLength(1);
  });
});
