// The planner's healthier helpers as a person uses them, with a real plan kept in memory and Relish's real library:
// the week's summary line, "Plan a balanced week" (preview, swap, Add to plan, Undo) filling only empty dinners, and
// "Add a side salad?" (one tap adds a matching side; "Don't suggest sides" turns it off for good).
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { create_meal_plan, day_key, week_ahead, type PlannedRecipe } from "../src/planner/mealPlan";
import type { Diet, Recipe } from "../src/recipes/types";
import type { HealthGoal } from "../src/health/goals";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  children: (Instance | string)[];
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (i: Instance) => boolean) => Instance[];
  findAllByProps: (p: Record<string, unknown>) => Instance[];
};
type Rendered = { root: Instance; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  plan: null as unknown,
  storage: new Map<string, string>(),
  values: { goals: [] as HealthGoal[], diets: [] as Diet[], show_calories: true },
  saved: { list: async () => [] },
  pantry: { list: async () => [] },
  set_current: () => {},
}));
vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");
  return { useFocusEffect: (fn: () => void) => useEffect(fn, [fn]), router: { push: vi.fn() } };
});
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  Modal: "Modal",
  Keyboard: { dismiss: () => undefined, addListener: () => ({ remove: () => undefined }) },
  ActivityIndicator: "Spinner",
  StyleSheet: { create: (v: unknown) => v, hairlineWidth: 1 },
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("../src/ui/theme", () => ({
  useTheme: () => ({ colors: {}, type: {} }),
  useThemedStyles: (f: (c: object) => unknown) => f({}),
  Button: (props: { label: string }) => createElement("Button", props),
  Notice: (props: { children: string }) => createElement("Notice", null, props.children),
  Chip: (props: { label: string }) => createElement("Chip", props),
}));
vi.mock("../src/ui/ActionRow", () => ({ ActionRow: (props: { title: string }) => createElement("ActionRow", props) }));
vi.mock("../src/ui/UndoBar", () => ({ UndoBar: (props: { message?: string }) => createElement("UndoBar", props) }));
// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own class name
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => mocks.storage.get(k) ?? null,
    setItem: async (k: string, v: string) => void mocks.storage.set(k, v),
    removeItem: async (k: string) => void mocks.storage.delete(k),
  },
}));
vi.mock("../src/planner/RecipePicker", () => ({ RecipePicker: () => null }));
vi.mock("../src/planner/PlanSheet", () => ({ PlanSheet: () => null }));
vi.mock("../src/planner/RecipePreview", () => ({ RecipePreview: () => null }));
vi.mock("../src/AppContext", () => ({
  useApp: () => ({ plan: mocks.plan, saved: mocks.saved, pantry: mocks.pantry, set_current: mocks.set_current }),
}));
const { OnboardingContext } = await import("../src/onboarding/onboardingContext");
const { DEFAULT_ONBOARDING } = await import("../src/onboarding/onboarding");
const { PlanView, SIDE_SALAD_OFF_KEY } = await import("../src/planner/PlanView");
const { library_candidates } = await import("../src/planner/candidates");
const { main_protein } = await import("../src/health/week");

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => void data.set(k, v),
    removeItem: async (k: string) => void data.delete(k),
  };
};
let plan: ReturnType<typeof create_meal_plan>;
let tree: Rendered;
const text_of = (node: Instance | string): string => (typeof node === "string" ? node : node.children.map(text_of).join(""));
const nodes = (f: (i: Instance) => boolean) => tree.root.findAll(f);
const by = (key: string, value: string) => nodes((i) => i.props[key] === value)[0];
const tap = async (node: Instance | undefined) => {
  expect(node).toBeDefined();
  await act(async () => {
    await (node!.props.onPress as () => Promise<void> | void)();
  });
};
const settle = () => act(async () => new Promise((r) => setTimeout(r, 0)));
const render = async () => {
  const value = { loaded: true, values: { ...DEFAULT_ONBOARDING, done: true, ...mocks.values }, update: () => {} };
  await act(async () => {
    tree = create(createElement(OnboardingContext.Provider, { value }, createElement(PlanView)));
  });
  await settle();
};
const library = (id: string) => library_candidates().find((c) => c.bundled_id === id)!;
const today = new Date();
const days = week_ahead(today);

beforeEach(() => {
  mocks.storage.clear();
  mocks.values = { goals: [], diets: [], show_calories: true };
  plan = create_meal_plan(memory(), "a");
  mocks.plan = plan;
});

it("previews dinners for only the empty days, swaps one, adds them all and undoes the add", async () => {
  const cheeseburger = library("cheeseburger");
  await plan.add({ day: days[0], meal: "dinner" }, cheeseburger);
  await plan.add({ day: days[1], meal: "lunch" }, library("greek-salad"));
  await render();
  await tap(by("accessibilityLabel", "Plan a balanced week"));
  const picks = () => nodes((i) => i.props.testID === "balanced-pick" && i.type === "View");
  expect(picks()).toHaveLength(6);
  const titles = () => picks().map((p) => text_of(p.findAll((i) => i.type === "Text")[1]));
  const first = titles();
  expect(new Set(first).size).toBe(6);
  expect(first).not.toContain(cheeseburger.recipe.title);
  // Nothing is added until "Add to plan".
  expect((await plan.list()).filter((e) => e.meal === "dinner")).toHaveLength(1);
  const swap = nodes((i) => i.type === "Pressable" && String(i.props.accessibilityLabel).startsWith(`Swap ${first[2]}, `))[0];
  expect(swap.props.accessibilityHint).toBe("Suggests a different dinner for this day");
  await tap(swap);
  expect(titles()[2]).not.toBe(first[2]);
  expect(titles().filter((_, i) => i !== 2)).toEqual(first.filter((_, i) => i !== 2));
  const chosen = titles();
  await tap(by("label", "Add 6 dinners to plan"));
  const dinners = (await plan.list()).filter((e) => e.meal === "dinner");
  expect(dinners).toHaveLength(7);
  expect(new Set(dinners.map((d) => d.day))).toEqual(new Set(days));
  expect(dinners.find((d) => d.day === days[0])!.recipe.title).toBe(cheeseburger.recipe.title);
  // Balanced: no repeats, at most two of one main protein.
  expect(new Set(dinners.map((d) => d.recipe.title)).size).toBe(7);
  const proteins = dinners.map((d) => main_protein(d.recipe)).filter((p) => p !== null);
  for (const p of new Set(proteins)) expect(proteins.filter((x) => x === p).length).toBeLessThanOrEqual(2);
  expect(dinners.map((d) => d.recipe.title)).toEqual(expect.arrayContaining(chosen));
  const undo = nodes((i) => i.type === "UndoBar")[0];
  expect(undo.props.message).toBe("Added 6 dinners to your plan");
  await act(async () => (undo.props.on_undo as () => void)());
  await settle();
  expect((await plan.list()).filter((e) => e.meal === "dinner").map((d) => d.recipe.title)).toEqual([cheeseburger.recipe.title]);
  // The week's summary line, in plain facts.
  expect(text_of(by("testID", "week-summary"))).not.toMatch(/good|bad|unhealthy|guilt/i);
});

it("keeps to the person's diet settings", async () => {
  mocks.values.diets = ["vegetarian"];
  await plan.add({ day: days[0], meal: "dinner" }, library("chana-masala"));
  await render();
  await tap(by("accessibilityLabel", "Plan a balanced week"));
  await tap(nodes((i) => i.type === "Button" && String(i.props.label).endsWith("to plan"))[0]);
  const meats = /\b(?:beef|chicken|pork|bacon|lamb|turkey|sausage|ham|steak|shrimp|salmon|tuna|fish)\b/i;
  for (const d of await plan.list())
    for (const ing of d.recipe.ingredients) expect(`${d.recipe.title}: ${ing.item}`).not.toMatch(new RegExp(`: .*${meats.source}`, "i"));
});

it("suggests a side salad under a dinner with few vegetables, adds it in one tap, and can be turned off for good", async () => {
  await plan.add({ day: day_key(today), meal: "dinner" }, library("cheeseburger"));
  await render();
  const card = by("testID", "side-salad");
  const sentence = text_of(card.findAll((i) => i.type === "Text")[0]);
  expect(sentence.startsWith("Add a side salad? ")).toBe(true);
  expect(sentence.endsWith(` goes well with ${library("cheeseburger").recipe.title}.`)).toBe(true);
  const add = nodes((i) => i.type === "Pressable" && /^Add .+ to dinner$/.test(String(i.props.accessibilityLabel)))[0];
  await tap(add);
  const dinner = (await plan.list()).filter((e: PlannedRecipe) => e.meal === "dinner");
  expect(dinner).toHaveLength(2);
  expect(dinner.some((d) => /salad|slaw/i.test(d.recipe.title))).toBe(true);
  // With a salad planned beside it, the suggestion goes away.
  expect(nodes((i) => i.props.testID === "side-salad")).toHaveLength(0);
  await act(async () => (nodes((i) => i.type === "UndoBar")[0].props.on_undo as () => void)());
  await settle();
  expect(nodes((i) => i.props.testID === "side-salad").length).toBeGreaterThan(0);
  await tap(by("accessibilityLabel", "Don't suggest sides"));
  expect(nodes((i) => i.props.testID === "side-salad")).toHaveLength(0);
  expect(mocks.storage.get(SIDE_SALAD_OFF_KEY)).toBe("1");
  tree.unmount();
  await render();
  expect(nodes((i) => i.props.testID === "side-salad")).toHaveLength(0);
});

it("doesn't suggest a side under a dinner that already has plenty of vegetables", async () => {
  const veg: Recipe = library("chana-masala").recipe;
  await plan.add({ day: day_key(today), meal: "dinner" }, { kind: "meal", recipe: veg, bundled_id: "chana-masala" });
  await render();
  expect(nodes((i) => i.props.testID === "side-salad")).toHaveLength(0);
});

it("fills a dinner with only a drink while preserving existing meals and that drink through Undo", async () => {
  const days = week_ahead(today);
  const library = library_candidates();
  const drink = library.find((candidate) => candidate.kind === "cocktail")!;
  const meal = library.find((candidate) => candidate.bundled_id === "cheeseburger")!;
  await plan.add({ day: days[0], meal: "dinner" }, drink);
  await plan.add({ day: days[1], meal: "dinner" }, meal);
  const before = await plan.list();
  await render();
  await tap(by("accessibilityLabel", "Plan a balanced week"));
  expect(nodes((node) => node.type === "View" && node.props.testID === "balanced-pick")).toHaveLength(6);
  await tap(by("label", "Add 6 dinners to plan"));
  const after = await plan.list();
  expect(after.filter((entry) => entry.meal === "dinner" && entry.kind === "meal")).toHaveLength(7);
  expect(after).toEqual(expect.arrayContaining(before));
  await act(async () => (nodes((node) => node.type === "UndoBar")[0].props.on_undo as () => void)());
  expect(await plan.list()).toEqual(before);
});

it("never offers a side salad for a drink-only dinner", async () => {
  await plan.add({ day: day_key(today), meal: "dinner" }, library("moscow-mule"));
  await render();
  expect(nodes((node) => node.props.testID === "side-salad")).toHaveLength(0);
  await tap(by("accessibilityLabel", "Plan a balanced week"));
  expect(nodes((node) => node.type === "View" && node.props.testID === "balanced-pick")).toHaveLength(7);
});

it("offers Plan a balanced week in one place, and says the week's dinners are planned once they all are", async () => {
  const rows = (title: string) => nodes((i) => i.type === "Pressable" && i.props.accessibilityLabel === title);
  await render();
  // An empty plan: still one row, under the week summary, not a second one in the intro.
  expect(rows("Plan a balanced week")).toHaveLength(1);
  expect(nodes((i) => i.type === "Icon" && String(i.props.name).includes("sparkles"))).toHaveLength(0);
  const ids = ["cheeseburger", "chana-masala", "greek-salad", "ratatouille", "pad-thai", "lasagna", "carbonara"];
  for (const [i, day] of days.entries()) await plan.add({ day, meal: "dinner" }, library(ids[i]) ?? library("chana-masala"));
  await act(async () => tree.unmount());
  await render();
  expect(rows("Plan a balanced week")).toHaveLength(0);
  const done = nodes((i) => i.type === "Text" && i.props.children === "Your week's dinners are planned");
  expect(done).toHaveLength(1);
  expect(done[0].props.onPress).toBeUndefined();
});
