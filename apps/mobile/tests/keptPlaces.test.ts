// The recipes with a running timer, kept on the phone for their alerts: written, read back, and gone with the timer.
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { expect, it, vi } from "vitest";
import { cooking_storage_name, place_id, read_places, write_places, type KeptPlace, type ReadyRecipe } from "../src/cook/keptPlaces";
import recipes from "../src/recipes/collection.json";
import { parse_recipe } from "../src/recipes/parse";
import type { Recipe } from "../src/recipes/types";

vi.mock("react-native", () => ({ Platform: { OS: "android" }, Linking: { openSettings: vi.fn() } }));
vi.mock("../src/cook/phoneAlerts", async () => (await import("./notificationsMock")).module);
const { forget_places, place_of_tap, session_key_of, useCookSession } = await import("../src/cook/cookSession");
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => unknown;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const LIBRARY = Object.values(recipes as unknown as Record<string, Recipe>).filter((recipe) => recipe.steps && recipe.ingredients);
const memory = () => {
  const kept = new Map<string, string>();
  return {
    kept,
    getItem: async (key: string) => kept.get(key) ?? null,
    setItem: async (key: string, value: string) => void kept.set(key, value),
    removeItem: async (key: string) => void kept.delete(key),
  };
};
const current = { status: "ready", kind: "meal", recipe: LIBRARY[0], servings: 4 } as unknown as ReadyRecipe;
const timer = { id: 7, minutes: 5, name: "Whisk", ends: 9e12 };
const kept: KeptPlace = { place: { uid: "me", current, servings: 6 }, session: { screen: 2, checked: [0], timers: [timer], touched: 1 } };

it("finds a library recipe again after a restart, each by its own short name", () => {
  const names = LIBRARY.map((recipe) => place_id(session_key_of("meal", recipe, "me")));
  expect(new Set(names).size).toBe(LIBRARY.length);
  for (const recipe of LIBRARY)
    expect(session_key_of("meal", parse_recipe(JSON.parse(JSON.stringify(recipe))), "me"), recipe.title).toBe(
      session_key_of("meal", recipe, "me"),
    );
});

it("reads back what it wrote, for that account only, and nothing that is broken", async () => {
  const phone = memory();
  await write_places(phone, "me", [kept]);
  expect(await read_places(phone, "me")).toMatchObject([{ place: { uid: "me", servings: 6 }, session: { screen: 2, timers: [timer] } }]);
  expect(await read_places(phone, "you")).toEqual([]);
  const bad = [
    null,
    {},
    { ...kept, session: { ...kept.session, timers: [{ id: "x" }] } },
    { ...kept, place: { ...kept.place, current: {} } },
  ];
  phone.kept.set(cooking_storage_name("me"), JSON.stringify([...bad, kept]));
  expect(await read_places(phone, "me")).toHaveLength(1);
  phone.kept.set(cooking_storage_name("me"), "not json");
  expect(await read_places(phone, "me")).toEqual([]);
  await write_places(phone, "me", []);
  expect(phone.kept.size).toBe(0);
});

it("never writes over what is kept when the phone couldn't read it, and reads it at the next change", async () => {
  const phone = memory();
  const other: KeptPlace = { ...kept, place: { ...kept.place, uid: "busy" } };
  await write_places(phone, "busy", [other]);
  const before = phone.kept.get(cooking_storage_name("busy"));
  const read = phone.getItem;
  phone.getItem = async () => Promise.reject(new Error("busy"));
  await expect(read_places(phone, "busy")).rejects.toThrow("busy");
  const next = { ...current, recipe: LIBRARY[1] };
  let hook: ReturnType<typeof useCookSession> | undefined;
  const Probe = () => {
    hook = useCookSession(session_key_of("meal", next.recipe, "busy"), { uid: "busy", current: next, servings: 4 }, phone);
    return null;
  };
  await act(async () => void create(createElement(Probe)));
  await act(async () => hook!.start_timer(5, "Whisk"));
  expect(phone.kept.get(cooking_storage_name("busy"))).toBe(before);
  phone.getItem = read;
  await act(async () => hook!.change(() => ({ screen: 1 })));
  expect((await read_places(phone, "busy")).map(({ place }) => place.current.recipe.title).sort()).toEqual(
    [LIBRARY[0].title, LIBRARY[1].title].sort(),
  );
  forget_places("busy");
});

it("is on the phone while a timer is there, and gone when the last one is, or the account", async () => {
  const phone = memory();
  const key = session_key_of("meal", current.recipe, "me");
  let hook: ReturnType<typeof useCookSession> | undefined;
  const Probe = () => {
    hook = useCookSession(key, { uid: "me", current, servings: 4 }, phone);
    return null;
  };
  await act(async () => void create(createElement(Probe)));
  await act(async () => hook!.change(() => ({ screen: 1 })));
  // Without a timer nothing is written.
  expect(phone.kept.size).toBe(0);
  await act(async () => hook!.start_timer(5, "Whisk"));
  const [{ id }] = hook!.session.timers;
  expect(await read_places(phone, "me")).toMatchObject([{ session: { screen: 1, timers: [{ id }] } }]);
  expect(place_of_tap("me", place_id(key), id)).toMatchObject({ running: true });
  expect(place_of_tap("me", place_id(key), id + 1)).toMatchObject({ running: false });
  expect(place_of_tap("you", place_id(key), id)).toBeNull();
  await act(async () => hook!.stop_timer(id));
  expect(phone.kept.size).toBe(0);
  await act(async () => hook!.start_timer(5, "Whisk"));
  await act(async () => hook!.finish());
  expect(phone.kept.size).toBe(0);
  expect(place_of_tap("me", place_id(key), id)).toBeNull();
  forget_places("me");
});
