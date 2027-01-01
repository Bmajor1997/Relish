// The Portion log from end to end: "Add to log" on a recipe makes an entry (and nothing else does), Kitchen's Log
// lists it and opens it, and the entry opens the recipe as it was logged. Also the recipe page's nutrition panel:
// the build's USDA numbers per serving for a bundled meal, and the Premium AI estimate, labelled, for anything else.
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { beforeEach, expect, it, vi } from "vitest";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;

  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (i: Instance) => boolean) => Instance[];
  findAllByProps: (p: Record<string, unknown>) => Instance[];
};
type Rendered = { root: Instance; toJSON: () => unknown; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  back: vi.fn(),
  navigate: vi.fn(),
  params: {} as Record<string, string>,
  app: {} as Record<string, unknown>,
  premium: true,
}));
vi.mock("expo-router", () => ({
  router: { push: mocks.push, back: mocks.back, navigate: mocks.navigate },
  useLocalSearchParams: () => mocks.params,
  useFocusEffect: (fn: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react") as typeof import("react");
    useEffect(() => fn(), [fn]);
  },
}));
// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own method names
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({ downloadAsync: async () => undefined, localUri: "file:///cover.jpg" }) } }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native", () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention -- React Native's own method name
  AppState: { addEventListener: () => ({ remove: () => undefined }) },
  Keyboard: { dismiss: () => undefined, addListener: () => ({ remove: () => undefined }) },
  Platform: { OS: "android" },
  AccessibilityInfo: { isScreenReaderEnabled: vi.fn(async () => false), announceForAccessibility: vi.fn() },
  useWindowDimensions: () => ({ width: 411, height: 914, fontScale: 1 }),
  View: "View",
  Text: "Text",
  TextInput: "TextInput",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  Modal: "Modal",
  ActivityIndicator: "Spinner",
  StyleSheet: { create: (v: unknown) => v },
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("../src/ui/theme", async () => {
  const { createElement: h } = await import("react");
  return {
    useTheme: () => ({ colors: {}, type: {} }),
    useThemedStyles: (f: (c: object) => unknown) => f({}),
    Button: ({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) =>
      h("Pressable", { accessibilityLabel: label, onPress, disabled, testID: `button:${label}` }, h("Text", null, label)),
    Chip: ({ label, onPress }: { label: string; onPress: () => void }) => h("Pressable", { accessibilityLabel: label, onPress }),
    Notice: ({ children }: { children: string }) => h("Text", null, children),
  };
});
vi.mock("../src/onboarding/OnboardingProvider", () => ({
  useOnboarding: () => ({ values: { estimate_privacy_seen: true }, update: () => {} }),
}));
vi.mock("../src/AppContext", () => ({ useApp: () => mocks.app }));
vi.mock("../src/paywall/usePremium", () => ({ usePremium: () => ({ premium: mocks.premium, require_premium: async () => true }) }));

const recipes = (await import("../src/recipes/collection.json")).default as unknown as Record<string, unknown>;
const { parse_recipe } = await import("../src/recipes/parse");
const { create_portion_log, local_at } = await import("../src/log/portionLog");
type LogEntry = import("../src/log/portionLog").LogEntry;
const { AddToLog } = await import("../src/log/AddToLog");
const { UNDO_MS } = await import("../src/ui/UndoBar");
const { LogView } = await import("../src/log/LogView");
const { default: LogEntryScreen } = await import("../src/app/log-entry");
const { NutritionPanel, per_serving_basis } = await import("../src/recipes/NutritionPanel");
const { shift_at } = await import("../src/log/LogControls");
const { built_facts } = await import("../src/recipes/nutrition");

const CHANA = parse_recipe(recipes["chana-masala"]);
function memory_storage() {
  const data = new Map<string, string>();
  return {
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => void data.set(k, v),
    removeItem: async (k: string) => void data.delete(k),
  };
}
const press = async (tree: Rendered, label: string) => {
  const found = tree.root
    .findAllByProps({ accessibilityLabel: ["Drink", "Food"].includes(label) ? `${label}, tab, ${label === "Food" ? 1 : 2} of 2` : label })
    .filter((i) => typeof i.props.onPress === "function");
  expect(found.length, label).toBeGreaterThan(0);
  await act(async () => (found[0].props.onPress as () => void)());
};
const type_into = async (tree: Rendered, label: string, value: string) => {
  const input = tree.root.findAllByProps({ accessibilityLabel: label }).find((node) => typeof node.props.onChangeText === "function")!;
  await act(async () => (input.props.onChangeText as (text: string) => void)(value));
};
const open_when = async (tree: Rendered) => {
  const line = tree.root.findAll(
    (i) => String(i.props.accessibilityLabel).startsWith("When: ") && typeof i.props.onPress === "function",
  )[0];
  await act(async () => (line.props.onPress as () => void)());
};
const render = async (node: ReactElement) => {
  let tree!: Rendered;
  await act(async () => {
    tree = create(node);
  });
  return tree;
};

beforeEach(() => {
  mocks.push.mockReset();
  mocks.back.mockReset();
  mocks.params = {};
});

it("goes from a recipe into the log and from Kitchen back to the entry and its recipe", async () => {
  const log = create_portion_log(memory_storage(), "u1");
  const set_current = vi.fn();
  mocks.app = { log, set_current };

  // 1. The recipe page's "Add to log": one serving, now, by default; choose 1½ and log it.
  const page = await render(createElement(AddToLog, { kind: "meal", recipe: CHANA, diet: null, bundled_id: "chana-masala" }));
  expect(await log.list()).toEqual([]);
  await press(page, "Add to log");
  expect(JSON.stringify(page.toJSON())).toContain("1 serving");
  await press(page, "More servings");
  await press(page, "More servings");
  await press(page, "Log 1½ servings");
  const [entry] = await log.list();
  if (!entry || entry.manual) throw new Error("Expected a logged recipe.");
  expect(entry).toMatchObject({ kind: "meal", amount: 1.5, version: "Regular", bundled_id: "chana-masala" });
  expect(JSON.stringify(page.toJSON())).toContain("Chana Masala added to today’s log.");
  page.unmount();

  // 2. Kitchen's Log lists it and opens it.
  const kitchen = await render(createElement(LogView));
  expect(JSON.stringify(kitchen.toJSON())).toContain("Chana Masala");
  await press(kitchen, "Nutrition details");
  expect(JSON.stringify(kitchen.toJSON())).toContain("Automatic calorie estimates send");
  await press(kitchen, "Close sheet");
  const row = kitchen.root.findAllByProps({ testID: `log-entry-${entry.id}` })[0];
  await act(async () => (row.props.onPress as () => void)());
  expect(mocks.push).toHaveBeenCalledWith({ pathname: "/log-entry", params: { id: entry.id } });
  kitchen.unmount();

  // 3. The entry: nutrition for 1½ servings from the logged copy, edit, then back to the recipe as logged.
  mocks.params = { id: entry.id };
  const screen = await render(createElement(LogEntryScreen));
  const text = JSON.stringify(screen.toJSON());
  expect(text).toContain("For 1½ servings, from the recipe as you logged it.");
  const calories = Math.round(built_facts(CHANA)!.nutrition!.per_serving.calories! * 1.5);
  expect(text).toContain(String(calories));
  await press(screen, "Fewer servings");
  await press(screen, "Save changes");
  expect(await log.get(entry.id)).toMatchObject({ amount: 1.25 });
  await press(screen, "Open recipe");
  expect(set_current).toHaveBeenCalledWith(
    expect.objectContaining({
      status: "ready",
      recipe: CHANA,
      coverDishId: "chana-masala",
      loggedVersion: "Regular",
      loggedRecipe: entry.recipe,
    }),
  );
  expect(mocks.push).toHaveBeenLastCalledWith("/recipe");
  mocks.back.mockClear();
  await press(screen, "Delete entry");
  expect(await log.list()).toHaveLength(0);
  expect(mocks.back).toHaveBeenCalledTimes(1);
  await act(async () => screen.unmount());
  const returned = await render(createElement(LogView));
  expect(JSON.stringify(returned.toJSON())).toContain(`Removed ${CHANA.title}`);
  await press(returned, `Undo removing ${CHANA.title}`);
  expect(await log.list()).toMatchObject([{ id: entry.id, at: entry.at }]);
  await act(async () => returned.unmount());
});

it("adds a manual drink and updates today's total and optional goal", async () => {
  const log = create_portion_log(memory_storage(), "u1");
  mocks.app = { log };
  const kitchen = await render(createElement(LogView));
  await press(kitchen, "Set a daily goal");
  await type_into(kitchen, "Daily calorie goal", "2000");
  await press(kitchen, "Save goal");
  await press(kitchen, "Add food or drink");
  await press(kitchen, "Drink");
  await type_into(kitchen, "What did you have?", "Smoothie");
  await press(kitchen, "Edit calories");
  await type_into(kitchen, "Calories for what you had", "220");
  await press(kitchen, "Save entry");
  expect(await log.list()).toMatchObject([{ manual: true, kind: "cocktail", name: "Smoothie", calories: 220 }]);
  const shown = JSON.stringify(kitchen.toJSON());
  expect(shown).toContain("220 of 2,000 cal");
  expect(shown).toContain("1,780 to go");
  await press(kitchen, "Add food or drink");
  await type_into(kitchen, "What did you have?", "Sandwich");
  await press(kitchen, "Edit calories");
  await type_into(kitchen, "Calories for what you had", "300");
  // With large text "When" keeps its whole word, and the day and time beside it wrap instead.
  expect(kitchen.root.findAllByProps({ testID: "log-when-label" })[0].props.style).toContainEqual({ flexGrow: 1, flexShrink: 0 });
  await press(kitchen, "When: Now");
  await press(kitchen, "A day earlier");
  const when = kitchen.root
    .findAllByProps({ accessibilityRole: "button" })
    .find((node) => String(node.props.accessibilityLabel).startsWith("When: Yesterday"))!;
  await press(kitchen, String(when.props.accessibilityLabel));
  await press(kitchen, "Save entry");
  expect(await log.list()).toMatchObject([{ name: "Smoothie" }, { kind: "meal", name: "Sandwich", calories: 300 }]);
  // Yesterday's sandwich gets its own day line ("Yesterday · 300 cal"), and today's numbers stay at 220.
  expect(JSON.stringify(kitchen.toJSON())).toContain('"300 cal"');
  expect(JSON.stringify(kitchen.toJSON())).toContain("220 of 2,000 cal");
  await press(kitchen, "Undo adding Sandwich");
  expect(await log.list()).toMatchObject([{ name: "Smoothie" }]);
  expect(JSON.stringify(kitchen.toJSON())).not.toContain('"300 cal"');
  await press(kitchen, "Add food or drink");
  await type_into(kitchen, "What did you have?", "Yogurt");
  await press(kitchen, "Edit calories");
  await type_into(kitchen, "Calories for what you had", "120");
  await press(kitchen, "Save entry");
  expect(JSON.stringify(kitchen.toJSON())).toContain("340 of 2,000 cal");
  await press(kitchen, "Undo adding Yogurt");
  expect(JSON.stringify(kitchen.toJSON())).toContain("220 of 2,000 cal");
  await act(async () => kitchen.unmount());
});

it("opens the one missing entry directly or lets people select from only the missing entries", async () => {
  const log = create_portion_log(memory_storage(), "alice");
  const at = local_at(new Date());
  await log.set_goal(2000);
  await log.add_manual({ kind: "cocktail", name: "Zero soda", at, calories: 0 });
  const first = await log.add({ kind: "cocktail", recipe: { ...CHANA, title: "First drink" }, amount: 1, at, version: "Regular" });
  mocks.app = { log };
  const one = await render(createElement(LogView));
  expect(JSON.stringify(one.toJSON())).toContain("0 of 2,000 cal");
  expect(JSON.stringify(one.toJSON())).toContain("2,000 to go · partial");
  expect(JSON.stringify(one.toJSON())).not.toContain("calories left");
  await press(one, "1 entry missing calories");
  expect(mocks.push).toHaveBeenLastCalledWith({ pathname: "/log-entry", params: { id: first.id, focus: "calories" } });
  await act(async () => one.unmount());

  const second = await log.add({ kind: "cocktail", recipe: { ...CHANA, title: "Second drink" }, amount: 1, at, version: "Regular" });
  const many = await render(createElement(LogView));
  await press(many, "2 entries missing calories");
  const choices = many.root
    .findAllByProps({ accessibilityRole: "button" })
    .filter((node) => String(node.props.accessibilityLabel).startsWith("Edit calories for"));
  expect(choices.some((node) => String(node.props.accessibilityLabel).includes("Zero soda"))).toBe(false);
  const choose = choices.find((node) => String(node.props.accessibilityLabel).includes("Second drink"))!;
  await press(many, String(choose.props.accessibilityLabel));
  expect(mocks.push).toHaveBeenLastCalledWith({ pathname: "/log-entry", params: { id: second.id, focus: "calories" } });
  await act(async () => many.unmount());
});

it("recalculates the affected day after an entry is edited and moved", async () => {
  const log = create_portion_log(memory_storage(), "alice");
  const entry = await log.add_manual({ kind: "meal", name: "Soup", at: local_at(new Date()), calories: 300 });
  mocks.app = { log };
  mocks.params = { id: entry.id };
  const editor = await render(createElement(LogEntryScreen));
  await type_into(editor, "Calories eaten or drunk", "350");
  // The day and time are one line until it is tapped.
  expect(editor.root.findAllByProps({ accessibilityLabel: "A day earlier" })).toHaveLength(0);
  await open_when(editor);
  await press(editor, "A day earlier");
  // Opened, the day and time are still written once, on the line itself.
  expect(JSON.stringify(editor.toJSON()).match(/"Yesterday, /g)).toHaveLength(1);
  await press(editor, "Save changes");
  expect(mocks.back).toHaveBeenCalledOnce();
  await act(async () => editor.unmount());
  const kitchen = await render(createElement(LogView));
  const shown = JSON.stringify(kitchen.toJSON());
  expect(shown).not.toContain("0 entries today");
  expect(shown).toContain("0 calories");
  expect(shown).toContain("Yesterday");
  expect(shown).toContain("350 calories");
  await act(async () => kitchen.unmount());
});

it("scales a cocktail estimate, holds a manual override, and can reset or undo the logged entry", async () => {
  const log = create_portion_log(memory_storage(), "alice");
  mocks.app = { log, api: { nutrition: vi.fn() } };
  const drink = {
    ...CHANA,
    title: "Mocktail",
    ingredients: [{ amount: "1", unit: "oz", item: "custom mixer" }],
    cocktail: { glass: "cup", garnish: "", alcoholic: false, non_alcoholic_version: "" },
  };
  const sheet = await render(createElement(AddToLog, { kind: "cocktail", recipe: drink, diet: null, estimated_calories: 120 }));
  await press(sheet, "Add to log");
  await press(sheet, "½ drink");
  expect(JSON.stringify(sheet.toJSON())).toContain("About 60 calories");
  await press(sheet, "Edit calories");
  await type_into(sheet, "Calories for this portion", "0");
  await press(sheet, "2 drinks");
  expect(JSON.stringify(sheet.toJSON())).toContain("Your entered total stays the same");
  await press(sheet, "Log 2 drinks");
  expect(await log.list()).toMatchObject([{ amount: 2, calories: 0 }]);
  await press(sheet, "Add to log");
  await press(sheet, "Edit calories");
  await type_into(sheet, "Calories for this portion", "250");
  await press(sheet, "Use estimate");
  expect(JSON.stringify(sheet.toJSON())).toContain("About 120 calories");
  await press(sheet, "Log 1 drink");
  expect((await log.list()).filter((item) => item.calories === undefined)).toHaveLength(1);
  await press(sheet, "Undo adding Mocktail");
  expect(await log.list()).toMatchObject([{ amount: 2, calories: 0 }]);
  await act(async () => sheet.unmount());
});

it("asks a signed-out person to sign in instead of logging", async () => {
  mocks.app = { log: null, set_current: vi.fn() };
  const page = await render(createElement(AddToLog, { kind: "cocktail", recipe: CHANA, diet: null }));
  await press(page, "Add to log");
  expect(mocks.push).toHaveBeenCalledWith("/sign-in");
});

it("shows the build's per-serving nutrition for a bundled meal, and the AI estimate only as a labelled fallback", async () => {
  const on_estimate = vi.fn();
  const nutrition = vi.fn(async () => ({
    calories: 180,
    protein_g: 7,
    carbs_g: 20,
    fat_g: 8,
    fiber_g: 1,
    sugar_g: 1,
    sodium_mg: 40,
    confidence: "medium",
    note: "",
  }));
  mocks.app = { api: { nutrition } };
  const built = await render(createElement(NutritionPanel, { recipe: CHANA, kind: "meal" }));
  const shown = JSON.stringify(built.toJSON());
  expect(built.root.findAllByProps({ testID: "built-nutrition" })).toHaveLength(1);
  expect(shown).toContain(per_serving_basis(CHANA.servings));
  // Calories, protein, carbs and fat first; the rest behind "See all nutrition facts".
  expect(shown).toContain("Calories");
  expect(shown).toContain("Protein");
  expect(shown).not.toContain('"Saturated fat"');
  await press(built, "See all nutrition facts");
  expect(JSON.stringify(built.toJSON())).toContain("Saturated fat");
  expect(JSON.stringify(built.toJSON())).toContain("Sodium");
  expect(shown).not.toContain("Estimate nutrition");
  await press(built, "How it's worked out");
  expect(JSON.stringify(built.toJSON())).toContain("USDA FoodData Central");

  const edited = { ...CHANA, ingredients: CHANA.ingredients.map((i, n) => (n ? i : { ...i, amount: "7" })) };
  const estimate = await render(createElement(NutritionPanel, { recipe: edited, kind: "meal", on_estimate }));
  expect(estimate.root.findAllByProps({ testID: "built-nutrition" })).toHaveLength(0);
  expect(JSON.stringify(estimate.toJSON())).toContain("An AI estimate");
  expect(nutrition).not.toHaveBeenCalled();
  await press(estimate, "Estimate nutrition");
  expect(on_estimate).toHaveBeenCalledWith(180);
});

it("Undo expiry cannot close a recipe opened above the deleted log entry", async () => {
  const log = create_portion_log(memory_storage(), "alice");
  const entry = await log.add({
    kind: "meal",
    recipe: CHANA,
    amount: 1,
    version: "Regular",
    at: "2026-12-07T18:00",
    bundled_id: "chana-masala",
  });
  mocks.app = { log, set_current: vi.fn() };
  mocks.params = { id: entry.id };
  const screen = await render(createElement(LogEntryScreen));
  vi.useFakeTimers();
  try {
    await press(screen, "Delete entry");
    expect(mocks.back).toHaveBeenCalledTimes(1);
    mocks.back.mockClear();
    await act(async () => {
      vi.advanceTimersByTime(UNDO_MS);
    });
    expect(mocks.back).not.toHaveBeenCalled();
    expect(JSON.stringify(screen.toJSON())).not.toContain("isn't in your log any more");
    expect(await log.list()).toEqual([]);
  } finally {
    await act(async () => screen.unmount());
    vi.useRealTimers();
  }
});

it("a save that finishes after the person left never goes Back again, and the recipe waits for the save", async () => {
  const base = create_portion_log(memory_storage(), "alice");
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const log = { ...base, update: async (...args: Parameters<typeof base.update>) => (await gate, base.update(...args)) };
  const entry = await base.add({
    kind: "meal",
    recipe: CHANA,
    amount: 1,
    version: "Regular",
    at: "2026-12-07T18:00",
    bundled_id: "chana-masala",
  });
  mocks.app = { log, set_current: vi.fn() };
  mocks.params = { id: entry.id };
  const screen = await render(createElement(LogEntryScreen));
  await press(screen, "More servings");
  await press(screen, "Save changes");
  const open = screen.root.findAllByProps({ accessibilityLabel: "Open recipe" }).find((node) => typeof node.props.onPress === "function")!;
  expect(open.props.disabled).toBe(true);
  await act(async () => screen.unmount()); // Back while saving
  await act(async () => {
    release();
    await gate;
  });
  await vi.waitFor(async () => expect(((await base.get(entry.id)) as { amount?: number } | null)?.amount).toBe(1.25));
  expect(mocks.back).not.toHaveBeenCalled();
  expect(mocks.push).not.toHaveBeenCalledWith("/recipe");
});

it("moves today's calories to the new day at midnight while the log stays open", async () => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  try {
    vi.setSystemTime(new Date(2026, 11, 7, 23, 58));
    const log = create_portion_log(memory_storage(), "alice");
    await log.set_goal(2000);
    await log.add_manual({ kind: "meal", name: "Late soup", at: "2026-12-07T23:50", calories: 500 });
    mocks.app = { log };
    const view = await render(createElement(LogView));
    expect(JSON.stringify(view.toJSON())).toContain("1,500 to go");
    await act(async () => {
      vi.advanceTimersByTime(7 * 60000);
    });
    const after = JSON.stringify(view.toJSON());
    expect(after).not.toContain("0 entries today");
    expect(after).toContain("2,000 to go");
    expect(after).toContain("Yesterday");
    await act(async () => view.unmount());
  } finally {
    vi.useRealTimers();
  }
});

it("steps the day and time by the wall clock across daylight-saving changes", () => {
  const tz = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    const now = new Date(2026, 11, 8);
    expect(shift_at("2026-03-07T19:30", 1440, now)).toBe("2026-03-08T19:30");
    expect(shift_at("2026-03-09T19:30", -1440, now)).toBe("2026-03-08T19:30");
    expect(shift_at("2026-10-31T19:30", 1440, now)).toBe("2026-11-01T19:30");
    expect(shift_at("2026-11-02T08:00", -1440, now)).toBe("2026-11-01T08:00");
    // Through the hour the clock skips, and the hour it repeats, each tap still moves the way it says.
    expect(shift_at("2026-03-08T01:45", 15, now)).toBe("2026-03-08T03:00");
    expect(shift_at("2026-03-08T03:00", -15, now)).toBe("2026-03-08T01:45");
    expect(shift_at("2026-11-01T01:45", 15, now)).toBe("2026-11-01T02:00");
    expect(shift_at("2026-11-01T02:00", -15, now)).toBe("2026-11-01T01:45");
    // Never past now.
    expect(shift_at("2026-12-07T23:50", 1440, now)).toBe("2026-12-08T00:00");
  } finally {
    if (tz === undefined) delete process.env.TZ;
    else process.env.TZ = tz;
  }
});

it("fills automatic calories and breakdown, preserves an override, and completes a pending entry after the sheet closes", async () => {
  const { ManualLogForm } = await import("../src/log/ManualLogForm");
  const log = create_portion_log(memory_storage(), "estimate-user");
  const answer = {
    items: [
      { name: "Eggs", quantity: 2, unit: "eggs", grams_or_ml: 100, calories: 143, confidence: "high" as const },
      { name: "Toast", quantity: 1, unit: "slice", grams_or_ml: 25, calories: 67, confidence: "medium" as const },
    ],
    total_calories: 210,
    understood_as: "2 eggs and toast",
  };
  let finish!: (value: typeof answer) => void;
  const api = {
    calorie_estimate: vi.fn(
      () =>
        new Promise<typeof answer>((resolve) => {
          finish = resolve;
        }),
    ),
  };
  mocks.app = { log, api, user: { uid: "estimate-user" } };
  const saved = vi.fn();
  const form = await render(createElement(ManualLogForm, { log, on_saved: saved, on_cancel: () => undefined }));
  await type_into(form, "What did you have?", "2 eggs and toast");
  await new Promise((resolve) => setTimeout(resolve, 650));
  await act(async () => finish(answer));
  expect(JSON.stringify(form.toJSON())).toContain("About 210 calories");
  expect(JSON.stringify(form.toJSON())).toContain("Eggs · 143 calories");
  await press(form, "Edit calories");
  await type_into(form, "Calories for what you had", "199");
  await press(form, "Save entry");
  expect((await log.list())[0]).toMatchObject({ calories: 199 });
  await act(async () => form.unmount());
  const pending_form = await render(createElement(ManualLogForm, { log, on_saved: saved, on_cancel: () => undefined }));
  await type_into(pending_form, "What did you have?", "Restaurant soup");
  await press(pending_form, "Save entry");
  const entry = saved.mock.calls.at(-1)![0];
  expect(entry.pending).toBeDefined();
  await act(async () => pending_form.unmount());
  await act(async () => finish(answer));
  await vi.waitFor(async () => expect(await log.get(entry.id)).toMatchObject({ calories: 210, estimated: true }));
});
it("an estimate failure remains savable as pending and explains manual calories", async () => {
  const { ManualLogForm } = await import("../src/log/ManualLogForm");
  const log = create_portion_log(memory_storage(), "offline");
  mocks.app = {
    log,
    api: {
      calorie_estimate: vi.fn(async () => {
        throw new Error("offline");
      }),
    },
    user: { uid: "offline" },
  };
  const saved = vi.fn();
  const form = await render(createElement(ManualLogForm, { log, on_saved: saved, on_cancel: () => undefined }));
  await type_into(form, "What did you have?", "Offline soup");
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 650));
  });
  expect(JSON.stringify(form.toJSON())).toContain("Couldn't estimate. You can type the calories.");
  await press(form, "Save entry");
  expect(saved.mock.calls[0][0].pending).toBeDefined();
  await act(async () => form.unmount());
});
it("hosts a wrapping undo notice above the measured bottom bar", async () => {
  const { UndoHost, UndoBar } = await import("../src/ui/UndoBar");
  const screen = await render(
    createElement(
      UndoHost,
      { bottom: 148 },
      createElement(UndoBar, { name: "cilantro", on_undo: () => undefined, on_expire: () => undefined }),
    ),
  );
  expect(JSON.stringify(screen.toJSON())).toContain('"bottom":148');
  expect(JSON.stringify(screen.toJSON())).toContain("Removed cilantro");
  expect(JSON.stringify(screen.toJSON())).not.toContain("cilantro · Undo");
  await act(async () => screen.unmount());
});

it("shows goal progress, gentle overage, estimated totals and partial status on the Today card", async () => {
  const { TodaySummary } = await import("../src/log/TodaySummary");
  const { day_extras } = await import("../src/log/extras");
  const card = (entries: LogEntry[]) =>
    createElement(TodaySummary, {
      entries,
      goals: { daily: 2000 },
      on_goals: async () => undefined,
      on_missing: () => undefined,
      show_calories: true,
      sections: [],
      summary: "",
      bars: [],
      totals: day_extras(entries),
      water: { glasses: 0, fl_oz: 0 },
      on_water: () => undefined,
      about: "",
    });
  const log = create_portion_log(memory_storage(), "progress");
  await log.add_manual({ name: "Food", kind: "meal", at: "2026-12-09T12:00", calories: 1250, estimated: true });
  let screen = await render(card(await log.list()));
  expect(JSON.stringify(screen.toJSON())).toContain("About 1,250 of 2,000 cal");
  expect(JSON.stringify(screen.toJSON())).toContain("About 750 to go");
  expect(JSON.stringify(screen.toJSON())).toContain("63%");
  await act(async () => screen.unmount());
  await log.add_manual({ name: "Snack", kind: "meal", at: "2026-12-09T13:00", calories: 900 });
  await log.add_manual({
    name: "Pending",
    kind: "meal",
    at: "2026-12-09T14:00",
    pending: { text: "pending", kind: "food", multiplier: 1, token: "p" },
  });
  screen = await render(card(await log.list()));
  expect(JSON.stringify(screen.toJSON())).toContain("150 over");
  // Past the goal the ring is full and its center keeps counting.
  expect(JSON.stringify(screen.toJSON())).toContain("108%");
  // The pending entry has no calories yet, so the total is marked partial.
  expect(JSON.stringify(screen.toJSON())).toContain("· partial");
  await act(async () => screen.unmount());
});

it("recent multi-serving suggestions save the portion displayed instead of the old serving count", async () => {
  const { ManualLogForm } = await import("../src/log/ManualLogForm");
  for (const kind of ["meal", "cocktail"] as const) {
    const log = create_portion_log(memory_storage(), `recent-${kind}`);
    await log.add({ kind, recipe: CHANA, amount: 2, at: "2026-12-09T12:00", version: "Regular", calories_per_serving: 150 });
    mocks.app = { log, user: { uid: `recent-${kind}` }, api: { calorie_estimate: vi.fn() } };
    const saved = vi.fn();
    const form = await render(createElement(ManualLogForm, { log, on_saved: saved, on_cancel: () => undefined }));
    await type_into(form, "What did you have?", CHANA.title);
    await press(form, CHANA.title);
    expect(JSON.stringify(form.toJSON())).toContain(`2 ${kind === "meal" ? "servings" : "drinks"} ${CHANA.title}`);
    await press(form, `1 ${kind === "meal" ? "serving" : "drink"}`);
    expect(JSON.stringify(form.toJSON())).toContain("About 150 calories");
    await press(form, "Save entry");
    expect(saved.mock.calls[0][0]).toMatchObject({ amount: 1 });
    await act(async () => form.unmount());
  }
});
// Codex, #190: picking a past estimated drink from the suggestions kept its calories but dropped alcohol_g (and the
// macros), so the repeat's alcohol fell into "Other".
it("a recent estimated drink keeps its alcohol and macros when logged again", async () => {
  const { ManualLogForm } = await import("../src/log/ManualLogForm");
  const { entry_alcohol_calories } = await import("../src/log/extras");
  const log = create_portion_log(memory_storage(), "recent-beer");
  await log.add_manual({
    name: "Lager beer",
    kind: "cocktail",
    at: "2026-12-09T19:00",
    calories: 150,
    estimated: true,
    extras: { protein_g: 2, carbs_g: 13, fat_g: 0, fiber_g: null, veg_servings: null, alcohol_g: 14 },
  });
  mocks.app = { log, user: { uid: "recent-beer" }, api: { calorie_estimate: vi.fn() } };
  const saved = vi.fn();
  const form = await render(createElement(ManualLogForm, { log, on_saved: saved, on_cancel: () => undefined }));
  await type_into(form, "What did you have?", "Lager beer");
  await press(form, "Lager beer");
  await press(form, "Save entry");
  const entry = saved.mock.calls[0][0];
  expect(entry.extras).toMatchObject({ protein_g: 2, carbs_g: 13, alcohol_g: 14 });
  expect(entry_alcohol_calories(entry)).toBe(98);
  await act(async () => form.unmount());
});
it("editing only an estimated entry's time keeps About in the entry and daily total", async () => {
  const log = create_portion_log(memory_storage(), "time-estimate");
  const entry = await log.add_manual({ name: "Estimated soup", kind: "meal", at: "2026-12-09T12:00", calories: 200, estimated: true });
  mocks.app = { log };
  mocks.params = { id: entry.id };
  const screen = await render(createElement(LogEntryScreen));
  await open_when(screen);
  await press(screen, "15 minutes earlier");
  await press(screen, "Save changes");
  expect(await log.get(entry.id)).toMatchObject({ at: "2026-12-09T11:45", estimated: true });
  await act(async () => screen.unmount());
  const { day_total } = await import("../src/log/LogView");
  expect(day_total(await log.list())).toBe("About 200 cal");
});

it("selecting an exact recent suggestion invalidates an outstanding AI reply and queued debounce", async () => {
  const { ManualLogForm } = await import("../src/log/ManualLogForm");
  for (const started of [true, false]) {
    const log = create_portion_log(memory_storage(), `suggestion-${started}`);
    await log.add_manual({ name: "Soup", kind: "meal", at: "2026-12-09T12:00", calories: 199 });
    let finish!: (value: unknown) => void;
    const estimate = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    mocks.app = { log, user: { uid: `suggestion-${started}` }, api: { calorie_estimate: estimate } };
    const saved = vi.fn();
    const form = await render(createElement(ManualLogForm, { log, on_saved: saved, on_cancel: () => undefined }));
    await type_into(form, "What did you have?", "Soup");
    if (started)
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 650));
      });
    await press(form, "Soup");
    if (started)
      await act(async () => {
        finish({
          items: [{ name: "Soup", quantity: 1, unit: "bowl", grams_or_ml: 300, calories: 400, confidence: "low" }],
          total_calories: 400,
          understood_as: "1 bowl Soup",
        });
      });
    else
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 650));
      });
    expect(estimate).toHaveBeenCalledTimes(started ? 1 : 0);
    expect(JSON.stringify(form.toJSON())).toContain("199 calories");
    await press(form, "Save entry");
    expect(saved.mock.calls[0][0]).toMatchObject({ calories: 199, estimated: false });
    await act(async () => form.unmount());
  }
});

it("logs a bundled drink's displayed build calories without AI and shows them in daily totals", async () => {
  const log = create_portion_log(memory_storage(), "mule");
  mocks.app = { log, set_current: vi.fn() };
  const mule = parse_recipe(recipes["moscow-mule"]);
  const calories = built_facts(mule)!.nutrition!.per_serving.calories!;
  const page = await render(createElement(AddToLog, { kind: "cocktail", recipe: mule, diet: null, bundled_id: "moscow-mule" }));
  await press(page, "Add to log");
  expect(JSON.stringify(page.toJSON())).toContain(`About ${Math.round(calories)} calories`);
  await press(page, "Log 1 drink");
  expect((await log.list())[0]).toMatchObject({ nutrition: { per_serving: { calories } } });
  await act(async () => page.unmount());
  const kitchen = await render(createElement(LogView));
  expect(JSON.stringify(kitchen.toJSON())).toContain(`About ${Math.round(calories)} calories`);
  await act(async () => kitchen.unmount());
});
