// Cooking mode: one step at a time, with its own ingredients and timers, and a place and timers that outlast the screen.
import { createRequire } from "node:module";
import { createElement, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Recipe } from "../src/recipes/types";

type Node = {
  type: unknown;
  props: Record<string, unknown>;
  children: (Node | string)[];
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (node: Node) => boolean) => Node[];
};
type Tree = { root: Node; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Tree;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  current: null as unknown,
  params: {} as { servings?: string },
  uid: "me",
  back: vi.fn(),
  awake: vi.fn(),
  vibrate: vi.fn(),
  say: vi.fn(),
  alert: vi.fn(),
}));
vi.mock("../src/AppContext", () => ({ useApp: () => ({ current: mocks.current, user: { uid: mocks.uid } }) }));
vi.mock("expo-router", () => ({ router: { back: mocks.back }, useLocalSearchParams: () => mocks.params }));
vi.mock("expo-keep-awake", () => ({ useKeepAwake: mocks.awake }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  TextInput: "TextInput",
  Platform: { OS: "android" },
  Keyboard: { addListener: () => ({ remove: () => undefined }) },
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
  AccessibilityInfo: { announceForAccessibility: mocks.say },
  Alert: { alert: mocks.alert },
  useWindowDimensions: () => ({ width: 400, height: 800 }),
  Vibration: { vibrate: mocks.vibrate },
}));
vi.mock("../src/ui/theme", () => ({
  Button: "Button",
  useTheme: () => ({ colors: {}, type: { body: {}, muted: {}, heading: {}, title: {} } }),
  useThemedStyles: (make: (colors: object) => unknown) => make({}),
}));
vi.mock("../src/ui/KitchenHeader", () => ({
  KitchenSheet: (props: { title: string; children: ReactNode }) => createElement("Sheet", { title: props.title }, props.children),
}));
const { default: CookScreen } = await import("../src/app/cook");

const gumbo = (title: string): Recipe => ({
  title,
  description: "",
  servings: 4,
  prep_minutes: 10,
  cook_minutes: 60,
  ingredients: [
    { amount: "1/2", unit: "cup", item: "vegetable oil" },
    { amount: "1/2", unit: "cup", item: "flour" },
    { amount: "1", unit: "", item: "onion, chopped" },
  ],
  steps: ["Whisk the oil and flour for 30 to 40 minutes.", "Add the onion.", "Simmer 1 hour."],
  allergens: ["wheat"],
  cocktail: null,
  note: "",
});
let tree: Tree | undefined;
let n = 0;
const text_of = (node: Node | string): string => (typeof node === "string" ? node : node.children.map(text_of).join(""));
const by_id = (id: string) => tree!.root.findAll((node) => node.props.testID === id && typeof node.type === "string");
const said = (label: string) =>
  tree!.root.findAll((node) => typeof node.type === "string" && (node.props.accessibilityLabel === label || node.props.label === label));
const tap = async (label: string) => {
  expect(said(label), label).toHaveLength(1);
  await act(async () => (said(label)[0].props.onPress as () => void)());
};
const open = () =>
  act(async () => {
    tree = create(createElement(CookScreen));
  });
const ticks = () => tree!.root.findAll((node) => node.props.accessibilityRole === "checkbox" && typeof node.type === "string");
const wait = (ms: number) =>
  act(async () => {
    vi.advanceTimersByTime(ms);
  });
const close = () => act(async () => tree?.unmount());
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2027, 0, 1, 18) });
  vi.clearAllMocks();
  mocks.params = {};
  mocks.uid = "me";
  // A new recipe each time, so one test's place isn't the next one's.
  mocks.current = { status: "ready", kind: "meal", recipe: gumbo(`Gumbo ${(n += 1)}`) };
});
afterEach(async () => {
  await close();
  vi.useRealTimers();
});

it("shows one step with only its own ingredients, scaled, and keeps the phone awake", async () => {
  mocks.params = { servings: "8" };
  await open();
  expect(mocks.awake).toHaveBeenCalled();
  expect(text_of(by_id("cook-step")[0])).toBe("Whisk the oil and flour for 30 to 40 minutes.");
  expect(said("1 cup vegetable oil")).toHaveLength(1);
  expect(said("1 cup flour")).toHaveLength(1);
  expect(text_of(tree!.root)).not.toContain("onion");
  expect(text_of(tree!.root)).toContain("Step 1 of 3");
  expect(text_of(tree!.root)).toContain("Allergens: wheat");
  await tap("Next");
  expect(text_of(by_id("cook-step")[0])).toBe("Add the onion.");
  expect(said("2 onion, chopped")).toHaveLength(1);
  expect(text_of(tree!.root)).not.toContain("vegetable oil");
});

it("never shows the whole recipe's amount as the step's own when several steps share it", async () => {
  const lemon_bars = gumbo("Lemon Bars");
  lemon_bars.ingredients = [
    { amount: "2 1/4", unit: "cups", item: "flour, divided" },
    { amount: "4", unit: "", item: "eggs" },
  ];
  lemon_bars.steps = ["Mix 2 cups flour into the crust.", "Whisk the eggs with the remaining 1/4 cup flour."];
  mocks.current = { kind: "food", status: "ready", recipe: lemon_bars };
  await open();
  await tap("Next");
  expect(said("flour, divided. 2 1/4 cups in the whole recipe")).toHaveLength(1);
  expect(said("2 1/4 cups flour, divided")).toHaveLength(0);
  expect(said("4 eggs")).toHaveLength(1);
});

it("keeps Back and Next outside the scrolling step, so they never move", async () => {
  await open();
  const scroll = tree!.root.findAll((node) => node.type === "ScrollView")[0];
  const inside = (label: string) => scroll.findAll((node) => node.props.accessibilityLabel === label);
  expect([...inside("Back"), ...inside("Next")]).toHaveLength(0);
  expect(said("Back")[0].props.disabled).toBe(true);
  await tap("Next");
  expect(said("Back")[0].props.disabled).toBe(false);
  await tap("Next");
  expect(said("Next")).toHaveLength(0);
  await tap("Finish");
  expect(mocks.back).toHaveBeenCalledTimes(1);
});

it("starts the time a step names, follows to other steps, and says when it is up, once", async () => {
  await open();
  await tap("Start 30 min timer");
  await tap("Next");
  await wait(60000);
  expect(text_of(by_id("cook-timer")[0])).toContain("29:00");
  expect(text_of(by_id("cook-timer")[0])).toContain("Step 1, 30 min");
  expect(mocks.vibrate).not.toHaveBeenCalled();
  await wait(29 * 60000 + 5000);
  expect(text_of(by_id("cook-timer")[0])).toContain("Time's up!");
  expect(mocks.vibrate).toHaveBeenCalledTimes(1);
  expect(mocks.say).toHaveBeenCalledWith("Time's up. Step 1, 30 min.");
  await tap("Dismiss Step 1, 30 min timer");
  expect(by_id("cook-timer")).toHaveLength(0);
});

it("keeps the step, the ticks and a running timer when someone leaves and comes back", async () => {
  await open();
  await tap("Start 30 min timer");
  await tap("All ingredients");
  await act(async () => (ticks()[0].props.onPress as () => void)());
  await tap("Next");
  await tap("Close cooking");
  await close();
  vi.advanceTimersByTime(10 * 60000);
  await open();
  expect(text_of(tree!.root)).toContain("Step 2 of 3");
  expect(text_of(by_id("cook-timer")[0])).toContain("20:00");
  await tap("All ingredients");
  expect(ticks()[0].props.accessibilityLabel).toBe("1/2 cup vegetable oil");
  expect(ticks()[0].props.accessibilityState).toEqual({ checked: true });
});

it("keeps recipes with the same title apart, and one account's place from another's", async () => {
  const library = gumbo("French Toast");
  const own = { ...gumbo("French Toast"), steps: ["Soak the bread.", "Fry it.", "Serve."] };
  const show = async (recipe: Recipe) => {
    mocks.current = { status: "ready", kind: "meal", recipe };
    await open();
  };
  await show(own);
  await tap("Next");
  await close();
  await show(library);
  expect(text_of(tree!.root)).toContain("Step 1 of 3");
  await close();
  await show(own);
  expect(text_of(tree!.root)).toContain("Step 2 of 3");
  await close();
  mocks.uid = "someone-else";
  await show(own);
  expect(text_of(tree!.root)).toContain("Step 1 of 3");
});

it("keeps room for the step and Back and Next however many timers run, with the soonest first", async () => {
  await open();
  await tap("Start 30 min timer");
  await tap("Next");
  await tap("Next");
  await tap("Start 1 hr timer");
  await tap("Back");
  await tap("Back");
  await wait(60000);
  await tap("Start 30 min timer");
  const region = by_id("cook-timers")[0];
  expect(region.props.style).toMatchObject({ maxHeight: 240, flexGrow: 0 });
  const rows = region.findAll((node) => node.props.testID === "cook-timer" && typeof node.type === "string");
  expect(rows).toHaveLength(3);
  expect(text_of(rows[2])).toContain("1 hr");
  expect(text_of(by_id("cook-footer")[0])).toContain("Next");
});

it("asks before finishing stops a running timer, and the next time starts at the first step", async () => {
  await open();
  await tap("Next");
  await tap("Next");
  await tap("Start 1 hr timer");
  await tap("Finish");
  expect(mocks.back).not.toHaveBeenCalled();
  const choices = mocks.alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
  expect(choices.map((choice) => choice.text)).toEqual(["Keep cooking", "Finish"]);
  await act(async () => choices[1].onPress!());
  expect(mocks.back).toHaveBeenCalledTimes(1);
  await close();
  await open();
  expect(text_of(tree!.root)).toContain("Step 1 of 3");
  expect(by_id("cook-timer")).toHaveLength(0);
});

it("sets any other number of whole minutes, never 0", async () => {
  await open();
  await tap("Next");
  await tap("Set a timer");
  const type = (text: string) => act(async () => (said("Timer minutes")[0].props.onChangeText as (text: string) => void)(text));
  await type("0");
  expect(said("Start timer")[0].props.disabled).toBe(true);
  await type("12");
  await tap("Start timer");
  expect(tree!.root.findAll((node) => node.type === "Sheet")).toHaveLength(0);
  expect(text_of(by_id("cook-timer")[0])).toContain("12:00");
});

it("keeps a timer that still runs however long ago the recipe was opened, and forgets an old place without one", async () => {
  const { kept_session, SESSION_HOURS, useCookSession } = await import("../src/cook/cookSession");
  let hook: ReturnType<typeof useCookSession> | undefined;
  const Probe = ({ name }: { name: string }) => {
    hook = useCookSession(name, 3, 2);
    return null;
  };
  const start = Date.now();
  for (const name of ["long", "short"]) {
    await act(async () => void create(createElement(Probe, { name })));
    await act(async () => hook!.change(() => ({ step: 2 })));
    await act(async () => hook!.add_timer(name === "long" ? 999 : 30));
  }
  const later = start + (SESSION_HOURS + 1) * 3600000;
  expect(kept_session("long", 3, 2, later)).toMatchObject({ step: 2, timers: [{ minutes: 999 }] });
  expect(kept_session("short", 3, 2, later)).toMatchObject({ step: 0, timers: [] });
});
