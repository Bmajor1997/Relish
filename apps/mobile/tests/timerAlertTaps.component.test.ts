// A tap on a cooking timer's alert opens that timer's recipe: with Relish open, behind another app, or closed.
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import type { ReadyRecipe } from "../src/cook/keptPlaces";
import type { Recipe } from "../src/recipes/types";

type Tree = { unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Tree;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  storage: new Map<string, string>(),
  uid: "me" as string | null,
  path: "/",
  nav: "root" as string | undefined,
  saved: [] as { id: string }[],
  set_current: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  close_sheets: vi.fn(),
  phone: {} as Record<string, unknown>,
}));
vi.mock("react-native", () => ({ Platform: { OS: "android" }, Linking: { openSettings: vi.fn() } }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => mocks.storage.get(key) ?? null,
    setItem: async (key: string, value: string) => void mocks.storage.set(key, value),
    removeItem: async (key: string) => void mocks.storage.delete(key),
  },
}));
vi.mock("expo-router", () => ({
  router: { push: mocks.push, replace: mocks.replace },
  usePathname: () => mocks.path,
  useRootNavigationState: () => (mocks.nav ? { key: mocks.nav } : undefined),
}));
vi.mock("../src/AppContext", () => ({
  useApp: () => ({
    user: mocks.uid ? { uid: mocks.uid } : null,
    saved: { list: async () => mocks.saved },
    set_current: mocks.set_current,
  }),
}));
vi.mock("../src/ui/sheetStack", () => ({ close_all_sheets: mocks.close_sheets }));
vi.mock("../src/cook/phoneAlerts", () => mocks.phone);

// The phone outlives Relish, so this is the same one after a restart.
const alerts = await import("./notificationsMock");
mocks.phone = alerts.module;

const recipe = (title: string): Recipe => ({
  title,
  description: "A stew.",
  servings: 4,
  prep_minutes: 10,
  cook_minutes: 60,
  ingredients: [{ amount: "1/2", unit: "cup", item: "vegetable oil" }],
  steps: ["Whisk 5 minutes.", "Simmer 1 hour."],
  allergens: [],
  cocktail: null,
  note: "",
});
const ready = (title: string, more: Partial<ReadyRecipe> = {}): ReadyRecipe => ({
  status: "ready",
  kind: "meal",
  recipe: recipe(title),
  guesses: [],
  selected: 0,
  image: { url: null, credit: null } as unknown as ReadyRecipe["image"],
  localPhoto: null,
  savedId: null,
  picked: true,
  ...more,
});

/** Relish as it starts: its memory is empty, and only what the phone kept is left. */
async function start_relish() {
  vi.resetModules();
  const session = await import("../src/cook/cookSession");
  const { TimerAlertTaps } = await import("../src/cook/TimerAlertTaps");
  const { default: storage } = await import("@react-native-async-storage/async-storage");
  /** Starts a timer on a recipe's cooking screen, then leaves it. Gives back the alert the phone was asked for. */
  const cook = async (current: ReadyRecipe, name: string, servings = 4) => {
    let hook: ReturnType<typeof session.useCookSession> | undefined;
    const Cooking = () => {
      hook = session.useCookSession(session.session_key_of(current.kind, current.recipe, "me"), { uid: "me", current, servings }, storage);
      return null;
    };
    let screen: Tree;
    await act(async () => void (screen = create(createElement(Cooking))));
    await act(async () => hook!.change(() => ({ screen: 1 })));
    await act(async () => hook!.start_timer(5, name));
    await act(async () => screen.unmount());
    return alerts.schedule.mock.lastCall![0] as unknown as { identifier: string; content: { data: Record<string, unknown> } };
  };
  return { ...session, ...alerts, cook, watch: () => act(async () => void create(createElement(TimerAlertTaps))) };
}
const opened = () => (mocks.set_current.mock.lastCall?.[0] as ReadyRecipe | undefined)?.recipe.title;
const timer_of = ({ identifier }: { identifier: string }) => identifier.replace("cook-timer-", "");

beforeEach(() => {
  vi.clearAllMocks();
  alerts.reset_phone();
  mocks.storage.clear();
  mocks.saved = [];
  Object.assign(mocks, { uid: "me", path: "/", nav: "root" });
});

it("opens the gumbo from its alert while another recipe is being cooked, at its servings, with its timer", async () => {
  const relish = await start_relish();
  const alert = await relish.cook(ready("Gumbo"), "Whisk", 8);
  await relish.cook(ready("Chicken Rice"), "Cook");
  mocks.path = "/cook";
  await relish.watch();
  await act(async () => relish.taps.tell!(relish.tapped(alert.identifier, alert.content.data)));
  expect(opened()).toBe("Gumbo");
  expect(mocks.set_current.mock.lastCall![0]).toMatchObject({ servings: 8 });
  // Cooking Mode shows the one open recipe, so the chicken rice's page is replaced.
  expect(mocks.replace).toHaveBeenCalledWith({ pathname: "/cook", params: { servings: "8", timer: timer_of(alert) } });
  expect(mocks.push).not.toHaveBeenCalled();
  expect(mocks.close_sheets).toHaveBeenCalled();
});

it("sends each of two recipes' alerts to its own recipe, from any other screen", async () => {
  const relish = await start_relish();
  const gumbo = await relish.cook(ready("Gumbo"), "Whisk");
  const rice = await relish.cook(ready("Chicken Rice"), "Cook");
  await relish.watch();
  await act(async () => relish.taps.tell!(relish.tapped(rice.identifier, rice.content.data, 1)));
  expect(opened()).toBe("Chicken Rice");
  await act(async () => relish.taps.tell!(relish.tapped(gumbo.identifier, gumbo.content.data, 2)));
  expect(opened()).toBe("Gumbo");
  expect(mocks.push).toHaveBeenCalledTimes(2);
});

it("opens the right recipe, step and timer when the tap is what started Relish, and answers it once", async () => {
  const before = await start_relish();
  const alert = await before.cook(ready("Gumbo", { uncheckedRecipe: recipe("Gumbo") }), "Whisk", 6);
  const relish = await start_relish();
  const response = relish.tapped(alert.identifier, alert.content.data);
  relish.taps.last = response;
  // The first screen isn't there yet.
  mocks.nav = undefined;
  await relish.watch();
  expect(mocks.push).not.toHaveBeenCalled();
  mocks.nav = "root";
  await relish.watch();
  expect(opened()).toBe("Gumbo");
  expect(mocks.push).toHaveBeenCalledWith({ pathname: "/cook", params: { servings: "6", timer: timer_of(alert) } });
  const current = mocks.set_current.mock.lastCall![0] as ReadyRecipe;
  // The recipe page knows an unchecked recipe by it being this very one.
  expect(current.uncheckedRecipe).toBe(current.recipe);
  const key = relish.session_key_of("meal", current.recipe, "me");
  expect(relish.kept_session(key)).toMatchObject({ screen: 1, timers: [{ name: "Whisk", minutes: 5 }] });
  // The phone tells it again to the listener.
  await act(async () => relish.taps.tell!(response));
  expect(mocks.push).toHaveBeenCalledTimes(1);
  expect(relish.taps.last).toBeNull();
});

it("still knows the recipe of a timer that ran longer than a place is kept, when its alert is what starts Relish", async () => {
  const before = await start_relish();
  const alert = await before.cook(ready("Gumbo"), "Ferment");
  // As the phone kept it: started 999 minutes ago and never touched since, and over a moment ago.
  const [name, kept] = [...mocks.storage][0];
  const places = JSON.parse(kept) as { session: { touched: number; timers: { ends: number; minutes: number }[] } }[];
  const ends = Date.now() - 1000;
  Object.assign(places[0].session, { touched: ends - 999 * 60000 });
  Object.assign(places[0].session.timers[0], { ends, minutes: 999 });
  mocks.storage.set(name, JSON.stringify(places));
  const relish = await start_relish();
  relish.taps.last = relish.tapped(alert.identifier, alert.content.data, 1);
  await relish.watch();
  expect(opened()).toBe("Gumbo");
  // Two days later it is a new meal.
  Object.assign(places[0].session, { touched: 0 });
  Object.assign(places[0].session.timers[0], { ends: Date.now() - 48 * 3600000 });
  mocks.storage.set(name, JSON.stringify(places));
  const later = await start_relish();
  expect(later.place_of_tap("me", String(alert.content.data.recipe), Number(timer_of(alert)))).toBeNull();
  await later.watch();
  expect(later.place_of_tap("me", String(alert.content.data.recipe), Number(timer_of(alert)))).toBeNull();
});

it("opens a page that says so, and no other recipe, when the recipe is gone or isn't this account's", async () => {
  const relish = await start_relish();
  const alert = await relish.cook(ready("Gumbo"), "Whisk");
  mocks.uid = "someone-else";
  await relish.watch();
  await act(async () => relish.taps.tell!(relish.tapped(alert.identifier, alert.content.data, 1)));
  // An alert from an older Relish, which names no recipe.
  await act(async () => relish.taps.tell!(relish.tapped("cook-timer-12", null, 2)));
  expect(mocks.push.mock.calls).toEqual([
    [{ pathname: "/cook", params: { missing: "1" } }],
    [{ pathname: "/cook", params: { missing: "1" } }],
  ]);
  expect(mocks.set_current).not.toHaveBeenCalled();
  // Anything else that is tapped isn't a cooking timer.
  await act(async () => relish.taps.tell!(relish.tapped("weekly-wrap", null, 3)));
  expect(mocks.push).toHaveBeenCalledTimes(2);
});

it("drops a tap made while signed out, instead of answering whoever signs in next", async () => {
  const relish = await start_relish();
  relish.taps.last = relish.tapped("cook-timer-12", null);
  mocks.uid = null;
  await relish.watch();
  expect(relish.taps.last).toBeNull();
  expect(mocks.push).not.toHaveBeenCalled();
});

it("shows a recipe that left Saved since as not saved, and one still there as saved", async () => {
  const relish = await start_relish();
  const alert = await relish.cook(ready("Gumbo", { savedId: "g1" }), "Whisk");
  await relish.watch();
  await act(async () => relish.taps.tell!(relish.tapped(alert.identifier, alert.content.data, 1)));
  expect(mocks.set_current.mock.lastCall![0]).toMatchObject({ savedId: null });
  mocks.saved = [{ id: "g1" }];
  await act(async () => relish.taps.tell!(relish.tapped(alert.identifier, alert.content.data, 2)));
  expect(mocks.set_current.mock.lastCall![0]).toMatchObject({ savedId: "g1" });
});
