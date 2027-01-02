// Cooking mode: one step at a time, with its own ingredients and timers, and a place and timers that outlast the screen.
import { createRequire } from "node:module";
import { createElement, type ReactElement, type ReactNode } from "react";
import "./reanimatedMock";
import { motion_mock } from "./motionControl";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ReadyRecipe } from "../src/cook/keptPlaces";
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
  create: (node: ReactElement, options?: { createNodeMock: () => object }) => Tree;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  current: null as unknown,
  params: {} as { servings?: string; timer?: string; missing?: string },
  storage: new Map<string, string>(),
  slow: null as Promise<void> | null,
  can_go_back: true,
  replace: vi.fn(),
  uid: "me",
  back: vi.fn(),
  awake: vi.fn(),
  vibrate: vi.fn(),
  say: vi.fn(),
  speak: vi.fn(),
  hush: vi.fn(),
  back_to_app: new Set<(state: string) => void>(),
  settings: vi.fn(async () => undefined),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => {
      await mocks.slow;
      return mocks.storage.get(key) ?? null;
    },
    setItem: async (key: string, value: string) => void mocks.storage.set(key, value),
    removeItem: async (key: string) => void mocks.storage.delete(key),
  },
}));
vi.mock("expo-speech", () => ({ speak: mocks.speak, stop: mocks.hush }));
vi.mock("../src/cook/PhotoBackdrop", () => ({ PhotoBackdrop: ({ children }: { children: ReactNode }) => children }));
vi.mock("../src/cook/phoneAlerts", async () => (await import("./notificationsMock")).module);
vi.mock("../src/AppContext", () => ({ useApp: () => ({ current: mocks.current, user: { uid: mocks.uid } }) }));
vi.mock("expo-router", () => ({
  router: { back: mocks.back, canGoBack: vi.fn(() => mocks.can_go_back), replace: mocks.replace },
  useLocalSearchParams: () => mocks.params,
}));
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
  PanResponder: { create: (handlers: Record<string, unknown>) => ({ panHandlers: handlers }) },
  Keyboard: { addListener: () => ({ remove: () => undefined }) },
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
  AccessibilityInfo: { announceForAccessibility: mocks.say },
  Linking: { openSettings: mocks.settings },
  AppState: {
    // eslint-disable-next-line @typescript-eslint/naming-convention -- React Native's own method name
    addEventListener: (_: string, tell: (state: string) => void) => {
      mocks.back_to_app.add(tell);
      return { remove: () => mocks.back_to_app.delete(tell) };
    },
  },
  useWindowDimensions: () => ({ width: 400, height: 800 }),
  Vibration: { vibrate: mocks.vibrate },
}));
vi.mock("../src/ui/theme", () => ({
  Button: "Button",
  useTheme: () => ({ scheme: "dark", colors: {}, type: { body: {}, muted: {}, heading: {}, title: {} } }),
  useThemedStyles: (make: (colors: object) => unknown) => make({}),
}));
vi.mock("../src/ui/KitchenHeader", () => ({
  KitchenSheet: (props: { title: string; children: ReactNode; footer?: ReactNode }) =>
    createElement("Sheet", { title: props.title }, props.children, props.footer),
}));
const { cancel, exact_settings, phone, reset_phone, schedule } = await import("./notificationsMock");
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
  mocks.can_go_back = true;
  mocks.storage.clear();
  motion_mock.reduced = false;
  reset_phone();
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
  expect(text_of(by_id("cook-step-ingredients")[0])).not.toContain("onion");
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

it("keeps Previous and Next outside the scrolling step, so they never move", async () => {
  await open();
  const scroll = by_id("cook-swipe")[0];
  const inside = (label: string) => scroll.findAll((node) => node.props.accessibilityLabel === label);
  expect([...inside("Previous"), ...inside("Next")]).toHaveLength(0);
  expect(said("Previous")[0].props.disabled).toBe(true);
  await tap("Next");
  expect(said("Previous")[0].props.disabled).toBe(false);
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
  expect(text_of(by_id("cook-timer")[0])).toContain("Whisk · 30 min");
  expect(mocks.vibrate).not.toHaveBeenCalled();
  await wait(29 * 60000 + 5000);
  expect(text_of(by_id("cook-timer")[0])).toContain("Time’s up");
  expect(mocks.vibrate).toHaveBeenCalledTimes(1);
  expect(mocks.say).toHaveBeenCalledWith("Time's up. Whisk · 30 min.");
  await tap("Dismiss Whisk · 30 min timer");
  expect(by_id("cook-timer")).toHaveLength(0);
});

it("keeps the step, the ticks and a running timer when someone leaves and comes back", async () => {
  await open();
  await tap("Start 30 min timer");
  await tap("Ingredients, tab, 1 of 2");
  await act(async () => (ticks()[0].props.onPress as () => void)());
  await tap("Directions, tab, 2 of 2");
  await tap("Next");
  await tap("Close cooking");
  await close();
  vi.advanceTimersByTime(10 * 60000);
  await open();
  expect(text_of(tree!.root)).toContain("Step 2 of 3");
  expect(text_of(by_id("cook-timer")[0])).toContain("20:00");
  await tap("Ingredients, tab, 1 of 2");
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

it("keeps room for the step and Previous and Next however many timers run, with the soonest first", async () => {
  await open();
  await tap("Start 30 min timer");
  await tap("Next");
  await tap("Next");
  await tap("Start 1 hr timer");
  await tap("Previous");
  await tap("Previous");
  await wait(60000);
  await tap("Start 30 min timer");
  const region = by_id("cook-timers")[0];
  expect(Object.assign({}, ...(region.props.style as object[]))).toMatchObject({ maxHeight: 240, flexGrow: 0 });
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
  // In Relish's own sheet, never the phone's white box. Keep cooking changes nothing.
  const question = () => tree!.root.findAll((node) => node.type === "Sheet");
  expect(question()[0].props.title).toBe("A timer is still running");
  await tap("Keep cooking");
  expect(question()).toHaveLength(0);
  expect(mocks.back).not.toHaveBeenCalled();
  expect(text_of(by_id("cook-timer")[0])).toContain("1 hr");
  await tap("Finish");
  await tap("Finish anyway");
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
  const place = { uid: "me", current: mocks.current as ReadyRecipe, servings: 4 };
  const no_storage = { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined };
  const Probe = ({ name }: { name: string }) => {
    hook = useCookSession(name, place, no_storage);
    return null;
  };
  const start = Date.now();
  for (const name of ["long", "short"]) {
    await act(async () => void create(createElement(Probe, { name })));
    await act(async () => hook!.change(() => ({ screen: 2 })));
    await act(async () => hook!.start_timer(name === "long" ? 999 : 30, "Cook"));
  }
  const later = start + (SESSION_HOURS + 1) * 3600000;
  expect(kept_session("long", later)).toMatchObject({ screen: 2, timers: [{ minutes: 999 }] });
  expect(kept_session("short", later)).toMatchObject({ screen: 0, timers: [] });
});

const long_step = () => {
  const recipe = gumbo(`Rice ${(n += 1)}`);
  recipe.ingredients = [
    { amount: "2", unit: "tbsp", item: "vegetable oil" },
    { amount: "3", unit: "cups", item: "broth" },
  ];
  recipe.steps = [
    "Rinse the rice.",
    "Heat the vegetable oil in a wide saucepan over medium heat until it shimmers. Add the broth to the pan, cover and cook on low for 18 minutes, until all of it is absorbed.",
  ];
  mocks.current = { status: "ready", kind: "meal", recipe };
};
it("shows a long step one action at a time, each with its own ingredients and timer, and what comes next", async () => {
  long_step();
  await open();
  expect(text_of(by_id("cook-other-step")[0])).toMatch(/^Step 2, part 1Heat the vegetable oil/);
  await tap("Next");
  expect(text_of(tree!.root)).toContain("Step 2 of 2 · part 1 of 2");
  expect(said("2 tbsp vegetable oil")).toHaveLength(1);
  expect(said("3 cups broth")).toHaveLength(0);
  expect(said("Start 18 min timer")).toHaveLength(0);
  await tap("Next");
  expect(text_of(tree!.root)).toContain("Step 2 of 2 · part 2 of 2");
  expect(said("3 cups broth")).toHaveLength(1);
  expect(said("Start 18 min timer")).toHaveLength(1);
  // What came before is still there, in grey.
  expect(by_id("cook-other-step")).toHaveLength(2);
  expect(said("Finish")).toHaveLength(1);
});

it("reads the step aloud, and stops when asked, on the next step and on leaving", async () => {
  await open();
  await tap("Listen");
  expect(mocks.speak.mock.calls[0][0]).toBe("Whisk the oil and flour for 30 to 40 minutes.");
  mocks.hush.mockClear();
  await tap("Stop reading");
  expect(mocks.hush).toHaveBeenCalled();
  await tap("Listen");
  await tap("Next");
  expect(said("Listen")).toHaveLength(1);
  await tap("Listen");
  expect(mocks.speak.mock.calls[2][0]).toBe("Add the onion.");
  await act(async () => (mocks.speak.mock.calls[2][1] as { onDone: () => void }).onDone());
  expect(said("Listen")).toHaveLength(1);
  await tap("Listen");
  await act(async () => (mocks.speak.mock.calls[3][1] as { onError: () => void }).onError());
  expect(text_of(tree!.root)).toContain("Your phone couldn’t read this aloud");
  mocks.hush.mockClear();
  await close();
  expect(mocks.hush).toHaveBeenCalled();
});

it("sets the phone's own alert for a timer, moves it for 5 more minutes, and takes it away when stopped or finished", async () => {
  await open();
  const title = (mocks.current as { recipe: Recipe }).recipe.title;
  await tap("Start 30 min timer");
  const first = schedule.mock.calls[0][0];
  expect(first).toMatchObject({ content: { title: "Whisk: time’s up", body: title }, trigger: { date: Date.now() + 30 * 60000 } });
  await wait(30 * 60000 + 1000);
  expect(mocks.vibrate).toHaveBeenCalledTimes(1);
  await tap("5 more minutes for Whisk · 30 min");
  expect(text_of(by_id("cook-timer")[0])).toContain("5:00");
  expect(schedule.mock.lastCall![0]).toMatchObject({ identifier: first.identifier, trigger: { date: Date.now() + 5 * 60000 } });
  await wait(5 * 60000 + 1000);
  expect(mocks.vibrate).toHaveBeenCalledTimes(2);
  await tap("Dismiss Whisk · 30 min timer");
  expect(cancel).toHaveBeenCalledWith(first.identifier);
  // Finishing stops what still runs.
  await tap("Start 30 min timer");
  await tap("Next");
  await tap("Next");
  cancel.mockClear();
  await tap("Finish");
  await tap("Finish anyway");
  expect(cancel).toHaveBeenCalledTimes(1);
});

it("sets a running timer's alert, for the same moment, when alerts are allowed only after it started", async () => {
  Object.assign(phone, { granted: false, can_ask: false });
  await open();
  await tap("Start 30 min timer");
  const ends = Date.now() + 30 * 60000;
  expect(schedule).not.toHaveBeenCalled();
  await wait(60000);
  // Allowed in the phone's settings; the app comes back to the front.
  phone.granted = true;
  await act(async () => mocks.back_to_app.forEach((tell) => tell("active")));
  expect(schedule.mock.lastCall![0]).toMatchObject({ trigger: { date: ends } });
  // Or allowed while the cooking screen was closed.
  await close();
  schedule.mockClear();
  await open();
  expect(schedule.mock.lastCall![0]).toMatchObject({ trigger: { date: ends } });
});

it("says when alerts outside the app are off or may be late, and opens the phone's setting for it", async () => {
  Object.assign(phone, { granted: false, can_ask: false, exact: false });
  await open();
  expect(text_of(tree!.root)).not.toContain("Turn on alerts");
  await tap("Start 30 min timer");
  const link = () => tree!.root.findAll((node) => node.type === "Pressable" && /Turn on alerts|Allow exact alarms/.test(text_of(node)));
  expect(text_of(link()[0])).toContain("Timers only buzz while this screen is open.");
  mocks.settings.mockImplementationOnce(async () => void (phone.granted = true));
  await act(async () => (link()[0].props.onPress as () => void)());
  expect(mocks.settings).toHaveBeenCalledTimes(1);
  expect(text_of(link()[0])).toContain("may sound a few minutes late");
  exact_settings.mockImplementationOnce(async () => ({ granted: (phone.exact = true) }));
  await act(async () => (link()[0].props.onPress as () => void)());
  expect(link()).toHaveLength(0);
});

it("says so when the phone couldn't set a timer's alert, and sets it on Try again", async () => {
  schedule.mockRejectedValue(new Error("no service"));
  await open();
  await tap("Start 30 min timer");
  expect(text_of(by_id("cook-timer")[0])).toContain("30:00");
  const retry = () => tree!.root.findAll((node) => node.type === "Pressable" && text_of(node).includes("Try again"));
  expect(text_of(retry()[0])).toContain("Your phone couldn’t set an alert, so keep this screen open.");
  schedule.mockReset();
  schedule.mockImplementation(async ({ identifier }) => identifier);
  await act(async () => (retry()[0].props.onPress as () => void)());
  expect(schedule.mock.lastCall![0]).toMatchObject({ trigger: { date: Date.now() + 30 * 60000 } });
  expect(retry()).toHaveLength(0);
});

type Touch = { dx: number; dy?: number; vx?: number; x?: number; fingers?: number };
/** One finger's swipe over the step: whether the step took it, and what it did. */
const swipe = ({ dx, dy = 0, vx = 0, x = 200, fingers = 1 }: Touch) =>
  act(async () => {
    const pan = by_id("cook-swipe")[0].props as Record<string, (event: unknown, gesture: unknown) => boolean>;
    const gesture = { dx, dy, vx, numberActiveTouches: fingers };
    if (!pan.onMoveShouldSetPanResponder({ nativeEvent: { pageX: x + dx } }, gesture)) return;
    pan.onPanResponderMove({}, gesture);
    pan.onPanResponderRelease({}, gesture);
  });
const place = () => text_of(by_id("cook-place")[0]);

it("turns exactly one step with one swipe, left for the next and right for the one before", async () => {
  await open();
  await swipe({ dx: -300, vx: -3 });
  expect(place()).toBe("Step 2 of 3");
  expect(mocks.say).toHaveBeenCalledWith("Step 2 of 3. Add the onion.");
  await swipe({ dx: -60 });
  expect(place()).toBe("Step 3 of 3");
  await swipe({ dx: 90 });
  expect(place()).toBe("Step 2 of 3");
  // A short, quick flick counts. A small nudge, or a swipe taken back, doesn't.
  await swipe({ dx: 30, vx: 1 });
  expect(place()).toBe("Step 1 of 3");
  await swipe({ dx: -30 });
  await swipe({ dx: -120, vx: 1 });
  expect(place()).toBe("Step 1 of 3");
});

it("stays at the first and last step, and never leaves cooking by a swipe", async () => {
  await open();
  await swipe({ dx: 200, vx: 2 });
  expect(place()).toBe("Step 1 of 3");
  await tap("Next");
  await tap("Next");
  await swipe({ dx: -200, vx: -2 });
  expect(place()).toBe("Step 3 of 3");
  expect(mocks.back).not.toHaveBeenCalled();
  expect(tree!.root.findAll((node) => node.type === "Sheet")).toHaveLength(0);
});

it("leaves scrolling, two fingers and the phone's own back gesture alone", async () => {
  await open();
  await swipe({ dx: -80, dy: 200 });
  await swipe({ dx: -80, dy: -70 });
  await swipe({ dx: -200, fingers: 2 });
  await swipe({ dx: -200, x: 395 });
  await tap("Next");
  await swipe({ dx: 200, x: 8 });
  expect(place()).toBe("Step 2 of 3");
  // The timers, the switch at the top and Previous and Next are outside the part that is swiped.
  await tap("Previous");
  await tap("Start 30 min timer");
  const inside = by_id("cook-swipe")[0].findAll((node) => /cook-timer|segmented-tabs|cook-footer/.test(String(node.props.testID)));
  expect(inside).toHaveLength(0);
});

it("keeps timers, ticks and servings through swipes", async () => {
  mocks.params = { servings: "8" };
  await open();
  await tap("Start 30 min timer");
  await tap("Ingredients, tab, 1 of 2");
  await act(async () => (ticks()[1].props.onPress as () => void)());
  await tap("Directions, tab, 2 of 2");
  await swipe({ dx: -200 });
  expect(said("2 onion, chopped")).toHaveLength(1);
  await swipe({ dx: 200 });
  expect(said("1 cup vegetable oil")).toHaveLength(1);
  expect(text_of(by_id("cook-timer")[0])).toContain("30:00");
  await tap("Ingredients, tab, 1 of 2");
  expect(ticks().map((tick) => (tick.props.accessibilityState as { checked: boolean }).checked)).toEqual([false, true, false]);
  expect(text_of(tree!.root)).toContain("Serves 8");
});

it("follows the finger and comes back, and nothing slides with Reduce motion on", async () => {
  await open();
  motion_mock.timing.mockClear();
  await swipe({ dx: -200 });
  expect(motion_mock.timing).toHaveBeenCalledWith(0, { duration: 180 });
  await close();
  motion_mock.reduced = true;
  await open();
  motion_mock.timing.mockClear();
  await swipe({ dx: -200 });
  expect(place()).toBe("Step 3 of 3");
  expect(motion_mock.timing).not.toHaveBeenCalled();
});

it("marks the timer whose alert was tapped, and says so when it was already stopped", async () => {
  await open();
  await tap("Start 30 min timer");
  const timer = String((schedule.mock.calls[0][0] as { identifier: string }).identifier.replace("cook-timer-", ""));
  await close();
  mocks.params = { timer };
  await open();
  expect(text_of(by_id("cook-timer-tapped")[0])).toContain("Whisk · 30 min");
  expect(text_of(tree!.root)).not.toContain("already stopped");
  await tap("Stop Whisk · 30 min timer");
  expect(text_of(tree!.root)).toContain("That timer was already stopped.");
});

it("says so when an alert's recipe is gone, never showing the recipe that happens to be open", async () => {
  mocks.params = { missing: "1" };
  mocks.can_go_back = false;
  await open();
  expect(text_of(tree!.root)).toContain("This timer’s recipe isn’t here anymore");
  expect(text_of(tree!.root)).not.toContain("Whisk");
  await tap("Close");
  expect(mocks.replace).toHaveBeenCalledWith("/");
});

it("waits for what the phone kept before it opens a recipe after a restart, so its step and timer come back", async () => {
  const { cooking_storage_name } = await import("../src/cook/keptPlaces");
  const current = mocks.current as { recipe: Recipe };
  const timer = { id: 77, minutes: 30, name: "Whisk", ends: Date.now() + 20 * 60000 };
  mocks.uid = "after-a-restart";
  mocks.storage.set(
    cooking_storage_name(mocks.uid),
    JSON.stringify([{ place: { current, servings: 4 }, session: { screen: 1, checked: [], timers: [timer], touched: Date.now() } }]),
  );
  let read = () => {};
  mocks.slow = new Promise((done) => (read = done));
  await open();
  expect(by_id("cook-waiting")).toHaveLength(1);
  await act(async () => read());
  mocks.slow = null;
  expect(by_id("cook-waiting")).toHaveLength(0);
  expect(place()).toBe("Step 2 of 3");
  expect(text_of(by_id("cook-timer")[0])).toContain("20:00");
});

it("shows the step someone is on with what it needs, the others in grey, and goes to a grey one by a tap", async () => {
  await open();
  const others = () => by_id("cook-other-step");
  expect(text_of(by_id("cook-step")[0])).toBe("Whisk the oil and flour for 30 to 40 minutes.");
  expect(others().map(text_of)).toEqual(["Step 2Add the onion.", "Step 3Simmer 1 hour."]);
  const look = (node: Node) =>
    Object.assign({}, ...(node.props.style as (state: object) => object[])({ pressed: false }).filter(Boolean)) as { opacity: number };
  for (const other of others()) expect(look(other).opacity).toBeLessThan(1);
  // A screen reader can go there too, and hears which step it is.
  expect(others()[1].props).toMatchObject({
    accessibilityRole: "button",
    accessibilityLabel: "Step 3. Simmer 1 hour.",
    accessibilityHint: "Goes to this step",
  });
  expect(said("Start 1 hr timer")).toHaveLength(0);
  await act(async () => (others()[1].props.onPress as () => void)());
  expect(place()).toBe("Step 3 of 3");
  expect(mocks.say).toHaveBeenCalledWith("Step 3 of 3. Simmer 1 hour.");
  expect(said("Start 1 hr timer")).toHaveLength(1);
});

it("brings the step to the top of the page, without a slide at first or with Reduce motion, and leaves someone who reads ahead", async () => {
  const scroll_to = vi.fn();
  const draw = () =>
    act(async () => {
      tree = create(createElement(CookScreen), { createNodeMock: () => ({ scrollTo: scroll_to }) });
    });
  const laid_out = () =>
    act(async () => {
      const rows = by_id("cook-steps")[0].findAll((node) => node.type === "View" && typeof node.props.onLayout === "function");
      rows.forEach((row, at) => (row.props.onLayout as (event: object) => void)({ nativeEvent: { layout: { y: at * 300 } } }));
    });
  await draw();
  await laid_out();
  expect(scroll_to).toHaveBeenLastCalledWith({ y: 0, animated: false });
  await tap("Next");
  await wait(100);
  expect(scroll_to).toHaveBeenLastCalledWith({ y: 300, animated: true });
  await act(async () => (by_id("cook-steps")[0].props.onScrollBeginDrag as () => void)());
  scroll_to.mockClear();
  await laid_out();
  expect(scroll_to).not.toHaveBeenCalled();
  await close();
  motion_mock.reduced = true;
  await draw();
  await laid_out();
  await tap("Next");
  await wait(100);
  expect(scroll_to).toHaveBeenLastCalledWith({ y: 600, animated: false });
});
