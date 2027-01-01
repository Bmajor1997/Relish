// The log's healthier parts: protein, fiber, fruit, vegetables and water under the daily tracker, "+ 1 glass" with Undo,
// calorie goals kept between 1,200 and 6,000, the disclaimer in the ⓘ
// sheet, and "Show calories" off leaving no calories anywhere in the log.
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { motion_mock } from "./motionControl";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  findAllByProps: (p: Record<string, unknown>) => Instance[];
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (i: Instance) => boolean) => Instance[];
};
type Rendered = { root: Instance; toJSON: () => unknown; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement, options?: { createNodeMock: (node: ReactElement) => unknown }) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  focus_on: vi.fn(),
  back: vi.fn(),
  navigate: vi.fn(),
  params: {} as Record<string, string>,
  app: {} as Record<string, unknown>,
  premium: true,
  scheme: "dark" as "light" | "dark",
  font_scale: 1,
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
  useWindowDimensions: () => ({ width: 411, height: 914, fontScale: mocks.font_scale }),
  View: "View",
  // A screen reader lands on the element it is given; here each element's handle is its own spoken label.
  // eslint-disable-next-line @typescript-eslint/naming-convention -- React Native's own function name
  findNodeHandle: (node: { label?: string } | null) => node?.label ?? null,
  AccessibilityInfo: {
    isScreenReaderEnabled: vi.fn(async () => false),
    announceForAccessibility: vi.fn(),
    setAccessibilityFocus: mocks.focus_on,
  },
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
  const { DARK_COLORS, LIGHT_COLORS } = await import("../src/ui/palette");
  const palette = () => (mocks.scheme === "dark" ? DARK_COLORS : LIGHT_COLORS);
  return {
    useTheme: () => ({ colors: palette(), type: {} }),
    useThemedStyles: (f: (c: object) => unknown) => f(palette()),
    Button: ({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) =>
      h("Pressable", { accessibilityLabel: label, onPress, disabled, testID: `button:${label}` }, h("Text", null, label)),
    Chip: ({
      label,
      onPress,
      onLongPress,
      selected,
      accessibility_label,
    }: {
      label: string;
      onPress: () => void;
      onLongPress?: () => void;
      selected?: boolean;
      accessibility_label?: string;
    }) =>
      h(
        "Pressable",
        {
          accessibilityLabel: accessibility_label ?? label,
          onPress,
          onLongPress,
          accessibilityState: { selected: Boolean(selected) },
          testID: `chip:${label}`,
        },
        h("Text", null, label),
      ),
    Notice: ({ children }: { children: string }) => h("Text", null, children),
  };
});
vi.mock("../src/AppContext", () => ({ useApp: () => mocks.app }));
vi.mock("../src/paywall/usePremium", () => ({ usePremium: () => ({ premium: mocks.premium, require_premium: async () => true }) }));

const recipes = (await import("../src/recipes/collection.json")).default as unknown as Record<string, unknown>;
const { parse_recipe } = await import("../src/recipes/parse");
const { create_portion_log, local_at, weekly_goal_storage_name } = await import("../src/log/portionLog");
const { LogView } = await import("../src/log/LogView");
const { OnboardingContext } = await import("../src/onboarding/onboardingContext");
const { DEFAULT_ONBOARDING } = await import("../src/onboarding/onboarding");
const { NUTRITION_DISCLAIMER } = await import("../src/health/copy");
const { LOW_GOAL_MESSAGE } = await import("../src/health/logFacts");
const { ManualLogForm } = await import("../src/log/ManualLogForm");
const { AddToLog } = await import("../src/log/AddToLog");
const { default: LogEntryScreen } = await import("../src/app/log-entry");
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
const render = async (node: ReactElement) => {
  let tree!: Rendered;
  await act(async () => {
    tree = create(node, {
      createNodeMock: (made) => ({ label: (made.props as { accessibilityLabel?: string }).accessibilityLabel }),
    });
  });
  return tree;
};

const with_settings = (show_calories: boolean, water_glass_fl_oz: 8 | 12 | 16 = 8) =>
  createElement(
    OnboardingContext.Provider,
    { value: { loaded: true, values: { ...DEFAULT_ONBOARDING, done: true, show_calories, water_glass_fl_oz }, update: () => {} } },
    createElement(LogView),
  );
const text = (tree: Rendered) => JSON.stringify(tree.toJSON());
const settle = () => act(async () => new Promise((r) => setTimeout(r, 0)));

beforeEach(() => {
  mocks.push.mockReset();
  mocks.focus_on.mockReset();
  mocks.params = {};
});

async function a_logged_day() {
  const log = create_portion_log(memory_storage(), "u1");
  mocks.app = { log, set_current: vi.fn() };
  const now = local_at(new Date());
  await log.add({ kind: "meal", recipe: CHANA, version: "Regular", amount: 1, at: now, bundled_id: "chana-masala" });
  await log.add_manual({
    kind: "meal",
    name: "Chicken salad",
    at: now,
    calories: 400,
    estimated: true,
    extras: { protein_g: 30, fiber_g: 4, veg_servings: 2 },
  });
  return log;
}

it("shows today's macros as bars, water as its own row with + and Undo, and the rest under Details", async () => {
  const log = await a_logged_day();
  const tree = await render(with_settings(true));
  await settle();
  const macros = String(tree.root.findAllByProps({ testID: "log-macros" })[0].props.accessibilityLabel);
  expect(macros).toMatch(/^Today: Protein \d+ grams, \d+% of calories, Carbs .+, Fat .+$/);
  expect(Number(/Protein (\d+) grams/.exec(macros)![1])).toBeGreaterThan(30);
  // Each bar fills to its share of today's calories (the same split as the ring).
  const fill = tree.root.findAllByProps({ testID: "macro-fill-protein" })[0];
  expect(JSON.stringify(fill.props.style)).toMatch(/"width":"[1-9]\d?%"/);
  expect(tree.root.findAllByProps({ testID: "log-extras" })).toHaveLength(0);
  await press(tree, "Nutrition details");
  const rows = tree.root.findAllByProps({ testID: "log-extras" })[0];
  const labels = rows.findAll((i) => i.props.accessible === true).map((i) => String(i.props.accessibilityLabel));
  expect(labels.map((l) => l.split(" ")[0])).toEqual(["Sugar", "Fiber", "Saturated", "Sodium", "Fruit", "Vegetables"]);
  expect(labels[1]).toMatch(/^Fiber \d+ grams/);
  const glass = tree.root.findAllByProps({ accessibilityLabel: "Add a glass of water" })[0];
  expect(glass.props.accessibilityRole).toBe("button");
  expect(glass.props.accessibilityHint).toBe("Adds 8 fl oz to today");
  // Nothing to take back yet.
  expect(tree.root.findAllByProps({ accessibilityLabel: "Remove a glass of water" })).toHaveLength(0);
  await press(tree, "Add a glass of water");
  await press(tree, "Add a glass of water");
  const today = local_at(new Date()).slice(0, 10);
  expect(await log.water([today])).toEqual({ [today]: 2 });
  expect(text(tree)).toContain("Water 2 glasses");
  expect(text(tree)).toContain("Added a glass of water");
  await press(tree, "Undo adding a glass of water");
  expect(await log.water([today])).toEqual({ [today]: 1 });
  expect(text(tree)).toContain("Water 1 glass");
  // After Undo is gone, − still takes a glass out, and a glass taken out can't be undone a second time.
  await press(tree, "Add a glass of water");
  await press(tree, "Remove a glass of water");
  expect(await log.water([today])).toEqual({ [today]: 1 });
  expect(tree.root.findAllByProps({ accessibilityLabel: "Undo adding a glass of water" })).toHaveLength(0);
  await press(tree, "Remove a glass of water");
  expect(text(tree)).toContain("Water 0 glasses");
  expect(tree.root.findAllByProps({ accessibilityLabel: "Remove a glass of water" })).toHaveLength(0);
  expect(text(tree)).not.toMatch(/Weekly summary|Monday to Sunday|This week/);
});

it("moves a screen reader to + when the last glass is taken back and − goes away", async () => {
  await a_logged_day();
  const tree = await render(with_settings(true, 8));
  await settle();
  await press(tree, "Add a glass of water");
  await press(tree, "Add a glass of water");
  await press(tree, "Remove a glass of water");
  expect(mocks.focus_on).not.toHaveBeenCalled();
  await press(tree, "Remove a glass of water");
  expect(text(tree)).toContain("Water 0 glasses");
  expect(mocks.focus_on.mock.calls).toEqual([["Add a glass of water"]]);
});

it("keeps water logged before a glass-size change at its own size", async () => {
  await a_logged_day();
  const small = await render(with_settings(true, 8));
  await settle();
  await press(small, "Add a glass of water");
  await press(small, "Add a glass of water");
  expect(text(small)).toContain("2 glasses (16 fl oz)");
  await act(async () => small.unmount());
  const large = await render(with_settings(true, 16));
  await settle();
  expect(text(large)).toContain("2 glasses (16 fl oz)");
  await press(large, "Add a glass of water");
  expect(text(large)).toContain("3 glasses (32 fl oz)");
  await press(large, "Undo adding a glass of water");
  expect(text(large)).toContain("2 glasses (16 fl oz)");
});

it("puts today in one card (numbers, macros, water, Details), then Today's meals with the one Add button, then the entries", async () => {
  await a_logged_day();
  const tree = await render(with_settings(true, 12));
  await settle();
  const card = tree.root.findAllByProps({ testID: "log-today" })[0];
  expect(card.findAllByProps({ testID: "log-macros" })).toHaveLength(1);
  expect(card.findAllByProps({ testID: "log-water" })).toHaveLength(1);
  expect(card.findAllByProps({ testID: "calorie-headline" })).toHaveLength(1);
  // No ⓘ, no "Edit goal" row, no "Show all nutrition" row: the lead itself edits the goal, and Details opens the rest.
  expect(card.findAll((i) => i.props.accessibilityLabel === "About this section")).toHaveLength(0);
  expect(
    card.findAll((i) => i.props.accessibilityLabel === "Edit goal" || i.props.accessibilityLabel === "Show all nutrition"),
  ).toHaveLength(0);
  expect(tree.root.findAllByProps({ accessibilityLabel: "Add a glass of water" })[0].props.accessibilityHint).toBe(
    "Adds 12 fl oz to today",
  );
  // One Add button on the screen, on the Today's meals header (no big bar between the card and the list).
  expect(
    tree.root.findAll((i) => i.props.accessibilityLabel === "Add food or drink" && typeof i.props.onPress === "function"),
  ).toHaveLength(1);
  const all = text(tree);
  expect(all).not.toContain("Weekly summary");
  expect(all).not.toContain("Entered");
  const order = ['"Today"', "Today's meals", "Add food or drink", "Chicken salad"].map((t) => all.indexOf(t));
  expect(order.every((i) => i >= 0)).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);
});

it("starts every macro bar at the same place, also with the largest text", async () => {
  mocks.font_scale = 2;
  const tree = await render(with_settings(true));
  await settle();
  mocks.font_scale = 1;
  const widths = ["protein", "carbs", "fat"].map((key) => {
    const label = tree.root.findAllByProps({ testID: `macro-${key}` })[0].findAll((i) => i.type === "Text")[0];
    return (label.props.style as { minWidth?: number }[]).find((style) => style?.minWidth !== undefined)?.minWidth;
  });
  expect(new Set(widths).size).toBe(1);
  // At least as wide as "Protein" drawn at twice its size.
  expect(widths[0]).toBeGreaterThanOrEqual(100);
});

it("with calories off, the Today card has no ring or calorie numbers, and the bars compare the macros' grams", async () => {
  await a_logged_day();
  const tree = await render(with_settings(false));
  await settle();
  const card = tree.root.findAllByProps({ testID: "log-today" })[0];
  expect(card.findAllByProps({ testID: "calorie-bar" })).toHaveLength(0);
  expect(card.findAllByProps({ testID: "log-today-lead" })).toHaveLength(0);
  const macros = card.findAllByProps({ testID: "log-macros" })[0];
  expect(String(macros.props.accessibilityLabel)).toMatch(/^Today: Protein \d+ grams, Carbs/);
  expect(String(macros.props.accessibilityLabel)).not.toMatch(/calorie/i);
  expect(
    JSON.stringify(
      card
        .findAll(() => true)
        .map((i) => i.props.children)
        .filter((c) => typeof c === "string"),
    ),
  ).not.toMatch(/calorie/i);
  await press(tree, "Nutrition details");
  expect(tree.root.findAllByProps({ testID: "log-extras" })).toHaveLength(1);
});

it("keeps calorie goals between 1,200 and 6,000 without changing the last goal", async () => {
  const log = await a_logged_day();
  await log.set_goal(2000);
  const tree = await render(with_settings(true));
  await settle();
  await act(async () => (tree.root.findAllByProps({ testID: "log-today-lead" })[0].props.onPress as () => void)());
  await type_into(tree, "Daily calorie goal", "1000");
  await press(tree, "Save goal");
  expect(text(tree)).toContain(LOW_GOAL_MESSAGE);
  expect(await log.get_goal()).toBe(2000);
  await type_into(tree, "Daily calorie goal", "7000");
  await press(tree, "Save goal");
  expect(text(tree)).toContain("Choose a goal of 6,000 calories or less.");
  expect(await log.get_goal()).toBe(2000);
  await type_into(tree, "Daily calorie goal", "1800");
  await press(tree, "Save goal");
  expect(await log.get_goal()).toBe(1800);
  expect(() => log.set_goal(900)).toThrow("Choose a goal from 1,200 to 6,000 calories.");
  expect(await log.get_goal()).toBe(1800);
});

it("puts the disclaimer and the privacy note in Details (the card no longer has an ⓘ)", async () => {
  await a_logged_day();
  const tree = await render(with_settings(true));
  await settle();
  expect(text(tree)).not.toContain(NUTRITION_DISCLAIMER);
  await press(tree, "Nutrition details");
  expect(text(tree)).toContain(NUTRITION_DISCLAIMER);
  expect(text(tree)).toContain("Only you can see your log");
});

it("with Show calories off, the log says nothing about calories and still shows protein, fiber, fruit, vegetables and water", async () => {
  const log = await a_logged_day();
  await log.set_goal(2000);
  const tree = await render(with_settings(false));
  await settle();
  await press(tree, "Nutrition details");
  const all = text(tree)
    .replace(NUTRITION_DISCLAIMER, "")
    .replace(/Only you can see your log[^"]*/, "");
  expect(all).not.toMatch(/calorie/i);
  expect(all).toContain("Protein");
  expect(all).toContain("Carbs");
  expect(all).toContain("Fiber");
  expect(all).toContain("Vegetables");
  expect(all).toContain("Water");
  expect(tree.root.findAllByProps({ testID: "calorie-bar" })).toHaveLength(0);
});

it("carries the estimate's extras into a typed entry, scaled to the portion", async () => {
  const { estimate_extras, parse_estimate } = await import("../src/log/estimate");
  const answer = parse_estimate({
    items: [
      {
        name: "a",
        quantity: 1,
        unit: "bowl",
        grams_or_ml: 300,
        calories: 300,
        protein_g: 20,
        fiber_g: 6,
        veg_servings: 2,
        confidence: "medium",
      },
      { name: "b", quantity: 1, unit: "slice", grams_or_ml: 30, calories: 80, protein_g: 3, fiber_g: null, confidence: "medium" },
    ],
    total_calories: 380,
    understood_as: "a, b",
  });
  const extras = estimate_extras(answer, 0.5);
  expect(extras).toMatchObject({ protein_g: 11.5, fiber_g: null, veg_servings: null, carbs_g: null, fat_g: null });
  expect(() => parse_estimate({ ...answer, items: [{ ...answer.items[0], protein_g: -1 }], total_calories: 300 })).toThrow();
  expect(() => parse_estimate({ ...answer, items: [{ ...answer.items[0], fiber_g: 1e6 }], total_calories: 300 })).toThrow();
});

const calories_off = (node: ReactElement) =>
  createElement(
    OnboardingContext.Provider,
    { value: { loaded: true, values: { ...DEFAULT_ONBOARDING, done: true, show_calories: false }, update: () => {} } },
    node,
  );

it.each(["before saving", "after saving"])("fills macros %s while keeping the typed calories", async (timing) => {
  const log = create_portion_log(memory_storage(), "manual-calorie-macros");
  const answer = {
    items: [
      {
        name: "Eggs",
        quantity: 1,
        unit: "egg",
        calories: 72,
        grams_or_ml: 50,
        protein_g: 6,
        carbs_g: 0.4,
        fat_g: 5,
        confidence: "high" as const,
      },
    ],
    total_calories: 72,
    understood_as: "1 egg",
  };
  let finish!: (value: typeof answer) => void;
  const calorie_estimate = vi.fn(
    () =>
      new Promise<typeof answer>((resolve) => {
        finish = resolve;
      }),
  );
  mocks.app = { log, api: { calorie_estimate }, user: { uid: "manual-calorie-macros" } };
  const tree = await render(with_settings(true));
  await settle();
  await press(tree, "Add food or drink");
  await type_into(tree, "What did you have?", "Eggs");
  await press(tree, "Edit calories");
  await type_into(tree, "Calories for what you had", "75");
  await act(async () => new Promise((resolve) => setTimeout(resolve, 650)));
  expect(calorie_estimate).toHaveBeenCalledTimes(1);

  if (timing === "before saving")
    await act(async () => {
      finish(answer);
    });
  await press(tree, "Save entry");
  if (timing === "after saving") {
    expect((await log.list())[0]).toMatchObject({ calories: 75, pending: { text: "Eggs" } });
    await act(async () => {
      finish(answer);
    });
    await settle();
  }

  const [entry] = await log.list();
  expect(entry).toMatchObject({ calories: 75, extras: { protein_g: 6, carbs_g: 0.4, fat_g: 5 } });
  expect(entry).not.toHaveProperty("estimated");
  expect(entry).not.toHaveProperty("pending");
  expect(calorie_estimate).toHaveBeenCalledTimes(1);
  await act(async () => tree.unmount());
});

it("with Show calories off, the Add food or drink form shows protein, fiber, fruit and vegetables instead of calories", async () => {
  const log = create_portion_log(memory_storage(), "u1");
  const calorie_estimate = vi.fn(async () => ({
    items: [
      {
        name: "turkey sandwich",
        quantity: 1,
        unit: "sandwich",
        grams_or_ml: 250,
        calories: 420,
        protein_g: 28,
        fiber_g: 5,
        veg_servings: 1,
        confidence: "medium",
      },
    ],
    total_calories: 420,
    understood_as: "1 sandwich turkey sandwich",
  }));
  mocks.app = { log, set_current: vi.fn(), api: { calorie_estimate }, user: { uid: "u1" } };
  const tree = await render(with_settings(false));
  await settle();
  await press(tree, "Add food or drink");
  await type_into(tree, "What did you have?", "turkey sandwich");
  await act(async () => new Promise((r) => setTimeout(r, 700)));
  await settle();
  expect(calorie_estimate).toHaveBeenCalled();
  const shown = text(tree);
  expect(shown).toContain("About 28 g protein · 5 g fiber · 1 serving of vegetables");
  expect(shown).not.toMatch(/calorie/i);
  expect(tree.root.findAllByProps({ accessibilityLabel: "Edit calories" })).toHaveLength(0);
});

it("with Show calories off, Add to log and an entry's own page leave calories out", async () => {
  const log = create_portion_log(memory_storage(), "u1");
  mocks.app = { log, set_current: vi.fn() };
  const add = await render(calories_off(createElement(AddToLog, { kind: "meal", recipe: CHANA, diet: null, bundled_id: "chana-masala" })));
  await press(add, "Add to log");
  expect(text(add)).not.toMatch(/calorie/i);
  expect(text(add)).toMatch(/About \d+ g protein/);
  add.unmount();
  await a_logged_day();
  const entries = await (mocks.app.log as typeof log).list();
  for (const entry of entries) {
    mocks.params = { id: entry.id };
    const page = await render(calories_off(createElement(LogEntryScreen)));
    await settle();
    expect(text(page)).toContain(entry.manual ? entry.name : entry.recipe.title);
    expect(text(page)).not.toMatch(/calorie/i);
    page.unmount();
  }
});

it("visibly marks unknown and partial daily nutrients instead of showing complete zero totals", async () => {
  const log = create_portion_log(memory_storage(), "unknown-details");
  mocks.app = { log, set_current: vi.fn() };
  const at = local_at(new Date());
  await log.add_manual({ kind: "meal", name: "Older entry", calories: 100, at });
  const screen = await render(with_settings(true));
  await settle();
  await press(screen, "Nutrition details");
  expect(screen.root.findAllByProps({ testID: "log-extras" })[0]).toBeDefined();
  // Nothing logged knows it: "—" (read as "not known"), never "0 g".
  expect(text(screen)).toContain("—");
  expect(text(screen)).not.toMatch(/"0 g"/);
  expect(String(screen.root.findAllByProps({ testID: "log-macros" })[0].props.accessibilityLabel)).toContain("Protein not known");
  await act(async () => {
    await log.add_manual({
      kind: "meal",
      name: "Known entry",
      calories: 200,
      at,
      extras: { protein_g: 20, fiber_g: 5, veg_servings: 1 },
    });
  });
  await settle();
  expect(text(screen)).toContain("At least 20 g (partial)");
  expect(text(screen)).toContain("At least 5 g (partial)");
  await act(async () => screen.unmount());
});

it("omits nutrient and calorie minimums from unqualified weekly averages", async () => {
  const log = create_portion_log(memory_storage(), "minimums");
  mocks.app = { log, set_current: vi.fn() };
  const { log_entry_for } = await import("../src/log/logEntry");
  await log.add(
    log_entry_for("meal", parse_recipe(recipes["beef-wellington"]), {
      diet: null,
      amount: 1,
      at: local_at(new Date()),
    }),
  );
  const screen = await render(with_settings(true));
  await settle();
  expect(text(screen)).not.toMatch(/Calories: about|Protein: about|Fiber: about/);
  expect(text(screen)).toContain("—");
  await act(async () => screen.unmount());
});

it("splits the calorie ring into colored arcs by source, with a legend of amounts and shares and one sentence for screen readers", async () => {
  const log = create_portion_log(memory_storage(), "bar");
  mocks.app = { log, set_current: vi.fn() };
  const at = local_at(new Date());
  await log.set_goal(2000);
  await log.add_manual({
    kind: "meal",
    name: "Burrito bowl",
    at,
    calories: 477,
    estimated: true,
    extras: { protein_g: 34, carbs_g: 81, fat_g: 1, fiber_g: 9, veg_servings: 1, sugar_g: 6 },
  });
  // Wine: 4 g of carbs (16 calories); the rest is alcohol, which goes in Other.
  await log.add_manual({
    kind: "cocktail",
    name: "Glass of wine",
    at,
    calories: 120,
    extras: { protein_g: 0, carbs_g: 4, fat_g: 0, fiber_g: 0, veg_servings: 0 },
  });
  motion_mock.reduced = true;
  onTestFinished(() => {
    motion_mock.reduced = false;
  });
  const tree = await render(with_settings(true));
  await settle();
  const bar = tree.root.findAllByProps({ testID: "calorie-bar" })[0];
  expect(bar.props.accessibilityRole).toBe("progressbar");
  // A short name as the label and the sentence as the value, so a screen reader says the sentence once, not twice.
  expect(bar.props.accessibilityLabel).toBe("Daily calorie goal");
  expect((bar.props.accessibilityValue as { text: string }).text).toBe(
    "597 of 2,000 calories. Protein 34 grams, carbs 85 grams, fat 1 gram, other 112 calories from other or unknown sources.",
  );
  // (Reduce motion is on here, so the ring is drawn in full at once; macroRing.component.test.ts checks the sweep.)
  // A ring of colored arcs, one per source, drawn longest first so each boundary is the next arc's rounded end.
  const arcs = bar.findAll((i) => typeof i.props.testID === "string" && (i.props.testID as string).startsWith("ring-"));
  expect(arcs.map((i) => i.props.testID)).toEqual(["ring-other", "ring-fat", "ring-carbs", "ring-protein"]);
  // The longest arc ends at today's share of the goal (with its round caps inside that length), and no divider lines.
  const { arc_dash } = await import("../src/log/MacroRing");
  const dash = (i: Instance) => (i.props.animatedProps as { strokeDasharray: number[] }).strokeDasharray;
  expect(dash(arcs[0])[0]).toBeCloseTo(arc_dash(597 / 2000).length, 3);
  expect(arcs.every((i) => i.props.strokeLinecap === "round" && i.props.borderRightWidth === undefined)).toBe(true);
  // The center says how much of the goal today is.
  expect(text(tree)).toContain("30%");
  // The legend shows each color's name and number; the bar's sentence already says them, so screen readers skip it.
  const legend = tree.root.findAllByProps({ testID: "log-macros" })[0];
  expect(legend.props.importantForAccessibility).toBe("no-hide-descendants");
  // Each macro is a bar filled to its share of today's calories, in its ring color.
  expect(JSON.stringify(tree.root.findAllByProps({ testID: "macro-fill-protein" })[0].props.style)).toContain('"width":"23%"');
  expect(text(tree)).toContain("34 g");
  expect(text(tree)).toContain("112 cal");
  // Each color's share of the calories eaten sits under its amount: 136 of 597 calories is protein.
  expect(tree.root.findAllByProps({ testID: "share-protein" })[0].props.children).toBe("23%");
  // Sugar is never its own arc.
  expect(arcs.some((i) => i.props.testID === "ring-sugar")).toBe(false);
  // A bar for each macro in the ring (D4), and Other for the wine's alcohol.
  for (const key of ["protein", "carbs", "fat", "other"])
    expect(tree.root.findAllByProps({ testID: `macro-fill-${key}` }), key).toHaveLength(1);
  await press(tree, "Nutrition details");
  expect(tree.root.findAllByProps({ testID: "nutrient-sugar_g" })).toHaveLength(1);
  // Daily nutrient markers (sugar, fiber…) are in Details, never extra calorie arcs or bars.
  expect(tree.root.findAllByProps({ testID: "macro-fill-sugar" })).toHaveLength(0);
  // Under the total: what's left of the goal (the total itself is the line above), and "of goal" in normal small text.
  expect(text(tree)).toContain("About 1,403 to go");
  expect(text(tree)).not.toContain("left of");
  expect(text(tree)).toContain('"of goal"');
  expect(text(tree)).not.toContain("OF GOAL");
});

it("edits one daily goal from the Today card, with no Daily | Weekly choice (D1)", async () => {
  const log = await a_logged_day();
  await log.set_goal(2000);
  const tree = await render(with_settings(true));
  await settle();
  await press(tree, "Edit daily goal");
  expect(tree.root.findAll((i) => i.props.accessibilityRole === "tab")).toHaveLength(0);
  expect(tree.root.findAllByProps({ accessibilityLabel: "Weekly calorie goal" })).toHaveLength(0);
  const daily = tree.root.findAll(
    (i) => i.props.accessibilityLabel === "Daily calorie goal" && typeof i.props.onChangeText === "function",
  )[0];
  expect(daily.props.value).toBe("2000");
  expect(daily.props.selectTextOnFocus).toBe(true);
  await type_into(tree, "Daily calorie goal", "900");
  await press(tree, "Save goal");
  expect(text(tree)).toContain(LOW_GOAL_MESSAGE);
  expect(await log.get_goals()).toEqual({ daily: 2000 });
  await type_into(tree, "Daily calorie goal", "1800");
  await press(tree, "Save goal");
  expect(await log.get_goals()).toEqual({ daily: 1800 });
  expect(tree.root.findAllByProps({ testID: "calorie-bar" })).toHaveLength(1);
  expect(text(tree)).not.toMatch(/This week: /);
});

it("says what's to go, or how far over, beside the ring (D3)", async () => {
  const log = create_portion_log(memory_storage(), "over");
  mocks.app = { log, set_current: vi.fn() };
  await log.set_goal(1200);
  await log.add_manual({ kind: "meal", name: "Feast", at: local_at(new Date()), calories: 1350 });
  const tree = await render(with_settings(true));
  await settle();
  const remainder = tree.root.findAllByProps({ testID: "calorie-remainder" })[0];
  expect(remainder.props.children).toBe("150 over");
  await act(async () => tree.unmount());
});

it("keeps Log chronological with no weekly section, including on Sunday", async () => {
  const log = create_portion_log(memory_storage(), "no-week-view");
  mocks.app = { log, set_current: vi.fn() };
  const sunday = new Date(2026, 11, 20, 8);
  vi.setSystemTime(sunday);
  onTestFinished(() => {
    vi.useRealTimers();
  });
  await log.add_manual({ kind: "meal", name: "Sunday eggs", at: local_at(sunday), calories: 140 });
  await log.add_manual({ kind: "meal", name: "Saturday soup", at: local_at(new Date(2026, 11, 19, 8)), calories: 600 });
  await log.add_manual({ kind: "meal", name: "Friday rice", at: local_at(new Date(2026, 11, 18, 8)), calories: 380 });
  const tree = await render(with_settings(true));
  await settle();
  const view = text(tree);
  expect(view.indexOf("Add food or drink")).toBeLessThan(view.indexOf("Sunday eggs"));
  expect(view.indexOf("Sunday eggs")).toBeLessThan(view.indexOf("Yesterday"));
  expect(view.indexOf("Yesterday")).toBeLessThan(view.indexOf("Saturday soup"));
  expect(view.indexOf("Saturday soup")).toBeLessThan(view.indexOf("Friday rice"));
  expect(view).not.toMatch(/Weekly summary|week-chart|week-look-back|wrap-up/);
  await act(async () => tree.unmount());
});

it("Add food or drink shows the chosen portion as selected, starting with the estimate's own amount", async () => {
  const log = create_portion_log(memory_storage(), "u1");
  const calorie_estimate = vi.fn(async () => ({
    items: [
      { name: "Gatorade", quantity: 1, unit: "bottle", grams_or_ml: 591, calories: 140, protein_g: 0, fiber_g: 0, confidence: "high" },
    ],
    total_calories: 140,
    understood_as: "1 bottle Gatorade",
  }));
  mocks.app = { log, set_current: vi.fn(), api: { calorie_estimate }, user: { uid: "u1" } };
  const tree = await render(with_settings(true));
  await settle();
  await press(tree, "Add food or drink");
  await type_into(tree, "What did you have?", "Gatorade");
  await act(async () => new Promise((r) => setTimeout(r, 700)));
  await settle();
  const selected = () =>
    tree.root
      .findAll(
        (i) =>
          String(i.props.testID ?? "").startsWith("chip:") &&
          (i.props.accessibilityState as { selected?: boolean } | undefined)?.selected === true,
      )
      .map((i) => i.props.accessibilityLabel);
  expect(selected()).toEqual(["1 bottle"]);
  await press(tree, "2 bottles");
  expect(selected()).toEqual(["2 bottles"]);
  expect(text(tree)).toContain("About 280 calories");
  await press(tree, "½ bottle");
  expect(selected()).toEqual(["½ bottle"]);
});

it("keeps an empty Today card complete (0 g bars) with one quiet line under Today's meals, and no 'Entered' labels", async () => {
  const log = create_portion_log(memory_storage(), "quiet-today");
  mocks.app = { log, set_current: vi.fn() };
  await log.set_goal(2000);
  const screen = await render(with_settings(true));
  await settle();
  // Nothing logged: the bars are there at 0 g (nothing yet), empty, not "—".
  const macros = screen.root.findAllByProps({ testID: "log-macros" })[0];
  expect(String(macros.props.accessibilityLabel)).toBe("Today: Protein 0 grams, Carbs 0 grams, Fat 0 grams");
  expect(JSON.stringify(screen.root.findAllByProps({ testID: "macro-fill-protein" })[0].props.style)).toContain('"width":"0%"');
  expect(text(screen)).toContain("0 of 2,000 cal");
  expect(text(screen)).toContain("2,000 to go");
  expect(text(screen)).toContain("Nothing yet today.");
  expect(text(screen)).not.toContain("Nothing logged yet");
  await act(async () => {
    await log.add_manual({ kind: "meal", name: "Soup", at: local_at(new Date()), calories: 200, estimated: true });
  });
  await settle();
  expect(text(screen)).not.toContain("Nothing yet today.");
  expect(text(screen)).toContain("About 200 cal");
  expect(text(screen)).not.toMatch(/Estimated · |Entered · |Manual entry/);
  await act(async () => screen.unmount());
});

it("gives each earlier day one header line with its total, and folds days after a week behind See earlier days", async () => {
  const log = create_portion_log(memory_storage(), "history");
  mocks.app = { log, set_current: vi.fn() };
  const now = new Date();
  for (let back = 1; back <= 9; back += 1) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, 12);
    await log.add_manual({ kind: "meal", name: `Meal ${back}`, at: local_at(day), calories: 100 * back });
  }
  const screen = await render(with_settings(true));
  await settle();
  const all = text(screen);
  expect(all).toContain('"Yesterday"');
  expect(all).toContain('"100 cal"');
  expect(all).toContain("Meal 7");
  expect(all).not.toContain("Meal 8");
  await press(screen, "See earlier days, 2 more");
  expect(text(screen)).toContain("Meal 9");
  await act(async () => screen.unmount());
});

it("opens a long history a few weeks at a time", async () => {
  const log = create_portion_log(memory_storage(), "long-history");
  mocks.app = { log, set_current: vi.fn() };
  const now = new Date();
  for (let back = 1; back <= 40; back += 1) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, 12);
    await log.add_manual({ kind: "meal", name: `Meal ${back}.`, at: local_at(day), calories: 100 });
  }
  const screen = await render(with_settings(true));
  await settle();
  await press(screen, "See earlier days, 33 more");
  expect(text(screen)).toContain("Meal 35.");
  expect(text(screen)).not.toContain("Meal 36.");
  await press(screen, "See earlier days, 5 more");
  expect(text(screen)).toContain("Meal 40.");
  await act(async () => screen.unmount());
});

it("says a change didn't save, not that the log couldn't open, when the phone refuses to store it", async () => {
  const storage = memory_storage();
  const log = create_portion_log(storage, "no-space");
  mocks.app = { log, set_current: vi.fn() };
  const now = new Date();
  for (const back of [1, 2]) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, 12);
    await log.add_manual({ kind: "cocktail", name: "Coffee", at: local_at(day), calories: 5 });
  }
  const screen = await render(with_settings(true));
  await settle();
  storage.setItem = async () => {
    throw new Error("database or disk is full");
  };
  await press(screen, "Log Coffee again");
  await settle();
  expect(text(screen)).toContain("Couldn't save your log. Your phone may be out of space.");
  expect(text(screen)).not.toContain("Couldn't open your log");
  expect(await log.list()).toHaveLength(2);
  await act(async () => screen.unmount());
});

it("shows estimate privacy once, then keeps the same notice behind the field's info button", async () => {
  const log = create_portion_log(memory_storage(), "privacy");
  mocks.app = { log, api: {}, user: { uid: "privacy" } };
  const values = { ...DEFAULT_ONBOARDING, estimate_privacy_seen: false };
  const update = (patch: Partial<typeof values>) => Object.assign(values, patch);
  const form = () =>
    createElement(
      OnboardingContext.Provider,
      { value: { loaded: true, values, update } },
      createElement(ManualLogForm, { log, on_saved: () => {}, on_cancel: () => {} }),
    );
  let screen = await render(form());
  expect(text(screen)).toContain("Automatic estimates send this description");
  await press(screen, "Dismiss the estimate privacy note");
  expect(text(screen)).not.toContain("Automatic estimates send this description");
  await act(async () => screen.unmount());
  screen = await render(form());
  expect(text(screen)).not.toContain("Automatic estimates send this description");
  await press(screen, "About automatic estimates");
  expect(text(screen)).toContain("Automatic estimates send this description");
  await act(async () => screen.unmount());
});

it("shows a multi-item estimate breakdown and total once, without its repetitive understood-as paragraph", async () => {
  const log = create_portion_log(memory_storage(), "breakdown");
  const item = { quantity: 1, unit: "portion", grams_or_ml: 100, confidence: "medium" as const };
  const calorie_estimate = vi.fn(async () => ({
    items: [
      { ...item, name: "Turkey sandwich", kind: "food", calories: 300 },
      { ...item, name: "Beer", kind: "drink", calories: 97 },
    ],
    total_calories: 397,
    understood_as: "REPEATED PARAGRAPH THAT SHOULD NOT APPEAR",
  }));
  mocks.app = { log, api: { calorie_estimate }, user: { uid: "breakdown" } };
  const screen = await render(calories_off(createElement(ManualLogForm, { log, on_saved: () => {}, on_cancel: () => {} })));
  await type_into(screen, "What did you have?", "turkey sandwich and a beer");
  await act(async () => {
    await new Promise((r) => setTimeout(r, 650));
  });
  expect(text(screen)).not.toContain("REPEATED PARAGRAPH");
  expect(text(screen)).toContain("Turkey sandwich");
  expect(text(screen)).toContain("Beer");
  expect(text(screen)).not.toMatch(/397|300 calories|97 calories/);
  await act(async () => screen.unmount());
});

it("moves a saved weekly-only goal onto the daily goal (weekly ÷ 7) and prefills it (D1)", async () => {
  const storage = memory_storage();
  await storage.setItem(weekly_goal_storage_name("weekly-only"), JSON.stringify({ weekly: 14000, track: "weekly" }));
  const log = create_portion_log(storage, "weekly-only");
  mocks.app = { log, set_current: vi.fn() };
  const screen = await render(with_settings(true));
  await settle();
  expect(text(screen)).toContain("2,000 to go");
  await press(screen, "Edit daily goal");
  const input = screen.root.findAll(
    (i) => i.props.accessibilityLabel === "Daily calorie goal" && typeof i.props.onChangeText === "function",
  )[0];
  expect(input.props.value).toBe("2000");
  expect(input.props.selectTextOnFocus).toBe(true);
  expect(await storage.getItem(weekly_goal_storage_name("weekly-only"))).toBeNull();
  await act(async () => screen.unmount());
});

it("lets long Log field labels wrap while keeping the privacy action in reserved space", async () => {
  const { LogInput } = await import("../src/log/LogControls");
  for (const label of ["What did you have?", "Calories for what you had"]) {
    const action = createElement("Pressable", {
      accessibilityLabel: "Privacy",
      accessibilityRole: "button",
      style: { minWidth: 44, minHeight: 44 },
    });
    const screen = await render(createElement(LogInput, { label, value: "", on_change: () => {}, label_action: action }));
    const text_label = screen.root.findAll((i) => i.type === "Text" && i.props.children === label)[0];
    expect(text_label.props.style).toEqual(expect.arrayContaining([expect.objectContaining({ flex: 1, flexShrink: 1 })]));
    const action_wrap = screen.root.findAll((i) => (i.props.style as { flexShrink?: number })?.flexShrink === 0)[0];
    expect(action_wrap.findAllByProps({ accessibilityLabel: "Privacy" })).toHaveLength(1);
    expect(text_label.props.numberOfLines).toBeUndefined();
    await act(async () => screen.unmount());
  }
});

// Expert polish, Part D.
const { quick_picks, relog } = await import("../src/log/quickRelog");
const days_ago = (n: number, hour = 8) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, 0, 0, 0);
  return local_at(d);
};
async function a_usual_month() {
  const log = create_portion_log(memory_storage(), "u1");
  mocks.app = { log, set_current: vi.fn() };
  const coffee = {
    kind: "cocktail" as const,
    name: "Coffee",
    calories: 5,
    estimated: true,
    extras: { protein_g: 0, fiber_g: 0, veg_servings: 0, carbs_g: 1 },
  };
  for (const n of [1, 2, 3, 4]) await log.add_manual({ ...coffee, at: days_ago(n) });
  for (const n of [1, 2, 3]) await log.add_manual({ kind: "cocktail", name: "Water", at: days_ago(n, 9), calories: 0 });
  for (const n of [2, 5])
    await log.add({ kind: "meal", recipe: CHANA, version: "Vegan", amount: 1, at: days_ago(n, 19), bundled_id: "chana-masala" });
  for (const n of [3, 6]) await log.add_manual({ kind: "meal", name: "oatmeal ", at: days_ago(n, 7), calories: 300 });
  await log.add_manual({ kind: "meal", name: "Pizza", at: days_ago(1, 20), calories: 800 });
  // Too long ago to count.
  for (const n of [40, 41, 42]) await log.add_manual({ kind: "meal", name: "Toast", at: days_ago(n), calories: 200 });
  return log;
}

describe("quick re-log (D3)", () => {
  it("picks the 3 most frequent entries of the last 30 days, by name and by recipe, used at least twice", async () => {
    const log = await a_usual_month();
    const picks = quick_picks(await log.list(), new Date());
    expect(picks.map((p) => p.label)).toEqual(["Coffee", "Water", CHANA.title]);
    expect(picks).toHaveLength(3);
    expect(picks.map((p) => p.uses)).toEqual([4, 3, 2]);
    // A tie (Chana Masala's Vegan version and oatmeal, twice each) goes to the one logged most recently.
    expect(picks[2].label).toBe(CHANA.title);
    expect(picks.map((p) => p.label)).not.toContain("Pizza");
    expect(picks.map((p) => p.label)).not.toContain("Toast");
    expect(quick_picks(await log.list(), new Date(), 10).map((p) => p.label)).toContain("oatmeal");
  });
  it("logs a copy now with its stored calories and extras", async () => {
    const log = await a_usual_month();
    const [coffee] = quick_picks(await log.list(), new Date());
    const added = await relog(log, coffee.entry);
    expect(added).toMatchObject({ manual: true, name: "Coffee", calories: 5, estimated: true, extras: { carbs_g: 1 } });
    expect(added.at.slice(0, 10)).toBe(local_at(new Date()).slice(0, 10));
    const recipe = quick_picks(await log.list(), new Date()).find((p) => !p.entry.manual)!;
    expect(await relog(log, recipe.entry)).toMatchObject({ version: "Vegan", amount: 1, bundled_id: "chana-masala" });
  });
  it("shows the chips under Nothing yet today, logs one tap at once with Undo, and hides when there's nothing to suggest", async () => {
    const log = await a_usual_month();
    const tree = await render(with_settings(true));
    await settle();
    const empty = tree.root.findAllByProps({ testID: "log-empty" })[0];
    expect(empty.findAllByProps({ testID: "log-again" })).toHaveLength(1);
    await press(tree, "Log Coffee again");
    await settle();
    expect(text(tree)).toContain("Logged Coffee");
    const today = local_at(new Date()).slice(0, 10);
    expect((await log.list()).filter((e) => e.at.startsWith(today)).map((e) => (e.manual ? e.name : ""))).toEqual(["Coffee"]);
    // Today has an entry now: the quiet line and its chips give way to the entry itself (fewer buttons on screen).
    expect(tree.root.findAllByProps({ testID: "log-empty" })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: "log-again" })).toHaveLength(0);
    await press(tree, "Undo adding Coffee");
    await settle();
    expect((await log.list()).filter((e) => e.at.startsWith(today))).toHaveLength(0);
    await act(async () => tree.unmount());
    mocks.app = { log: create_portion_log(memory_storage(), "u1"), set_current: vi.fn() };
    const fresh = await render(with_settings(true));
    await settle();
    expect(fresh.root.findAllByProps({ testID: "log-again" })).toHaveLength(0);
  });
  it("opens a held chip in Add food or drink, filled in, to change it first", async () => {
    await a_usual_month();
    const tree = await render(with_settings(true));
    await settle();
    const chip = tree.root.findAllByProps({ accessibilityLabel: "Log Coffee again" }).filter((i) => i.props.onLongPress)[0];
    await act(async () => (chip.props.onLongPress as () => void)());
    await settle();
    expect(text(tree)).toContain("Add food or drink");
    const input = tree.root
      .findAllByProps({ accessibilityLabel: "What did you have?" })
      .find((i) => typeof i.props.onChangeText === "function")!;
    expect(input.props.value).toBe("Coffee");
    expect(text(tree)).toContain("About 5 calories");
  });
});

describe("the Today card (D1, D2)", () => {
  it("has a plain Today heading with no ⓘ button anywhere on the Log", async () => {
    await a_logged_day();
    const tree = await render(with_settings(true));
    await settle();
    const card = tree.root.findAllByProps({ testID: "log-today" })[0];
    expect(tree.root.findAll((i) => i.props.accessibilityLabel === "About this section")).toHaveLength(0);
    expect(JSON.stringify(card.findAll((i) => i.props.accessibilityRole === "header").map((i) => i.props.children))).toContain("Today");
  });
  it("makes the numbers the goal button and Details a row at the bottom, each at least 44 points tall", async () => {
    const log = await a_logged_day();
    await log.set_goals({ daily: 2000 });
    const tree = await render(with_settings(true));
    await settle();
    const card = tree.root.findAllByProps({ testID: "log-today" })[0];
    const goal = card.findAll((i) => i.props.accessibilityLabel === "Edit daily goal" && typeof i.props.onPress === "function")[0];
    expect(String(goal.props.accessibilityHint)).toMatch(/of 2,000 cal\. About [\d,]+ to go/);
    const details = card.findAll((i) => i.props.testID === "log-nutrition-toggle" && typeof i.props.onPress === "function")[0];
    const style = Object.assign(
      {},
      ...[(details.props.style as (s: { pressed: boolean }) => unknown)({ pressed: false })].flat(3).filter(Boolean),
    );
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
    // The round + for water is a 44-point target too.
    const plus = card.findAll((i) => i.props.accessibilityLabel === "Add a glass of water" && typeof i.props.onPress === "function")[0];
    const plus_style = Object.assign(
      {},
      ...[(plus.props.style as (s: { pressed: boolean }) => unknown)({ pressed: false })].flat(3).filter(Boolean),
    );
    expect(plus_style.width).toBeGreaterThanOrEqual(44);
    await press(tree, "Nutrition details");
    expect(text(tree)).toContain("Today's nutrition");
  });
});

describe("the Log entry page (D4)", () => {
  it("says Estimated, Entered or the recipe version under the title, as the list does, never Manual entry", async () => {
    const log = await a_logged_day();
    const entered = await log.add_manual({ kind: "meal", name: "Apple", at: local_at(new Date()), calories: 95 });
    const entries = await log.list();
    const estimated = entries.find((e) => e.manual && e.estimated)!;
    const portion = entries.find((e) => !e.manual)!;
    for (const [entry, line] of [
      [estimated, "Estimated"],
      [entered, "Entered"],
      [portion, "Meal · Regular version"],
    ] as const) {
      mocks.params = { id: entry.id };
      const page = await render(createElement(LogEntryScreen));
      await settle();
      expect(text(page)).toContain(`"${line}"`);
      expect(text(page)).not.toContain("Manual entry");
      await act(async () => page.unmount());
    }
  });
});

const { portion_choices } = await import("../src/log/estimate");
describe("Add food or drink (E1-E4)", () => {
  const one = (name: string, unit: string, quantity = 1) => ({
    items: [{ name, kind: "food" as const, quantity, unit, grams_or_ml: 0, calories: 700, confidence: "high" as const }],
    total_calories: 700,
    understood_as: "",
  });
  const form = async (estimate: ReturnType<typeof one> | null) => {
    const log = create_portion_log(memory_storage(), "add");
    const calorie_estimate = vi.fn(async () => {
      if (!estimate) throw new Error("offline");
      return estimate;
    });
    mocks.app = { log, api: { calorie_estimate }, user: { uid: "add" } };
    const values = { ...DEFAULT_ONBOARDING, estimate_privacy_seen: true, show_calories: true };
    return render(
      createElement(
        OnboardingContext.Provider,
        { value: { loaded: true, values, update: () => {} } },
        createElement(ManualLogForm, { log, on_saved: () => {}, on_cancel: () => {} }),
      ),
    );
  };
  const wait_for_estimate = () => act(async () => new Promise((r) => setTimeout(r, 650)));
  it("puts a compact Food / Drink control on the label's line, chosen on its own and still changeable (E1)", async () => {
    const screen = await form(one("burger", "burger"));
    const tabs = screen.root.findAllByProps({ testID: "segmented-tabs" })[0];
    expect(tabs.props.accessibilityLabel).toBe("Food or drink");
    // It sits in the same row as the field's label.
    let row: Instance | null = tabs as Instance & { parent: Instance | null };
    while (row && !row.findAll((i) => i.props.children === "What did you have?").length)
      row = (row as unknown as { parent: Instance | null }).parent;
    expect(row).not.toBeNull();
    expect(Object.assign({}, ...[tabs.props.style].flat())).toMatchObject({ alignSelf: "flex-end" });
    await type_into(screen, "What did you have?", "a glass of wine");
    const selected = () =>
      screen.root.findAll(
        (i) => i.props.accessibilityRole === "tab" && (i.props.accessibilityState as { selected?: boolean })?.selected === true,
      )[0].props.accessibilityLabel;
    expect(selected()).toBe("Drink, tab, 2 of 2");
    await press(screen, "Food");
    expect(selected()).toBe("Food, tab, 1 of 2");
    await act(async () => screen.unmount());
  });
  it("puts the pencil beside the total and has no separate Edit calories link (E2)", async () => {
    const screen = await form(one("burger", "burger"));
    await type_into(screen, "What did you have?", "a burger");
    await wait_for_estimate();
    const edits = screen.root.findAll((i) => i.props.accessibilityLabel === "Edit calories" && typeof i.props.onPress === "function");
    expect(edits).toHaveLength(1);
    expect(edits[0].findAll((i) => i.props.name === "create-outline")).toHaveLength(1);
    const total_row = (edits[0] as unknown as { parent: Instance }).parent;
    expect(JSON.stringify(total_row.findAll((i) => i.type === "Text").map((i) => i.props.children))).toContain("About 700 calories");
    await press(screen, "Edit calories");
    expect(
      screen.root.findAll((i) => i.props.accessibilityLabel === "Calories for what you had" && typeof i.props.onChangeText === "function"),
    ).toHaveLength(1);
    await act(async () => screen.unmount());
  });
  it("names portions by the item's unit, or Half / As described / Double for several items, and keeps the choice selected (E3)", async () => {
    expect(portion_choices(one("burger", "burger")).map((p) => p.label)).toEqual(["½ burger", "1 burger", "2 burgers"]);
    expect(portion_choices(one("Gatorade", "bottle")).map((p) => p.label)).toEqual(["½ bottle", "1 bottle", "2 bottles"]);
    expect(portion_choices(one("orange juice", "glass")).map((p) => p.label)).toEqual(["½ glass", "1 glass", "2 glasses"]);
    const several = { ...one("toast", "slice"), items: [...one("toast", "slice").items, ...one("eggs", "egg", 2).items] };
    expect(portion_choices(several)).toEqual([
      { multiplier: 0.5, label: "Half" },
      { multiplier: 1, label: "As described" },
      { multiplier: 2, label: "Double" },
    ]);
    const screen = await form(one("burger", "burger"));
    await type_into(screen, "What did you have?", "a burger");
    await wait_for_estimate();
    const chip = (label: string) => screen.root.findAllByProps({ testID: `chip:${label}` })[0];
    expect(chip("1 burger").props.accessibilityState).toEqual({ selected: true });
    await press(screen, "2 burgers");
    expect(chip("2 burgers").props.accessibilityState).toEqual({ selected: true });
    expect(chip("1 burger").props.accessibilityState).toEqual({ selected: false });
    expect(text(screen)).toContain("About 1,400 calories");
    await act(async () => screen.unmount());
  });
  it("dismisses the privacy note with Got it (E4)", async () => {
    const log = create_portion_log(memory_storage(), "got-it");
    mocks.app = { log, api: {}, user: { uid: "got-it" } };
    const values = { ...DEFAULT_ONBOARDING, estimate_privacy_seen: false };
    const screen = await render(
      createElement(
        OnboardingContext.Provider,
        { value: { loaded: true, values, update: () => {} } },
        createElement(ManualLogForm, { log, on_saved: () => {}, on_cancel: () => {} }),
      ),
    );
    const button = screen.root.findAll(
      (i) => i.props.accessibilityLabel === "Dismiss the estimate privacy note" && typeof i.props.onPress === "function",
    )[0];
    expect(button.props.accessibilityRole).toBe("button");
    expect(JSON.stringify(button.findAll((i) => i.type === "Text").map((i) => i.props.children))).toContain("Got it");
    await press(screen, "Dismiss the estimate privacy note");
    expect(text(screen)).not.toContain("Automatic estimates send this description");
    await act(async () => screen.unmount());
  });
});

it("keeps the macro bars and every nutrient marker visible on an empty day without filling the ring, in both themes", async () => {
  const { contrast_ratio } = await import("../src/ui/contrast");
  const { DARK_COLORS, LIGHT_COLORS } = await import("../src/ui/palette");
  for (const scheme of ["light", "dark"] as const) {
    mocks.scheme = scheme;
    const log = create_portion_log(memory_storage(), `empty-${scheme}`);
    await log.set_goal(2000);
    mocks.app = { log, set_current: vi.fn() };
    const tree = await render(with_settings(true));
    await settle();
    // Protein, Carbs and Fat are empty bars at 0 g; the rest are in Details, each with its marker.
    for (const key of ["protein", "carbs", "fat"]) {
      const fill = tree.root.findAllByProps({ testID: `macro-fill-${key}` })[0];
      expect(JSON.stringify(fill.props.style)).toContain('"width":"0%"');
    }
    await press(tree, "Nutrition details");
    const palette = scheme === "light" ? LIGHT_COLORS : DARK_COLORS;
    // Every Details row, Fruit and Vegetables included, starts with the same small colored dot.
    const dot_color = (key: string) => {
      const dot = tree.root.findAllByProps({ testID: `nutrient-dot-${key}` })[0];
      expect(dot.props.accessible).toBe(false);
      expect((dot.props.style as { width?: number }[])[0]).toMatchObject({ width: 10, height: 10, borderRadius: 5 });
      return (dot.props.style as { backgroundColor?: string }[])[1].backgroundColor!;
    };
    for (const key of ["sugar_g", "fiber_g", "saturated_fat_g", "sodium_mg", "fruit_servings", "veg_servings"]) {
      const color = dot_color(key);
      expect(color).toMatch(/^#[0-9A-F]{6}$/i);
      expect(contrast_ratio(color, palette.surface)).toBeGreaterThanOrEqual(3);
    }
    const { WaterGlassIcon, TintedIcon, HIGHLIGHT_DARK, HIGHLIGHT_LIGHT } = await import("../src/ui/icons");
    const shades = scheme === "light" ? HIGHLIGHT_LIGHT : HIGHLIGHT_DARK;
    expect(dot_color("fruit_servings")).toBe(palette.macro_alcohol);
    // Vegetables has its own green (the Wrap's vegetables color for this theme), never Fiber's amber.
    expect(dot_color("veg_servings")).toBe(shades.vegetables);
    const all = ["sugar_g", "fiber_g", "saturated_fat_g", "sodium_mg", "fruit_servings", "veg_servings"].map(dot_color);
    expect(new Set(all.map((c) => c.toLowerCase())).size).toBe(6);
    expect(tree.root.findAll((i) => String(i.props.testID).startsWith("nutrient-icon-"))).toHaveLength(0);
    // The water row on the Today card keeps the glass icon. It's decorative.
    const water = tree.root.findAll((i) => i.type === TintedIcon && i.props.testID === "log-water-icon")[0];
    expect(water.props).toMatchObject({ icon: WaterGlassIcon, color: shades.water });
    expect(tree.root.findAll((i) => i.type === "Icon" && i.props.name === "water-outline")).toHaveLength(0);
    expect(tree.root.findAll((i) => String(i.props.testID).startsWith("ring-"))).toHaveLength(0);
    expect(text(tree)).toContain("Sugar not known");
    expect(text(tree)).toContain("Water 0 glasses");
    expect(text(tree)).not.toMatch(/Nothing logged this week yet|Weekly summary/);
    await act(async () => tree.unmount());
  }
  mocks.scheme = "dark";
});

it("keeps historical entries available and editable day by day", async () => {
  const log = create_portion_log(memory_storage(), "historical");
  const now = new Date();
  const earlier = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12);
  await log.add_manual({ kind: "meal", name: "Yesterday soup", at: local_at(earlier), calories: 300 });
  await log.add_manual({ kind: "meal", name: "Today salad", at: local_at(now), calories: 500 });
  mocks.app = { log, set_current: vi.fn() };
  const tree = await render(with_settings(true));
  await settle();
  expect(text(tree)).toContain("Yesterday soup");
  expect(text(tree)).toContain("Today salad");
  const yesterday = tree.root.findAll(
    (i) => String(i.props.accessibilityLabel).startsWith("Yesterday soup.") && typeof i.props.onPress === "function",
  )[0];
  await act(async () => (yesterday.props.onPress as () => void)());
  expect(mocks.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: "/log-entry" }));
  expect(text(tree)).not.toContain("Weekly summary");
});

it("says 0 grams, not unknown, for a day with nothing logged, as the bars show", async () => {
  const log = create_portion_log(memory_storage(), "u1");
  await log.set_goals({ daily: 2000 });
  mocks.app = { log, set_current: vi.fn() };
  const tree = await render(with_settings(true));
  await settle();
  const spoken = (tree.root.findAllByProps({ testID: "calorie-bar" })[0].props.accessibilityValue as { text: string }).text;
  expect(spoken).toContain("0 of 2,000 calories");
  expect(spoken).not.toContain("not known");
});
